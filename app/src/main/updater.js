/* Lume · обновления «по воздуху».
   Проверяет HTTPS-канал (JSON с версией, заметками, адресом установщика, размером,
   SHA-256 и подписью Ed25519), скачивает установщик во временную папку, сверяет
   размер, контрольную сумму и подпись, затем запускает тихую установку NSIS
   поверх текущей папки Lume. Модуль не зависит от Electron и принимает
   зависимости через параметры — так его можно проверять без сети и установщика. */
'use strict';

const nodeFs = require('node:fs');
const nodePath = require('node:path');
const nodeCrypto = require('node:crypto');
const { spawn: nodeSpawn } = require('node:child_process');

const SIGNATURE_PREFIX = 'lume-update-v1:';
const MAX_FEED_BYTES = 256 * 1024;
const MAX_INSTALLER_BYTES = 600 * 1024 * 1024;
const FEED_TIMEOUT_MS = 90000;
const DOWNLOAD_IDLE_MS = 60000;
const MAX_NOTES_CHARS = 4000;
const STAGED_INSTALLER_NAME = 'Lume-Setup.exe';

function friendlyError(message) {
  const error = new Error(message);
  error.lumeFriendly = true;
  return error;
}

function errorMessage(error, fallback) {
  if (error && error.lumeFriendly) return error.message;
  return fallback;
}

/* ------------------------------------------------------------------ */
/*  Версии и разбор канала                                             */
/* ------------------------------------------------------------------ */

function parseVersion(value) {
  const match = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-([0-9A-Za-z.-]{1,48}))?(?:\+[0-9A-Za-z.-]{1,48})?$/.exec(String(value || '').trim());
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    pre: match[4] ? match[4].split('.') : [],
  };
}

