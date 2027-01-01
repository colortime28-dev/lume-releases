/*
 * Сборка подписанного update-feed.json для обновлений Lume «по воздуху».
 *
 * Формат подписи (см. app/src/main/updater.js):
 *   подписывается строка "lume-update-v1:<sha256 установщика>" (Ed25519),
 *   подпись кладётся в JSON в base64.
 *
 * Использование:
 *   node make-feed.js --installer release\Lume-Setup-1.8.7.exe --version 1.8.7 ^
 *        --url https://github.com/colortime28-dev/lume-releases/releases/download/v1.8.7/Lume-Setup-1.8.7.exe ^
 *        [--notes "что нового" | --notes-file notes.txt] [--published YYYY-MM-DD] ^
 *        [--key update-keys\lume-update-private.pem] [--out release\update-feed.json]
 *
 * По умолчанию ключ берётся из update-keys\lume-update-private.pem рядом со скриптом,
 * результат пишется в release\update-feed.json. Закрытый ключ нигде не печатается.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SIGNATURE_PREFIX = 'lume-update-v1:';
const MAX_NOTES_CHARS = 4000;
const MAX_INSTALLER_BYTES = 600 * 1024 * 1024;

function arg(name, def) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

function hasFlag(name) {
  return process.argv.includes('--' + name);
}

function fail(message) {
  console.error('Ошибка: ' + message);
  process.exit(1);
}

function parseVersion(value) {
  const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-([0-9A-Za-z.-]{1,48}))?(?:\+[0-9A-Za-z.-]{1,48})?$/.exec(String(value || '').trim());
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]) } : null;
}

function isAllowedHttpsUrl(value) {
  let url;
  try { url = new URL(String(value || '')); } catch { return false; }
  return url.protocol === 'https:' && !url.username && !url.password;
}

function hashFile(file) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function signaturePayload(sha256) {
  return Buffer.from(SIGNATURE_PREFIX + String(sha256 || '').toLowerCase(), 'utf8');
}

(async () => {
  if (hasFlag('help') || hasFlag('h')) {
    console.log('node make-feed.js --installer <exe> --version <X.Y.Z> --url <https://...> [--notes "..." | --notes-file <file>] [--published YYYY-MM-DD] [--key <private.pem>] [--out <update-feed.json>]');
    return;
  }

  const installer = arg('installer', '');
  const version = arg('version', '');
  const url = arg('url', '');
  if (!installer) fail('не указан --installer <путь к установщику>');
  if (!version) fail('не указан --version <версия>');
  if (!url) fail('не указан --url <https-адрес установщика>');

  if (!parseVersion(version)) fail('некорректная версия "' + version + '" (нужно X.Y.Z)');
  if (!isAllowedHttpsUrl(url)) fail('--url должен быть https-адресом без логина/пароля');

  const installerPath = path.resolve(installer);
  let st;
  try { st = fs.statSync(installerPath); } catch { fail('установщик не найден: ' + installerPath); }
  if (!st.isFile()) fail('--installer указывает не на файл: ' + installerPath);
  if (st.size <= 0) fail('установщик пустой');
  if (st.size > MAX_INSTALLER_BYTES) fail('установщик больше ' + MAX_INSTALLER_BYTES + ' байт');

  let notes = arg('notes', '');
  const notesFile = arg('notes-file', '');
  if (notesFile) {
    try { notes = fs.readFileSync(path.resolve(notesFile), 'utf8').replace(/^\uFEFF/, ''); }
    catch { fail('не удалось прочитать --notes-file: ' + notesFile); }
  }
  notes = String(notes).replace(/\r\n/g, '\n').trim();
  if (notes.length > MAX_NOTES_CHARS) {
    console.warn('Предупреждение: заметки длиннее ' + MAX_NOTES_CHARS + ' символов — лишнее отброшено.');
    notes = notes.slice(0, MAX_NOTES_CHARS);
  }

  let publishedAt = arg('published', '');
  if (!publishedAt) publishedAt = new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(publishedAt)) fail('--published должен быть в формате YYYY-MM-DD');

  const keyPath = path.resolve(arg('key', path.join(__dirname, 'update-keys', 'lume-update-private.pem')));
  let privateKey;
  try { privateKey = crypto.createPrivateKey(fs.readFileSync(keyPath, 'utf8')); }
  catch { fail('не удалось прочитать закрытый ключ Ed25519: ' + keyPath); }
  if (privateKey.asymmetricKeyType !== 'ed25519') fail('ключ в ' + keyPath + ' не Ed25519');

  const sha256 = await hashFile(installerPath);
  const payload = signaturePayload(sha256);
  const signature = crypto.sign(null, payload, privateKey).toString('base64');

  const publicKey = crypto.createPublicKey(privateKey);
  if (!crypto.verify(null, payload, publicKey, Buffer.from(signature, 'base64'))) {
    fail('подпись не прошла самопроверку');
  }

  const feed = {
    version: String(version).trim(),
    publishedAt,
    notes,
    url,
    size: st.size,
    sha256,
    signature,
  };
  const outPath = path.resolve(arg('out', path.join(__dirname, 'release', 'update-feed.json')));
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(feed, null, 2) + '\n', 'utf8');

  console.log('Версия:      ' + feed.version);
  console.log('Установщик:  ' + installerPath + ' (' + feed.size + ' байт)');
  console.log('SHA-256:     ' + sha256);
  console.log('Подпись:     ' + signature.slice(0, 24) + '… (Ed25519, проверена)');
  console.log('Записано:    ' + outPath);
})().catch((e) => fail(e && e.message ? e.message : String(e)));
