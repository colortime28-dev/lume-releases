/* Lume · зашифрованное хранилище паролей.
   Файл vault.lmv — непрозрачный base64url-контейнер:
   scrypt (N=32768, r=8, p=1, 32 МБ памяти) → HKDF-SHA512 → два независимых ключа;
   внутри deflate(JSON) шифруется AES-256-GCM (слой 1), затем весь пакет — вторым
   AES-256-GCM на отдельном ключе с привязкой заголовка (AAD). В сборке Electron
   используется BoringSSL, поэтому оба слоя — AES-256-GCM (ChaCha20 там недоступен).
   Мастер-пароль и открытый текст на диск не попадают. */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const FORMAT_VERSION = 1;
const SALT_LEN = 32;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER_LEN = 1 + 4 + 4 + 4 + SALT_LEN; // version + N + r + p + salt = 45 байт
const DEFAULT_SCRYPT = Object.freeze({ N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
const MAX_ENTRIES = 2000;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_DECOMPRESSED_BYTES = 12 * 1024 * 1024;
const AAD_INNER = Buffer.from('lume-vault/v1/inner', 'utf8');
const HKDF_INFO_A = Buffer.from('lume-vault/v1/aes-256-gcm-inner', 'utf8');
const HKDF_INFO_B = Buffer.from('lume-vault/v1/aes-256-gcm-outer', 'utf8');
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 256;
const DEFAULT_IDLE_MS = 5 * 60 * 1000;

class VaultError extends Error {}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validatePassword(password, label = 'Мастер-пароль') {
  if (typeof password !== 'string') return `${label} не указан.`;
  const length = [...password].length;
  if (length < MIN_PASSWORD) return `${label} должен быть не короче ${MIN_PASSWORD} символов.`;
  if (length > MAX_PASSWORD) return `${label} слишком длинный (максимум ${MAX_PASSWORD} символов).`;
  if (!password.trim()) return `${label} не может состоять из одних пробелов.`;
  return '';
}

function cleanString(value, maxLength) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  if (text.length > maxLength) text = text.slice(0, maxLength);
  return text.replace(/\0/g, '');
}

function cleanId(value) {
  const id = cleanString(value, 64).trim();
  return /^[A-Za-z0-9_-]{8,64}$/.test(id) ? id : crypto.randomUUID();
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

// Секрет 2FA храним в каноническом виде: base32 без пробелов и «=».
// Понимаем и вставку целой otpauth://-ссылки — из неё берём параметр secret.
function normalizeTotpSecret(raw) {
  let value = cleanString(raw, 1024).trim();
  if (!value) return '';
  if (/^otpauth:\/\//i.test(value)) {
    try {
      const parsed = new URL(value);
      value = parsed.searchParams.get('secret') || '';
    } catch {
      return '';
    }
  }
  value = value.toUpperCase().replace(/[\s-]+/g, '').replace(/=+$/g, '');
  if (value.length < 8 || value.length > 256 || !/^[A-Z2-7]+$/.test(value)) return '';
  return value;
}

function base32Decode(secret) {
  const clean = normalizeTotpSecret(secret);
  if (!clean) return null;
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const ch of clean) {
    const index = BASE32_ALPHABET.indexOf(ch);
    if (index < 0) return null;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

// RFC 6238 (TOTP, HMAC-SHA1, 30 секунд, 6 цифр) — совместимо с Google Authenticator и аналогами.
function generateTotp(secret, { time = Date.now(), digits = 6, period = 30 } = {}) {
  const key = base32Decode(secret);
  if (!key || !key.length) return null;
  const step = Math.floor(Number(time) / 1000 / period);
  if (!Number.isFinite(step) || step < 0) return null;
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3];
  const safeDigits = Math.max(6, Math.min(8, Number(digits) || 6));
  const code = String(binary % (10 ** safeDigits)).padStart(safeDigits, '0');
  const seconds = Math.floor(Number(time) / 1000);
  const remaining = period - (seconds % period);
  return { code, digits: safeDigits, period, remaining };
}

function sanitizeEntries(raw) {
  if (!Array.isArray(raw)) throw new VaultError('Список записей повреждён.');
  if (raw.length > MAX_ENTRIES) throw new VaultError(`Слишком много записей (максимум ${MAX_ENTRIES}).`);
  const now = Date.now();
  const ids = new Set();
  const entries = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const url = cleanString(item.url, 2048).trim();
    const title = cleanString(item.title, 200).trim() || url.replace(/^https?:\/\//i, '').split('/')[0] || 'Без названия';
    let id = cleanId(item.id);
    if (ids.has(id)) id = crypto.randomUUID();
    ids.add(id);
    const created = Number(item.createdAt);
    const updated = Number(item.updatedAt);
    entries.push({
      id,
      title,
      url,
      username: cleanString(item.username, 512),
      password: cleanString(item.password, 2048),
      totp: normalizeTotpSecret(item.totp),
      notes: cleanString(item.notes, 5000),
      createdAt: Number.isFinite(created) && created > 0 ? Math.floor(created) : now,
      updatedAt: Number.isFinite(updated) && updated > 0 ? Math.floor(updated) : now,
    });
  }
  return entries;
}

function copyEntries(entries) {
  return entries.map((entry) => ({ ...entry }));
}

function encodeHeader(params, salt) {
  const header = Buffer.alloc(HEADER_LEN);
  header.writeUInt8(FORMAT_VERSION, 0);
  header.writeUInt32BE(params.N, 1);
  header.writeUInt32BE(params.r, 5);
  header.writeUInt32BE(params.p, 9);
  salt.copy(header, 13, 0, SALT_LEN);
  return header;
}

function parseHeader(buffer) {
  if (buffer.length < HEADER_LEN + IV_LEN + TAG_LEN * 2 + IV_LEN) throw new VaultError('Файл хранилища повреждён или обрезан.');
  const version = buffer.readUInt8(0);
  if (version !== FORMAT_VERSION) throw new VaultError('Неподдерживаемая версия хранилища.');
  const N = buffer.readUInt32BE(1);
  const r = buffer.readUInt32BE(5);
  const p = buffer.readUInt32BE(9);
  if (!Number.isInteger(N) || N < 16384 || N > 1048576 || (N & (N - 1)) !== 0) throw new VaultError('Файл хранилища повреждён (параметры KDF).');
  if (!Number.isInteger(r) || r < 1 || r > 32 || !Number.isInteger(p) || p < 1 || p > 4) throw new VaultError('Файл хранилища повреждён (параметры KDF).');
  const salt = Buffer.from(buffer.subarray(13, HEADER_LEN));
  const header = buffer.subarray(0, HEADER_LEN);
  return { version, params: { N, r, p, maxmem: DEFAULT_SCRYPT.maxmem }, salt, header };
}

function deriveKeys(password, salt, params) {
  return new Promise((resolve, reject) => {
    const options = {
      N: params.N, r: params.r, p: params.p,
      maxmem: Math.max(params.maxmem || DEFAULT_SCRYPT.maxmem, 128 * params.N * params.r + 1024 * 1024),
    };
    crypto.scrypt(String(password), salt, 64, options, (error, derived) => {
      if (error) { reject(error); return; }
      const keyA = Buffer.from(crypto.hkdfSync('sha512', derived, salt, HKDF_INFO_A, 32));
      const keyB = Buffer.from(crypto.hkdfSync('sha512', derived, salt, HKDF_INFO_B, 32));
      derived.fill(0);
      resolve({ keyA, keyB });
    });
  });
}

function encryptPayload(payload, keys, salt, params) {
  const json = Buffer.from(JSON.stringify(payload), 'utf8');
  const deflated = zlib.deflateRawSync(json, { level: 9 });
  json.fill(0);
  try {
    const iv1 = crypto.randomBytes(IV_LEN);
    const aes = crypto.createCipheriv('aes-256-gcm', keys.keyA, iv1, { authTagLength: TAG_LEN });
    aes.setAAD(AAD_INNER);
    const c1 = Buffer.concat([aes.update(deflated), aes.final()]);
    const t1 = aes.getAuthTag();
    const inner = Buffer.concat([iv1, c1, t1]);

    const header = encodeHeader(params, salt);
    const iv2 = crypto.randomBytes(IV_LEN);
    const outer = crypto.createCipheriv('aes-256-gcm', keys.keyB, iv2, { authTagLength: TAG_LEN });
    outer.setAAD(header);
    const c2 = Buffer.concat([outer.update(inner), outer.final()]);
    const t2 = outer.getAuthTag();
    const body = Buffer.concat([header, iv2, c2, t2]);
    return body.toString('base64url');
  } finally {
    deflated.fill(0);
  }
}

async function decryptPayload(encoded, password) {
  const text = String(encoded || '').replace(/\s+/g, '');
  if (!text || !/^[A-Za-z0-9_-]+$/.test(text)) throw new VaultError('Файл хранилища повреждён.');
  let buffer;
  try { buffer = Buffer.from(text, 'base64url'); } catch { throw new VaultError('Файл хранилища повреждён.'); }
  if (!buffer.length || buffer.length > MAX_FILE_BYTES) throw new VaultError('Файл хранилища повреждён или слишком велик.');
  const { params, salt, header } = parseHeader(buffer);
  const keys = await deriveKeys(password, salt, params);
  try {
    const body = buffer.subarray(HEADER_LEN);
    const iv2 = body.subarray(0, IV_LEN);
    const tag2 = body.subarray(body.length - TAG_LEN);
    const c2 = body.subarray(IV_LEN, body.length - TAG_LEN);
    let inner;
    try {
      const outer = crypto.createDecipheriv('aes-256-gcm', keys.keyB, iv2, { authTagLength: TAG_LEN });
      outer.setAAD(header);
      outer.setAuthTag(tag2);
      inner = Buffer.concat([outer.update(c2), outer.final()]);
    } catch {
      throw new VaultError('Неверный мастер-пароль или файл хранилища повреждён.');
    }
    if (inner.length < IV_LEN + TAG_LEN) throw new VaultError('Файл хранилища повреждён.');
    const iv1 = inner.subarray(0, IV_LEN);
    const tag1 = inner.subarray(inner.length - TAG_LEN);
    const c1 = inner.subarray(IV_LEN, inner.length - TAG_LEN);
    let deflated;
    try {
      const aes = crypto.createDecipheriv('aes-256-gcm', keys.keyA, iv1, { authTagLength: TAG_LEN });
      aes.setAAD(AAD_INNER);
      aes.setAuthTag(tag1);
      deflated = Buffer.concat([aes.update(c1), aes.final()]);
    } catch {
      throw new VaultError('Файл хранилища повреждён.');
    }
    let parsed;
    try {
      const json = zlib.inflateRawSync(deflated, { maxOutputLength: MAX_DECOMPRESSED_BYTES });
      parsed = JSON.parse(json.toString('utf8'));
    } catch {
      throw new VaultError('Файл хранилища повреждён.');
    }
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1 || !Array.isArray(parsed.entries)) {
      throw new VaultError('Файл хранилища повреждён.');
    }
    const entries = sanitizeEntries(parsed.entries);
    return { payload: { version: 1, entries, updatedAt: Number(parsed.updatedAt) || Date.now() }, keys, salt, params };
  } catch (error) {
    keys.keyA.fill(0);
    keys.keyB.fill(0);
    throw error;
  }
}

function createVaultStore({
  filePath,
  idleMs = DEFAULT_IDLE_MS,
  scryptParams = DEFAULT_SCRYPT,
  onLock = null,
  autoLock = true,
} = {}) {
  if (!filePath) throw new Error('createVaultStore: не указан путь к файлу.');
  let session = null; // { keys, salt, params, entries, updatedAt }
  let idleTimer = null;
  let busy = false;
  let lastIdleMs = idleMs;

  function exists() {
    try { return fs.statSync(filePath).isFile(); } catch { return false; }
  }

  function clearIdleTimer() {
    if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
  }

  function armIdleTimer() {
    clearIdleTimer();
    if (!session || !autoLock || !(lastIdleMs > 0)) return;
    idleTimer = setTimeout(() => {
      idleTimer = null;
      if (lock()) {
        try { if (onLock) onLock({ reason: 'idle' }); } catch { /* ignore */ }
      }
    }, lastIdleMs);
    if (typeof idleTimer.unref === 'function') idleTimer.unref();
  }

  function writeAtomic(data) {
    const dir = path.dirname(filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${filePath}.tmp-${process.pid}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
    try {
      fs.writeFileSync(tmp, `${data}\n`, { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmp, filePath);
    } catch (error) {
      try { fs.rmSync(tmp, { force: true }); } catch { /* ignore */ }
      throw error;
    }
  }

  function status() {
    return {
      ok: true,
      exists: exists(),
      unlocked: !!session,
      count: session ? session.entries.length : 0,
      idleMinutes: Math.max(1, Math.round(lastIdleMs / 60000)),
      minPasswordLength: MIN_PASSWORD,
    };
  }

  function wipe(keys) {
    if (!keys) return;
    try { keys.keyA.fill(0); } catch { /* ignore */ }
    try { keys.keyB.fill(0); } catch { /* ignore */ }
  }

  function lock() {
    clearIdleTimer();
    if (!session) return false;
    const current = session;
    session = null;
    wipe(current.keys);
    current.entries.length = 0;
    return true;
  }

  function touch() {
    if (!session) return false;
    armIdleTimer();
    return true;
  }

  function list() {
    if (!session) return { ok: false, locked: true, error: 'Хранилище заблокировано.' };
    armIdleTimer();
    return { ok: true, entries: copyEntries(session.entries), count: session.entries.length };
  }

  async function setup(password) {
    if (busy) return { ok: false, error: 'Операция с хранилищем уже выполняется.' };
    const passwordError = validatePassword(password);
    if (passwordError) return { ok: false, error: passwordError };
    if (exists()) return { ok: false, error: 'Хранилище уже создано. Разблокируйте его мастер-паролем.' };
    busy = true;
    let keys = null;
    try {
      const salt = crypto.randomBytes(SALT_LEN);
      const params = { N: scryptParams.N, r: scryptParams.r, p: scryptParams.p, maxmem: scryptParams.maxmem || DEFAULT_SCRYPT.maxmem };
      keys = await deriveKeys(password, salt, params);
      const entries = [];
      const updatedAt = Date.now();
      const data = encryptPayload({ version: 1, entries, updatedAt }, keys, salt, params);
      writeAtomic(data);
      session = { keys, salt, params, entries, updatedAt };
      keys = null;
      armIdleTimer();
      return { ok: true, entries: [], count: 0, ...status(), idleMinutes: Math.max(1, Math.round(lastIdleMs / 60000)) };
    } catch (error) {
      wipe(keys);
      return { ok: false, error: 'Не удалось создать хранилище. Проверьте доступ к папке данных Lume.' };
    } finally {
      busy = false;
    }
  }

  async function unlock(password) {
    if (busy) return { ok: false, error: 'Операция с хранилищем уже выполняется.' };
    if (!exists()) return { ok: false, error: 'Хранилище ещё не создано.' };
    if (typeof password !== 'string' || !password) return { ok: false, error: 'Введите мастер-пароль.' };
    busy = true;
    try {
      const raw = await fs.promises.readFile(filePath, 'utf8');
      const decoded = await decryptPayload(raw, password);
      session = {
        keys: decoded.keys, salt: decoded.salt, params: decoded.params,
        entries: decoded.payload.entries, updatedAt: decoded.payload.updatedAt,
      };
      armIdleTimer();
      return { ok: true, entries: copyEntries(session.entries), count: session.entries.length };
    } catch (error) {
      // Небольшая задержка против перебора через интерфейс; scrypt остаётся основной защитой.
      if (!(error instanceof VaultError)) await delay(50);
      await delay(220);
      const message = error instanceof VaultError ? error.message : 'Не удалось прочитать хранилище.';
      return { ok: false, error: message };
    } finally {
      busy = false;
    }
  }

  async function save(entries) {
    if (!session) return { ok: false, locked: true, error: 'Хранилище заблокировано.' };
    if (busy) return { ok: false, error: 'Операция с хранилищем уже выполняется.' };
    let cleaned;
    try { cleaned = sanitizeEntries(entries); } catch (error) { return { ok: false, error: error.message || 'Неверный формат записей.' }; }
    busy = true;
    try {
      const updatedAt = Date.now();
      const data = encryptPayload({ version: 1, entries: cleaned, updatedAt }, session.keys, session.salt, session.params);
      writeAtomic(data);
      session.entries = cleaned;
      session.updatedAt = updatedAt;
      armIdleTimer();
      return { ok: true, count: cleaned.length };
    } catch {
      return { ok: false, error: 'Не удалось записать файл хранилища.' };
    } finally {
      busy = false;
    }
  }

  async function changePassword(currentPassword, newPassword) {
    if (!session) return { ok: false, locked: true, error: 'Хранилище заблокировано.' };
    if (busy) return { ok: false, error: 'Операция с хранилищем уже выполняется.' };
    if (typeof currentPassword !== 'string' || !currentPassword) return { ok: false, error: 'Введите текущий мастер-пароль.' };
    const passwordError = validatePassword(newPassword, 'Новый мастер-пароль');
    if (passwordError) return { ok: false, error: passwordError };
    busy = true;
    let newKeys = null;
    try {
      const raw = await fs.promises.readFile(filePath, 'utf8');
      const verified = await decryptPayload(raw, currentPassword);
      wipe(verified.keys);
      const salt = crypto.randomBytes(SALT_LEN);
      const params = { N: scryptParams.N, r: scryptParams.r, p: scryptParams.p, maxmem: scryptParams.maxmem || DEFAULT_SCRYPT.maxmem };
      newKeys = await deriveKeys(newPassword, salt, params);
      const updatedAt = Date.now();
      const entries = session.entries;
      const data = encryptPayload({ version: 1, entries, updatedAt }, newKeys, salt, params);
      writeAtomic(data);
      wipe(session.keys);
      session = { keys: newKeys, salt, params, entries, updatedAt };
      newKeys = null;
      armIdleTimer();
      return { ok: true };
    } catch (error) {
      wipe(newKeys);
      const message = error instanceof VaultError ? 'Текущий мастер-пароль неверен.' : 'Не удалось сменить мастер-пароль.';
      if (!(error instanceof VaultError)) await delay(50);
      else await delay(180);
      return { ok: false, error: message };
    } finally {
      busy = false;
    }
  }

  function destroy() {
    clearIdleTimer();
    if (session) {
      wipe(session.keys);
      session.entries.length = 0;
      session = null;
    }
    let removed = false;
    try { fs.rmSync(filePath, { force: true }); removed = true; } catch { removed = false; }
    return removed ? { ok: true } : { ok: false, error: 'Не удалось удалить файл хранилища.' };
  }

  return {
    status, setup, unlock, list, save, lock, touch, changePassword, destroy,
    isUnlocked: () => !!session,
    filePath,
  };
}

module.exports = {
  createVaultStore,
  validatePassword,
  normalizeTotpSecret,
  base32Decode,
  generateTotp,
  VaultError,
  VAULT_SCRYPT: DEFAULT_SCRYPT,
  VAULT_HEADER_LEN: HEADER_LEN,
  VAULT_MIN_PASSWORD: MIN_PASSWORD,
};