function compareVersions(a, b) {
  const left = typeof a === 'string' ? parseVersion(a) : a;
  const right = typeof b === 'string' ? parseVersion(b) : b;
  if (!left || !right) throw new Error('Некорректная версия');
  for (const key of ['major', 'minor', 'patch']) {
    if (left[key] !== right[key]) return left[key] > right[key] ? 1 : -1;
  }
  if (!left.pre.length && !right.pre.length) return 0;
  if (!left.pre.length) return 1;
  if (!right.pre.length) return -1;
  const length = Math.max(left.pre.length, right.pre.length);
  for (let index = 0; index < length; index++) {
    const x = left.pre[index];
    const y = right.pre[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    const xNum = /^\d+$/.test(x);
    const yNum = /^\d+$/.test(y);
    if (xNum && yNum) {
      const diff = Number(x) - Number(y);
      if (diff) return diff > 0 ? 1 : -1;
    } else if (xNum !== yNum) {
      return xNum ? -1 : 1;
    } else if (x !== y) {
      return x > y ? 1 : -1;
    }
  }
  return 0;
}

function isAllowedUrl(value, allowInsecureLocal = false) {
  let url;
  try { url = new URL(String(value || '')); } catch { return false; }
  if (url.protocol === 'https:') return !url.username && !url.password;
  if (allowInsecureLocal && url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return true;
  return false;
}

function publicKeyProblem(publicKey, cryptoImpl = nodeCrypto) {
  if (!publicKey) return '';
  try {
    const key = cryptoImpl.createPublicKey(publicKey);
    if (key.asymmetricKeyType !== 'ed25519') return 'Ключ подписи обновлений должен быть Ed25519';
    return '';
  } catch {
    return 'Не удалось прочитать ключ подписи обновлений (нужен публичный ключ Ed25519 в PEM)';
  }
}

function normalizeFeed(raw, options = {}) {
  const { publicKey = '', baseUrl = '', allowInsecureLocal = false } = options;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Канал обновлений вернул не объект с описанием версии' };
  const version = String(raw.version || '').trim();
  if (!parseVersion(version)) return { ok: false, error: 'В канале обновлений указана некорректная версия' };
  const notes = typeof raw.notes === 'string' ? raw.notes.replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTES_CHARS) : '';
  const publishedAt = typeof raw.publishedAt === 'string' ? raw.publishedAt.trim().slice(0, 40) : '';
  let url = '';
  try {
    url = baseUrl ? new URL(String(raw.url || ''), baseUrl).href : new URL(String(raw.url || '')).href;
  } catch {
    return { ok: false, error: 'В канале обновлений указан некорректный адрес установщика' };
  }
  if (!isAllowedUrl(url, allowInsecureLocal)) {
    return { ok: false, error: 'Адрес установщика обновления должен начинаться с https://' };
  }
  const size = Number(raw.size);
  if (!Number.isInteger(size) || size <= 0 || size > MAX_INSTALLER_BYTES) {
    return { ok: false, error: 'В канале обновлений указан недопустимый размер установщика' };
  }
  const sha256 = String(raw.sha256 || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    return { ok: false, error: 'В канале обновлений нет корректной контрольной суммы SHA-256' };
  }
  const signature = typeof raw.signature === 'string' ? raw.signature.trim() : '';
  if (publicKey) {
    const keyProblem = publicKeyProblem(publicKey);
    if (keyProblem) return { ok: false, error: keyProblem };
    if (!signature) return { ok: false, error: 'У обновления нет цифровой подписи — канал отклонён' };
  }
  return {
    ok: true,
    release: { version, notes, publishedAt, url, size, sha256, signature },
  };
}

function signaturePayload(sha256) {
  // Подписывается именно контрольная сумма файла: сам установщик на 120 МБ
  // целиком в память читать не нужно, а подменить файл без закрытого ключа нельзя.
  return Buffer.from(`${SIGNATURE_PREFIX}${String(sha256 || '').toLowerCase()}`, 'utf8');
}

function verifyReleaseSignature({ sha256, signature, publicKey, cryptoImpl = nodeCrypto } = {}) {
  if (!publicKey) return { ok: true, signed: false };
  if (!signature) return { ok: false, error: 'У обновления нет цифровой подписи' };
  let data;
  try { data = Buffer.from(String(signature), 'base64'); } catch { return { ok: false, error: 'Цифровая подпись обновления повреждена' }; }
  if (!data.length) return { ok: false, error: 'Цифровая подпись обновления пуста' };
  try {
    const key = cryptoImpl.createPublicKey(publicKey);
    if (key.asymmetricKeyType !== 'ed25519') return { ok: false, error: 'Ключ подписи обновлений должен быть Ed25519' };
    const valid = cryptoImpl.verify(null, signaturePayload(sha256), key, data);
    return valid ? { ok: true, signed: true } : { ok: false, error: 'Цифровая подпись обновления недействительна' };
  } catch {
    return { ok: false, error: 'Не удалось проверить цифровую подпись обновления' };
  }
}

/* ------------------------------------------------------------------ */
/*  Запуск установщика NSIS                                            */
/* ------------------------------------------------------------------ */

// NSIS понимает /D=<папка> только последним аргументом и без кавычек.
// Если в пути установки есть пробелы, child_process.spawn с обычными аргументами
// закавычит "/D=C:\Program Files\Lume" — шаблон electron-builder 26.18.0 (GetDParameter)
// оставит закрывающую кавычку в $INSTDIR. Поэтому такой запуск идёт через
// windowsVerbatimArguments, а установщик при необходимости копируется в папку без пробелов.
function planInstallerLaunch({ installerPath, installDir, stagingDir = '', fsImpl = nodeFs, pathImpl = nodePath } = {}) {
  const dir = String(installDir || '');
  if (!dir || !pathImpl.isAbsolute(dir)) return { ok: false, error: 'Не удалось определить папку установки Lume' };
  if (!installerPath) return { ok: false, error: 'Установщик обновления не найден' };
  const args = ['/S', '--updated', '--force-run', `/D=${dir}`];
  const hasSpace = (value) => /\s/.test(String(value || ''));
  if (!hasSpace(dir)) {
    return { ok: true, file: installerPath, args, options: { detached: true, stdio: 'ignore' } };
  }
  if (!hasSpace(installerPath)) {
    return { ok: true, file: installerPath, args, options: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true } };
  }
  if (!stagingDir || hasSpace(stagingDir)) {
    return { ok: false, error: 'Не удалось подобрать папку для запуска установщика без пробелов в пути' };
  }
  const stagedPath = pathImpl.join(stagingDir, STAGED_INSTALLER_NAME);
  try {
    fsImpl.mkdirSync(stagingDir, { recursive: true });
    fsImpl.copyFileSync(installerPath, stagedPath);
  } catch (error) {
    return { ok: false, error: `Не удалось подготовить установщик обновления: ${(error && error.message) || error}` };
  }
  return {
    ok: true,
    file: stagedPath,
    args,
    options: { detached: true, stdio: 'ignore', windowsVerbatimArguments: true },
    stagedPath,
  };
}

function launchDetached(plan, spawnImpl) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawnImpl(plan.file, plan.args, plan.options);
    } catch (error) {
      resolve({ ok: false, error: `Не удалось запустить установщик: ${(error && error.message) || error}` });
      return;
    }
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    if (!child || typeof child.once !== 'function') {
      finish({ ok: true, pid: child && child.pid });
      return;
    }
    child.once('error', (error) => finish({ ok: false, error: `Не удалось запустить установщик: ${(error && error.message) || error}` }));
    child.once('spawn', () => {
      try { if (typeof child.unref === 'function') child.unref(); } catch { /* ignore */ }
      finish({ ok: true, pid: child.pid });
    });
  });
}

/* ------------------------------------------------------------------ */
/*  Чтение ответов и файлов                                            */
/* ------------------------------------------------------------------ */

async function readBytesLimited(response, limit) {
  const chunks = [];
  let total = 0;
  const push = (chunk) => {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.length;
    if (total > limit) throw friendlyError('Ответ сервера обновлений слишком большой');
    chunks.push(buffer);
  };
  const body = response && response.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) push(value);
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
  } else if (typeof (response && response.arrayBuffer) === 'function') {
    push(await response.arrayBuffer());
  } else if (typeof (response && response.text) === 'function') {
    push(Buffer.from(await response.text(), 'utf8'));
  }
  return Buffer.concat(chunks);
}

async function* iterateBody(response) {
  const body = response && response.body;
  if (body && typeof body.getReader === 'function') {
    const reader = body.getReader();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) yield value;
      }
    } finally {
      try { reader.releaseLock(); } catch { /* ignore */ }
    }
    return;
  }
  if (body && typeof body[Symbol.asyncIterator] === 'function') {
    for await (const chunk of body) yield chunk;
    return;
  }
  if (typeof (response && response.arrayBuffer) === 'function') {
    yield Buffer.from(await response.arrayBuffer());
  } else if (typeof (response && response.text) === 'function') {
    yield Buffer.from(await response.text(), 'utf8');
  }
}

function hashFile(filePath, fsImpl, cryptoImpl) {
  return new Promise((resolve, reject) => {
    const hash = cryptoImpl.createHash('sha256');
    const stream = fsImpl.createReadStream(filePath);
    stream.on('error', reject);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

function safeVersionPart(version) {
  return String(version || '0.0.0').replace(/[^0-9A-Za-z.-]/g, '-').slice(0, 40) || '0.0.0';
}

function formatMegabytes(bytes) {
  return `${(Number(bytes) / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
}

/* ------------------------------------------------------------------ */
/*  Менеджер обновлений                                                */
/* ------------------------------------------------------------------ */

function createUpdater(options = {}) {
  const {
    currentVersion = '0.0.0',
    platform = process.platform,
    packaged = true,
    getConfig = () => ({}),
    fetchImpl = globalThis.fetch ? globalThis.fetch.bind(globalThis) : null,
    spawnImpl = nodeSpawn,
    fsImpl = nodeFs,
    pathImpl = nodePath,
    cryptoImpl = nodeCrypto,
    tempDir = '',
    stagingDir = '',
    installDir = '',
    onChanged = () => {},
    now = () => Date.now(),
    allowInsecureLocal = false,
  } = options;

  let state = 'idle';
  let release = null;
  let lastError = '';
  let progress = 0;
  let downloadedBytes = 0;
  let installerPath = '';
  let checkedAt = 0;
  let signedDownload = false;
  let downloadController = null;
  let cancelRequested = false;

  function readConfig() {
    let raw;
    try { raw = getConfig() || {}; } catch (error) {
      return { error: `Не удалось прочитать настройки обновлений: ${(error && error.message) || error}` };
    }
    if (typeof raw !== 'object') raw = {};
    return {
      feedUrl: typeof raw.feedUrl === 'string' ? raw.feedUrl.trim() : '',
      publicKey: typeof raw.publicKey === 'string' ? raw.publicKey.replace(/\\n/g, '\n').trim() : '',
    };
  }

  function inspectConfig(config) {
    if (config.error) return { ok: false, issue: config.error };
    if (!config.feedUrl) return { ok: false, issue: 'Канал обновлений не настроен — укажите feedUrl в resources/update-config.json' };
    if (!isAllowedUrl(config.feedUrl, allowInsecureLocal)) return { ok: false, issue: 'Адрес канала обновлений должен начинаться с https://' };
    const keyProblem = publicKeyProblem(config.publicKey, cryptoImpl);
    if (keyProblem) return { ok: false, issue: keyProblem };
    return { ok: true, feedUrl: config.feedUrl, publicKey: config.publicKey };
  }

  function messageFor(configInfo) {
    if (state === 'checking') return 'Проверяем обновления…';
    if (state === 'up-to-date') return `Установлена последняя версия Lume (${currentVersion})`;
    if (state === 'available' && release) return `Доступно обновление Lume ${release.version}`;
    if (state === 'downloading' && release) return `Загрузка обновления ${release.version}… ${progress}% из ${formatMegabytes(release.size)}`;
    if (state === 'downloaded' && release) {
      return signedDownload
        ? `Обновление ${release.version} загружено: подпись Ed25519 и контрольная сумма проверены`
        : `Обновление ${release.version} загружено: контрольная сумма SHA-256 проверена`;
    }
    if (state === 'installing') return 'Запускаем установщик — Lume закроется и снова откроется уже обновлённым';
    if (state === 'error') return lastError || 'Не удалось выполнить действие с обновлением';
    // idle
    if (!configInfo.ok) return configInfo.issue;
    return 'Проверка ещё не выполнялась — нажмите «Проверить»';
  }

  function getStatus() {
    const config = readConfig();
    const configInfo = inspectConfig(config);
    let feedHost = '';
    if (isAllowedUrl(config.feedUrl, allowInsecureLocal)) {
      try { feedHost = new URL(config.feedUrl).host; } catch { feedHost = ''; }
    }
    return {
      configured: configInfo.ok,
      feedHost,
      currentVersion: String(currentVersion),
      canInstall: !!(packaged && platform === 'win32' && installDir),
      signed: !!config.publicKey,
      state,
      release: release ? { ...release } : null,
      progress,
      downloadedBytes,
      totalBytes: release ? release.size : 0,
      checkedAt,
      error: state === 'error' ? lastError : '',
      message: messageFor(configInfo),
    };
  }

  function emit() {
    try { onChanged(getStatus()); } catch { /* слушатель не должен ломать обновление */ }
  }

  function resetDownloadState() {
    release = null;
    installerPath = '';
    progress = 0;
    downloadedBytes = 0;
    signedDownload = false;
  }

  async function check() {
    if (state === 'checking' || state === 'downloading' || state === 'installing') {
      return { ok: false, error: 'Операция с обновлением уже выполняется', status: getStatus() };
    }
    const config = readConfig();
    const configInfo = inspectConfig(config);
    resetDownloadState();
    lastError = '';
    if (!configInfo.ok) {
      state = 'idle';
      lastError = configInfo.issue;
      emit();
      return { ok: false, error: configInfo.issue, status: getStatus() };
    }
    if (typeof fetchImpl !== 'function') {
      lastError = 'Сетевая загрузка недоступна';
      state = 'error';
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    }
    state = 'checking';
    lastError = '';
    emit();
    const controller = new AbortController();
    const timer = setTimeout(() => { try { controller.abort(); } catch { /* ignore */ } }, FEED_TIMEOUT_MS);
    try {
      const response = await fetchImpl(configInfo.feedUrl, {
        headers: { accept: 'application/json', 'cache-control': 'no-cache' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response || !response.ok) {
        throw friendlyError(`Сервер обновлений ответил ошибкой${response && response.status ? ` ${response.status}` : ''}`);
      }
      if (response.url && !isAllowedUrl(response.url, allowInsecureLocal)) {
        throw friendlyError('Канал обновлений перенаправил на небезопасный адрес');
      }
      const bytes = await readBytesLimited(response, MAX_FEED_BYTES);
      let raw;
      try { raw = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, '')); } catch { throw friendlyError('Сервер обновлений вернул не JSON'); }
      const normalized = normalizeFeed(raw, { publicKey: configInfo.publicKey, baseUrl: configInfo.feedUrl, allowInsecureLocal });
      if (!normalized.ok) throw friendlyError(normalized.error);
      const next = normalized.release;
      // Подпись относится к SHA-256 установщика, поэтому проверить её можно уже по каналу —
      // подделанный или чужой канал отклоняется до загрузки большого файла.
      const feedSignature = verifyReleaseSignature({ sha256: next.sha256, signature: next.signature, publicKey: configInfo.publicKey, cryptoImpl });
      if (!feedSignature.ok) {
        throw friendlyError(`Канал обновлений отклонён: ${feedSignature.error.charAt(0).toLowerCase()}${feedSignature.error.slice(1)}`);
      }
      checkedAt = now();
      if (compareVersions(next.version, currentVersion) > 0) {
        release = next;
        state = 'available';
        emit();
        return { ok: true, updateAvailable: true, status: getStatus() };
      }
      release = null;
      state = 'up-to-date';
      emit();
      return { ok: true, updateAvailable: false, status: getStatus() };
    } catch (error) {
      checkedAt = now();
      const timeout = error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      lastError = timeout
        ? 'Сервер обновлений не ответил вовремя'
        : errorMessage(error, 'Не удалось связаться с сервером обновлений. Проверьте подключение к интернету');
      state = 'error';
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    } finally {
      clearTimeout(timer);
    }
  }

  async function download() {
    if (!release || (state !== 'available' && state !== 'error')) {
      return { ok: false, error: 'Нет доступного обновления для загрузки', status: getStatus() };
    }
    const config = readConfig();
    const configInfo = inspectConfig(config);
    if (!configInfo.ok) {
      lastError = configInfo.issue;
      state = 'error';
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    }
    if (typeof fetchImpl !== 'function') {
      lastError = 'Сетевая загрузка недоступна';
      state = 'error';
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    }
    if (!tempDir) {
      lastError = 'Не задана папка для загрузки обновлений';
      state = 'error';
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    }
    if (stagingDir) {
      // Прошлая попытка установки могла оставить копию установщика в служебной папке.
      try { fsImpl.rmSync(pathImpl.join(stagingDir, STAGED_INSTALLER_NAME), { force: true }); } catch { /* занят — не мешает загрузке */ }
    }
    const current = { ...release };
    const partPath = pathImpl.join(tempDir, `Lume-Setup-${safeVersionPart(current.version)}.part`);
    const finalPath = pathImpl.join(tempDir, `Lume-Setup-${safeVersionPart(current.version)}.exe`);
    const controller = new AbortController();
    downloadController = controller;
    cancelRequested = false;
    let idleTimer = null;
    let idleTimedOut = false;
    const resetIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => { idleTimedOut = true; try { controller.abort(); } catch { /* ignore */ } }, DOWNLOAD_IDLE_MS);
    };
    let lastEmitAt = 0;
    lastError = '';
    progress = 0;
    downloadedBytes = 0;
    state = 'downloading';
    emit();
    try {
      fsImpl.mkdirSync(tempDir, { recursive: true });
      try { fsImpl.rmSync(finalPath, { force: true }); } catch { /* ignore */ }
      resetIdle();
      const response = await fetchImpl(current.url, {
        headers: { accept: 'application/octet-stream', 'cache-control': 'no-cache' },
        cache: 'no-store',
        signal: controller.signal,
      });
      if (!response || !response.ok) {
        throw friendlyError(`Сервер обновлений ответил ошибкой${response && response.status ? ` ${response.status}` : ''}`);
      }
      if (response.url && !isAllowedUrl(response.url, allowInsecureLocal)) {
        throw friendlyError('Загрузка обновления перенаправлена на небезопасный адрес');
      }
      const declaredLength = Number(response.headers && typeof response.headers.get === 'function' ? response.headers.get('content-length') : 0);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_INSTALLER_BYTES) {
        throw friendlyError('Установщик обновления больше допустимого размера');
      }
      const hash = cryptoImpl.createHash('sha256');
      let fd = null;
      let written = 0;
      try {
        fd = fsImpl.openSync(partPath, 'w');
        for await (const chunk of iterateBody(response)) {
          resetIdle();
          const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          written += buffer.length;
          if (written > current.size) {
            throw friendlyError('Загруженный файл больше заявленного в канале обновлений размера');
          }
          hash.update(buffer);
          fsImpl.writeSync(fd, buffer);
          downloadedBytes = written;
          const percent = Math.min(99, Math.floor((written / current.size) * 100));
          const stamp = now();
          if (percent !== progress && (stamp - lastEmitAt >= 120 || percent >= progress + 1)) {
            progress = percent;
            lastEmitAt = stamp;
            emit();
          }
        }
      } finally {
        if (fd !== null) { try { fsImpl.closeSync(fd); } catch { /* ignore */ } }
        if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
      }
      if (cancelRequested) throw friendlyError('Загрузка отменена');
      if (written !== current.size) {
        throw friendlyError(`Размер загруженного файла не совпадает с заявленным (${written} из ${current.size} байт)`);
      }
      const sha256 = hash.digest('hex');
      if (sha256 !== current.sha256) {
        throw friendlyError('Файл обновления повреждён: контрольная сумма SHA-256 не совпадает');
      }
      const signature = verifyReleaseSignature({ sha256, signature: current.signature, publicKey: configInfo.publicKey, cryptoImpl });
      if (!signature.ok) throw friendlyError(`${signature.error} — файл удалён`);
      fsImpl.renameSync(partPath, finalPath);
      installerPath = finalPath;
      signedDownload = signature.signed;
      progress = 100;
      downloadedBytes = current.size;
      state = 'downloaded';
      emit();
      return { ok: true, status: getStatus() };
    } catch (error) {
      if (idleTimer) { clearTimeout(idleTimer); idleTimer = null; }
      try { fsImpl.rmSync(partPath, { force: true }); } catch { /* ignore */ }
      progress = 0;
      downloadedBytes = 0;
      if (cancelRequested) {
        cancelRequested = false;
        state = 'available';
        emit();
        return { ok: false, canceled: true, error: 'Загрузка отменена', status: getStatus() };
      }
      const aborted = error && (error.name === 'AbortError' || error.name === 'TimeoutError');
      lastError = idleTimedOut || aborted
        ? 'Сервер перестал присылать данные — загрузка прервана'
        : errorMessage(error, 'Не удалось загрузить обновление. Проверьте подключение к интернету');
      state = 'error';
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    } finally {
      if (downloadController === controller) downloadController = null;
    }
  }

  function cancelDownload() {
    if (state !== 'downloading') return { ok: false, error: 'Загрузка сейчас не идёт', status: getStatus() };
    cancelRequested = true;
    try { if (downloadController) downloadController.abort(); } catch { /* ignore */ }
    return { ok: true, status: getStatus() };
  }

  async function install() {
    if (state !== 'downloaded' || !installerPath || !release) {
      return { ok: false, error: 'Обновление ещё не загружено', status: getStatus() };
    }
    if (!packaged || platform !== 'win32') {
      return { ok: false, error: 'Установка обновлений доступна только в собранной версии Lume для Windows', status: getStatus() };
    }
    if (!installDir) {
      return { ok: false, error: 'Не удалось определить папку установки Lume', status: getStatus() };
    }
    const current = { ...release };
    const config = readConfig();
    const publicKey = config.publicKey && !publicKeyProblem(config.publicKey, cryptoImpl) ? config.publicKey : '';
    // Повторная проверка файла прямо перед запуском: его могли подменить после загрузки.
    try {
      const stat = fsImpl.statSync(installerPath);
      if (!stat.isFile() || stat.size !== current.size) {
        throw friendlyError('Файл обновления изменился или удалён — скачайте его заново');
      }
      const sha256 = await hashFile(installerPath, fsImpl, cryptoImpl);
      if (sha256 !== current.sha256) {
        throw friendlyError('Файл обновления повреждён — скачайте его заново');
      }
      const signature = verifyReleaseSignature({ sha256, signature: current.signature, publicKey, cryptoImpl });
      if (!signature.ok) throw friendlyError(signature.error);
    } catch (error) {
      lastError = errorMessage(error, 'Не удалось проверить файл обновления перед установкой');
      state = 'error';
      try { fsImpl.rmSync(installerPath, { force: true }); } catch { /* ignore */ }
      installerPath = '';
      progress = 0;
      downloadedBytes = 0;
      emit();
      return { ok: false, error: lastError, status: getStatus() };
    }
    const plan = planInstallerLaunch({ installerPath, installDir, stagingDir, fsImpl, pathImpl });
    if (!plan.ok) {
      lastError = plan.error;
      emit();
      return { ok: false, error: plan.error, status: getStatus() };
    }
    lastError = '';
    state = 'installing';
    emit();
    const launched = await launchDetached(plan, spawnImpl);
    if (!launched.ok) {
      lastError = launched.error;
      state = 'downloaded';
      emit();
      return { ok: false, error: launched.error, status: getStatus() };
    }
    return { ok: true, status: getStatus(), pid: launched.pid || 0 };
  }

  function cleanupStale() {
    // Вызывается при запуске и повторно через 15 секунд: подчищает прерванные
    // загрузки и копию установщика, оставшуюся в служебной папке после прошлого
    // обновления. Активную загрузку и уже скачанный установщик не трогаем —
    // иначе повторная уборка удалит .part или .exe прямо посреди обновления.
    if (state === 'downloading' || state === 'downloaded' || state === 'installing') return;
    const dirs = [[tempDir, /^Lume-Setup-.*\.(part|exe)$/i]];
    if (stagingDir) dirs.push([stagingDir, new RegExp(`^${STAGED_INSTALLER_NAME.replace('.', '\\.')}$`, 'i')]);
    for (const [dir, pattern] of dirs) {
      if (!dir) continue;
      let names = [];
      try { names = fsImpl.readdirSync(dir); } catch { continue; }
      for (const name of names) {
        if (!pattern.test(name)) continue;
        try { fsImpl.rmSync(pathImpl.join(dir, name), { force: true, recursive: true }); } catch { /* файл ещё занят установщиком */ }
      }
    }
  }

  return { getStatus, check, download, cancelDownload, install, cleanupStale };
}

module.exports = {
  SIGNATURE_PREFIX,
  MAX_FEED_BYTES,
  MAX_INSTALLER_BYTES,
  FEED_TIMEOUT_MS,
  DOWNLOAD_IDLE_MS,
  parseVersion,
  compareVersions,
  isAllowedUrl,
  normalizeFeed,
  signaturePayload,
  verifyReleaseSignature,
  planInstallerLaunch,
  createUpdater,
};
