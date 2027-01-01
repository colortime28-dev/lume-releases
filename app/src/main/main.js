/* Lume · главный процесс Electron */
'use strict';

const {
  app, BrowserWindow, ipcMain, session, shell, Menu, dialog, clipboard, net, webContents, screen,
} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { pathToFileURL, fileURLToPath } = require('node:url');
const adblock = require('./adblock');
const musicHelper = require('./music-helper');
const { comboFromInput } = require('./shortcuts');
const { createVaultStore, generateTotp } = require('./vault');
const { createByedpiManager } = require('./byedpi');
const { createTorManager, buildBypassPac } = require('./tor');
const { createVpnManager, parseProfileLink, parseSubscriptionText } = require('./vpn');
const { createSuggester } = require('./suggest');
const translatorLib = require('./translator');
const { createAutostartManager } = require('./autostart');
const { createUpdater } = require('./updater');
const { createDefaultBrowserManager, extractLaunchUrls } = require('./default-browser');
const crxLib = require('./crx');
const bookmarkFiles = require('./bookmarks');
const importers = require('./importers');

// Меньше фоновой работы Chromium: отключаем ненужные для Lume подсистемы
// (Cast, переводчик, оптимизатор Google) и ограничиваем кеш.
// HardwareMediaKeyHandling не отключаем: он отвечает за Media Session и
// системные медиа-кнопки Windows (SMTC) — иначе система не видит, что играет музыка.
const DISABLED_FEATURES = [
  'MediaRouter',
  'DialMediaRouteProvider',
  'GlobalMediaControls',
  'GlobalMediaControlsCastStartStop',
  'InterestFeedContentSuggestions',
  'Translate',
  'OptimizationHints',
  'OptimizationGuideModelDownloading',
];
app.commandLine.appendSwitch('disable-features', DISABLED_FEATURES.join(','));
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disk-cache-size', String(192 * 1024 * 1024));

const APP_NAME = 'Lume';
// Локальные HTML-файлы из аргументов запуска (перетащили на ярлык, «Открыть с помощью», file:// из командной строки).
function extractLocalFileArgs(argv) {
  const out = [];
  for (const raw of Array.isArray(argv) ? argv.slice(1) : []) {
    if (typeof raw !== 'string') continue;
    const value = raw.trim().replace(/^"+|"+$/g, '');
    if (!value || value.startsWith('-')) continue;
    if (/^file:\/\//i.test(value)) {
      try { const u = new URL(value); if (u.protocol === 'file:' && !out.includes(u.href)) out.push(u.href); } catch { /* ignore */ }
      continue;
    }
    if (!/\.(html?|xhtml|mht|mhtml)$/i.test(value)) continue;
    if (!path.isAbsolute(value)) continue;
    try { const url = pathToFileURL(value).href; if (!out.includes(url)) out.push(url); } catch { /* ignore */ }
  }
  return out.slice(0, 12);
}
// Ссылки http/https, с которыми запущен Lume (браузер по умолчанию): откроем вкладками при старте.
const startupLaunchUrls = [...extractLaunchUrls(process.argv), ...extractLocalFileArgs(process.argv)];
const PARTITION = 'persist:lume';
const PRIVATE_PARTITION = 'lume-private';
const SRC_ROOT = path.join(__dirname, '..');
const ASSETS_DIR = path.join(SRC_ROOT, 'assets');
const PRELOAD = path.join(__dirname, 'preload.js');
const WEBVIEW_PRELOAD = path.join(__dirname, 'webview-preload.js');
const RADIO_PRELOAD = path.join(__dirname, 'radio-preload.js');

if (process.env.LUME_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.LUME_USER_DATA));
}
// Имя записи автозапуска в HKCU\...\Run. Переменная окружения нужна smoke-тесту,
// чтобы проверять переключение на отдельной записи и не трогать запись пользователя.
const APP_USER_MODEL_ID = (() => {
  const custom = String(process.env.LUME_APP_USER_MODEL_ID || '').trim();
  return /^[A-Za-z0-9._-]{1,80}$/.test(custom) ? custom : 'com.lume.browser';
})();
if (process.platform === 'win32') app.setAppUserModelId(APP_USER_MODEL_ID);

let mainWindow = null;
let privateWindow = null;
const activeDownloads = new Map();
const downloadOwners = new Map(); // id загрузки -> окно, которому она принадлежит
const guestOwners = new WeakMap(); // webview-страница -> окно, которому она принадлежит

/* ------------------------------------------------------------------ */
/*  Небольшие файловые помощники                                       */
/* ------------------------------------------------------------------ */

const statePath = () => path.join(app.getPath('userData'), 'lume-state.json');
const windowStatePath = () => path.join(app.getPath('userData'), 'window-state.json');
const permissionsPath = () => path.join(app.getPath('userData'), 'site-permissions.json');

// Папка загрузок: переменная окружения (для тестов) → выбранная в настройках → системная «Загрузки».
let downloadsDirCache = null;
function normalizeDownloadsDir(value) {
  if (typeof value !== 'string') return '';
  const raw = value.trim();
  if (!raw || raw.includes('\0')) return '';
  try {
    const abs = path.resolve(raw);
    return path.isAbsolute(abs) ? abs : '';
  } catch {
    return '';
  }
}
function updateDownloadsDirCacheFromStore(data) {
  const configured = data && data.settings && data.settings.downloads ? data.settings.downloads.dir : '';
  downloadsDirCache = normalizeDownloadsDir(configured);
}
// Безопасное имя файла загрузки: убираем запрещённые в Windows символы, хвостовые
// точки/пробелы и зарезервированные имена устройств (CON, NUL, COM1…), иначе
// сайт может предложить «CON» или «..» и запись уйдёт не туда или сломается.
function sanitizeDownloadFileName(raw) {
  let name = String(raw || 'download')
    .replace(/[<>:\"/\\|?*\u0000-\u001F]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim();
  if (!name || /^\.+$/.test(name)) name = 'download';
  const base = name.replace(/\.[^.]*$/, '');
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) || /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) name = `_${name}`;
  return name.slice(0, 180) || 'download';
}

// MIME-тип картинки → расширение файла. Нужно для адресов без расширения
// (/photo?id=123) и для data:/blob:-картинок, которые скачиваются из контекстного меню.
const IMAGE_MIME_EXTENSIONS = {
  'image/png': '.png',
  'image/apng': '.apng',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/tiff': '.tif',
  'image/heic': '.heic',
  'image/heif': '.heif',
};
const KNOWN_IMAGE_EXTENSIONS = new Set(['.png', '.apng', '.jpg', '.jpeg', '.jfif', '.gif', '.webp', '.avif', '.bmp', '.svg', '.ico', '.tif', '.tiff', '.heic', '.heif']);
function extensionForMime(mime) {
  const key = String(mime || '').split(';')[0].trim().toLowerCase();
  return IMAGE_MIME_EXTENSIONS[key] || '';
}
// Имя загрузки с правильным расширением: если сайт отдал картинку по адресу без расширения
// или с чужим расширением (img.php?id=1), подставляем его по MIME-типу.
function withExtensionForMime(filename, mime) {
  const name = sanitizeDownloadFileName(filename);
  const ext = extensionForMime(mime);
  if (!ext) return name;
  const current = path.extname(name).toLowerCase();
  if (current && KNOWN_IMAGE_EXTENSIONS.has(current)) return name;
  if (current) return `${name.slice(0, -current.length)}${ext}`;
  return `${name}${ext}`;
}
// Свободный путь в папке загрузок: «photo.png», «photo (1).png», «photo (2).png»…
function uniqueDownloadPath(filename) {
  const dir = downloadsDir();
  fs.mkdirSync(dir, { recursive: true });
  const safeName = sanitizeDownloadFileName(filename);
  const parsed = path.parse(safeName);
  let candidate = path.join(dir, safeName);
  let index = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${parsed.name} (${index})${parsed.ext}`);
    index += 1;
  }
  return candidate;
}

// Путь внутри папки (после realpath): защищает IPC открытия загрузок от подмены пути.
function isPathInsideDir(filePath, dir) {
  try {
    const root = fs.realpathSync.native(dir);
    const target = fs.realpathSync.native(filePath);
    const rel = path.relative(root.toLowerCase(), target.toLowerCase());
    return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
  } catch { return false; }
}

function downloadsDir() {
  if (downloadsDirCache === null) {
    const saved = readJson(statePath(), {});
    updateDownloadsDirCacheFromStore(saved);
  }
  if (downloadsDirCache) return downloadsDirCache;
  if (process.env.LUME_DOWNLOADS_DIR) return path.resolve(process.env.LUME_DOWNLOADS_DIR);
  return app.getPath('downloads');
}
function defaultDownloadsDir() {
  return process.env.LUME_DOWNLOADS_DIR ? path.resolve(process.env.LUME_DOWNLOADS_DIR) : app.getPath('downloads');
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const text = JSON.stringify(data, null, 2);
    // Атомарная запись: сначала во временный файл рядом, затем переименование.
    // Если Lume завершится посреди записи, старый файл состояния останется целым.
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(tmp, text, 'utf8');
      fs.renameSync(tmp, file);
      return true;
    } catch { /* запасной путь ниже */ }
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    fs.writeFileSync(file, text, 'utf8');
    return true;
  } catch (error) {
    console.error('[Lume] Не удалось сохранить файл:', file, error.message);
    return false;
  }
}

// Стабильность: неожиданные ошибки в главном процессе не должны ронять браузер —
// пишем стек в stderr и продолжаем работу.
process.on('uncaughtException', (error) => {
  try { console.error('[Lume] Необработанная ошибка главного процесса:', (error && error.stack) || error); } catch { /* ignore */ }
});
process.on('unhandledRejection', (reason) => {
  try { console.error('[Lume] Необработанный reject в главном процессе:', (reason && reason.stack) || reason); } catch { /* ignore */ }
});
app.on('child-process-gone', (_event, details) => {
  try {
    if (details && details.reason && details.reason !== 'clean-exit') {
      console.error('[Lume] Дочерний процесс завершился:', details.type, details.reason, details.exitCode);
    }
  } catch { /* ignore */ }
});

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function sendToRenderer(channel, payload, target) {
  // target === undefined — главное окно; явный null означает «никому не отправлять».
  const win = target === undefined ? mainWindow : target;
  if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
    win.webContents.send(channel, payload);
  }
}

function windowForContents(contents) {
  if (!contents) return null;
  const mapped = guestOwners.get(contents);
  if (mapped && !mapped.isDestroyed()) return mapped;
  const win = BrowserWindow.fromWebContents(contents);
  return win && !win.isDestroyed() ? win : null;
}

function targetWindow(sender) {
  const win = BrowserWindow.fromWebContents(sender);
  if (win && !win.isDestroyed()) return win;
  if (privateWindow && !privateWindow.isDestroyed() && privateWindow.webContents === sender) return privateWindow;
  return mainWindow && !mainWindow.isDestroyed() ? mainWindow : null;
}

const isPrivateSender = (sender) => !!(privateWindow && !privateWindow.isDestroyed() && privateWindow.webContents === sender);

/* ------------------------------------------------------------------ */
/*  Состояние окна                                                     */
/* ------------------------------------------------------------------ */

function loadWindowState() {
  const saved = readJson(windowStatePath(), {});
  const { screen } = require('electron');
  const primary = screen.getPrimaryDisplay().workArea;
  let width = Number.isFinite(saved.width) ? saved.width : 1440;
  let height = Number.isFinite(saved.height) ? saved.height : 900;
  width = clamp(width, 980, Math.max(980, primary.width));
  height = clamp(height, 640, Math.max(640, primary.height));

  let x;
  let y;
  if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
    const bounds = { x: saved.x, y: saved.y, width, height };
    const visible = screen.getAllDisplays().some((display) => {
      const area = display.workArea;
      const overlapX = Math.max(0, Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x));
      const overlapY = Math.max(0, Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y));
      return overlapX >= 140 && overlapY >= 90;
    });
    if (visible) {
      x = saved.x;
      y = saved.y;
    }
  }

  return {
    width, height, x, y,
    maximized: !!saved.maximized,
    fullscreen: !!saved.fullscreen,
  };
}

function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const bounds = mainWindow.getNormalBounds();
  writeJson(windowStatePath(), {
    x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
    maximized: mainWindow.isMaximized(),
    fullscreen: mainWindow.isFullScreen(),
  });
}

/* ------------------------------------------------------------------ */
/*  Сессия: пользовательский агент, разрешения, загрузки               */
/* ------------------------------------------------------------------ */

const SESSION_AUTO_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write']);
const SESSION_PERMISSION_LABELS = {
  media: 'доступ к камере и микрофону',
  audioCapture: 'доступ к микрофону',
  videoCapture: 'доступ к камере',
  geolocation: 'доступ к вашему местоположению',
  notifications: 'показ уведомлений',
  midi: 'доступ к MIDI-устройствам',
  midiSysex: 'доступ к MIDI-устройствам',
  'clipboard-read': 'чтение буфера обмена',
  'display-capture': 'захват экрана',
  'window-management': 'управление окнами на экране',
  idleDetection: 'отслеживание активности',
  pointerLock: 'захват указателя мыши',
  keyboardLock: 'захват клавиатуры',
};

/* ------------------------------------------------------------------ */
/*  Разрешения сайтов: запоминаем выбор пользователя                    */
/* ------------------------------------------------------------------ */

let permissionGrants = null;

function loadPermissionGrants() {
  if (permissionGrants) return permissionGrants;
  const raw = readJson(permissionsPath(), {});
  const source = raw && typeof raw.grants === 'object' && raw.grants ? raw.grants : {};
  const grants = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof key === 'string' && (value === 'allow' || value === 'deny')) grants[key] = value;
  }
  permissionGrants = grants;
  return permissionGrants;
}

function savePermissionGrants() {
  writeJson(permissionsPath(), { version: 1, grants: loadPermissionGrants() });
}

function originFromUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ''));
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : '';
  } catch {
    return '';
  }
}

function hostnameFromUrl(rawUrl) {
  try { return new URL(String(rawUrl || '')).hostname || 'сайт'; } catch { return 'сайт'; }
}

function getPermissionDecision(permission, origin) {
  if (!permission || !origin) return '';
  const value = loadPermissionGrants()[`${permission}|${origin}`];
  return value === 'allow' || value === 'deny' ? value : '';
}

function setPermissionDecision(permission, origin, decision) {
  if (!permission || !origin) return;
  if (decision !== 'allow' && decision !== 'deny') return;
  loadPermissionGrants()[`${permission}|${origin}`] = decision;
  savePermissionGrants();
}

function permissionGrantsList() {
  return Object.entries(loadPermissionGrants())
    .map(([key, decision]) => {
      const cut = key.indexOf('|');
      const permission = cut >= 0 ? key.slice(0, cut) : key;
      const origin = cut >= 0 ? key.slice(cut + 1) : '';
      return { key, permission, origin, decision };
    })
    .sort((a, b) => a.origin.localeCompare(b.origin) || a.permission.localeCompare(b.permission));
}

function broadcastPermissions() {
  sendToRenderer('permissions:changed', { grants: permissionGrantsList() });
}

function forgetPermission(key) {
  const grants = loadPermissionGrants();
  if (typeof key === 'string' && Object.prototype.hasOwnProperty.call(grants, key)) {
    delete grants[key];
    savePermissionGrants();
    broadcastPermissions();
    return true;
  }
  return false;
}

function resetPermissions() {
  permissionGrants = {};
  savePermissionGrants();
  broadcastPermissions();
}

let googleAuthIdentity = null;

// Google не пускает вход из Electron: проверяет User-Agent, client hints и
// window.chrome. На хостах входа accounts.google.com/accounts.youtube.com Lume
// представляет согласованную идентичность обычного Google Chrome — UA вида
// Chrome/<major>.0.0.0 в заголовке и такие же значения в navigator.userAgent,
// navigator.userAgentData и window.chrome (см. webview-preload.js). Обычные сайты
// продолжают получать чистый Chrome UA без Electron и Lume.
function getGoogleAuthIdentity() {
  if (!googleAuthIdentity) {
    const platform = process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : process.platform === 'linux' ? 'X11; Linux x86_64' : 'Windows NT 10.0; Win64; x64';
    const fullVersion = String(process.versions.chrome || '').trim() || '156.0.0.0';
    const major = fullVersion.split('.')[0] || '156';
    googleAuthIdentity = {
      userAgent: `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`,
      major,
      fullVersion,
    };
  }
  return googleAuthIdentity;
}

function isGoogleAuthHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  return host === 'accounts.google.com' || host === 'accounts.youtube.com';
}

function shouldUseGoogleAuthIdentity(details) {
  try {
    const target = new URL(details.url);
    if (target.protocol !== 'https:' || !isGoogleAuthHost(target.hostname)) return false;
    if (details.resourceType === 'mainFrame') return true;
    const wc = details.webContents || (details.webContentsId ? webContents.fromId(details.webContentsId) : null);
    if (!wc) return false;
    const topUrl = new URL(wc.getURL());
    return isGoogleAuthHost(topUrl.hostname);
  } catch {
    return false;
  }
}

// Встроенный помощник Яндекс Музыки (не дополнение): блокирует рекламные сети
// в главном процессе, а скрипты страниц живут в webview-preload.js.
// Включён/выключен тумблером в «Студия → Своё», состояние в lume-state.json (settings.music.helper).
let musicHelperConfig = { enabled: true };

function applyMusicHelperConfig(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  musicHelperConfig = { enabled: !!src.enabled };
}

function isMusicHelperEnabled() {
  return !!musicHelperConfig.enabled;
}

// Запросы рекламных сетей блокируем, только пока помощник включён.
function shouldBlockMusicAd(url, resourceType) {
  if (!musicHelperConfig.enabled) return false;
  try { return musicHelper.isMusicAdRequest(url, resourceType); } catch { return false; }
}

// Настройки из lume-state.json: помощник музыки и очистка истории при выходе.
function readStoreSettingsSafe() {
  const saved = readJson(statePath(), {});
  return saved && typeof saved === 'object' && saved.settings && typeof saved.settings === 'object' ? saved.settings : {};
}

// Сохранённое положение тумблеров обхода (settings.bypass в lume-state.json):
// при запуске Lume включённые обходы стартуют автоматически.
const bypassDesired = { byedpi: false, tor: false, vpn: false };
let vpnProfiles = []; // settings.vpn.profiles — список сохранённых профилей (без автозапуска конкретного)
let vpnActiveProfileId = ''; // settings.vpn.activeProfileId — профиль, который нужно поднять при bypassDesired.vpn

function restoreRuntimeSettingsFromStore() {
  try {
    const settings = readStoreSettingsSafe();
    const music = settings.music && typeof settings.music === 'object' ? settings.music : {};
    applyMusicHelperConfig({ enabled: music.helper !== false });
    clearHistoryOnExit = !!(settings.privacy && settings.privacy.clearHistoryOnExit === true);
    const bypass = settings.bypass && typeof settings.bypass === 'object' ? settings.bypass : {};
    bypassDesired.byedpi = bypass.byedpi === true;
    bypassDesired.tor = bypass.tor === true;
    bypassDesired.vpn = bypass.vpn === true;
    const vpn = settings.vpn && typeof settings.vpn === 'object' ? settings.vpn : {};
    vpnProfiles = Array.isArray(vpn.profiles) ? vpn.profiles : [];
    vpnActiveProfileId = typeof vpn.activeProfileId === 'string' ? vpn.activeProfileId : '';
  } catch { /* остаёмся на значениях по умолчанию */ }
}

// «Очищать историю при выходе»: по умолчанию выключено. При включённой настройке
// перед завершением обнуляем историю в lume-state.json — независимо от того,
// успел ли рендерер сохранить своё состояние.
let clearHistoryOnExit = false;

function clearHistoryOnExitNow() {
  if (!clearHistoryOnExit) return;
  try {
    const file = statePath();
    const saved = readJson(file, null);
    if (!saved || typeof saved !== 'object' || !Array.isArray(saved.history)) return;
    if (!saved.history.length) return;
    saved.history = [];
    writeJson(file, saved);
  } catch { /* файл занят или уже удалён */ }
}

function configureSession(ses, getWindow, { persistent = true } = {}) {
  const platform = process.platform === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : process.platform === 'linux' ? 'X11; Linux x86_64' : 'Windows NT 10.0; Win64; x64';
  ses.setUserAgent(`Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`);
  const googleAuth = getGoogleAuthIdentity();
  ses.webRequest.onBeforeSendHeaders(
    { urls: ['https://accounts.google.com/*', 'https://accounts.youtube.com/*'] },
    (details, callback) => {
      if (!shouldUseGoogleAuthIdentity(details)) {
        callback({ requestHeaders: details.requestHeaders });
        return;
      }
      const requestHeaders = {};
      for (const [name, value] of Object.entries(details.requestHeaders || {})) {
        if (name.toLowerCase() === 'user-agent') continue;
        requestHeaders[name] = value;
      }
      requestHeaders['User-Agent'] = googleAuth.userAgent;
      callback({ requestHeaders });
    },
  );

  // Проверка прав: если пользователь уже разрешил или запретил это право для сайта — отвечаем из памяти.
  // В приватном окне ничего не запоминаем и не подставляем.
  ses.setPermissionCheckHandler((webContents, permission, requestingOrigin) => {
    if (SESSION_AUTO_ALLOW.has(permission)) return true;
    const rawOrigin = typeof requestingOrigin === 'string' && requestingOrigin
      ? requestingOrigin
      : (webContents ? webContents.getURL() : '');
    // По умолчанию право не выдано: пока пользователь не разрешил его в диалоге,
    // проверка отвечает «нельзя». Сам запрос по-прежнему проходит через
    // setPermissionRequestHandler и показывает диалог (проверено в Electron 45).
    const stored = getPermissionDecision(permission, originFromUrl(rawOrigin));
    return stored === 'allow';
  });

  ses.setPermissionRequestHandler(async (webContents, permission, callback, details) => {
    if (SESSION_AUTO_ALLOW.has(permission)) return callback(true);
    const requestUrl = details.requestingUrl || webContents.getURL();
    const originKey = originFromUrl(requestUrl);
    const origin = hostnameFromUrl(requestUrl);
    if (persistent) {
      const stored = getPermissionDecision(permission, originKey);
      if (stored) return callback(stored === 'allow');
    }
    const parent = getWindow() || windowForContents(webContents) || mainWindow || undefined;
    let allowed = false;
    try {
      const options = {
        type: 'question',
        buttons: ['Разрешить', 'Запретить'],
        defaultId: 1,
        cancelId: 1,
        noLink: true,
        title: APP_NAME,
        message: `Разрешить ${SESSION_PERMISSION_LABELS[permission] || 'дополнительные возможности'}?`,
        detail: `Сайт ${origin} запрашивает разрешение. Вы можете отказать — страница продолжит работать без него.${persistent ? '\nВыбор запомнится для этого сайта — изменить его можно в «Студия → Своё → Разрешённые сайты».' : ''}`,
      };
      const { response } = parent
        ? await dialog.showMessageBox(parent, options)
        : await dialog.showMessageBox(options);
      allowed = response === 0;
    } catch {
      allowed = false;
    }
    if (persistent) {
      setPermissionDecision(permission, originKey, allowed ? 'allow' : 'deny');
      broadcastPermissions();
    }
    callback(allowed);
  });

  ses.on('will-download', (event, item, webContents) => {
    // Сайты часто отдают картинки без расширения в адресе (/photo?id=123) — берём его из MIME-типа,
    // иначе файл сохранится без расширения и не откроется по двойному щелчку.
    let mime = '';
    try { mime = typeof item.getMimeType === 'function' ? item.getMimeType() : ''; } catch { /* ignore */ }
    const originalName = withExtensionForMime(item.getFilename(), mime);
    const candidate = uniqueDownloadPath(originalName);
    item.setSavePath(candidate);

    const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const target = windowForContents(webContents) || getWindow() || null;
    activeDownloads.set(id, item);
    downloadOwners.set(id, target);
    item.__lumeSavePath = candidate;
    item.__lumeEmitProgress = () => {
      sendToRenderer('download:progress', {
        id, state: 'progressing', receivedBytes: item.getReceivedBytes(), totalBytes: item.getTotalBytes(),
        paused: item.isPaused(), canResume: item.canResume(), savePath: candidate,
      }, target);
    };
    const totalBytes = item.getTotalBytes();
    sendToRenderer('download:started', {
      id, filename: originalName, savePath: candidate, totalBytes, url: item.getURL(),
      paused: item.isPaused(), canResume: item.canResume(),
    }, target);
    item.on('updated', (_event, state) => {
      sendToRenderer('download:progress', {
        id, state, receivedBytes: item.getReceivedBytes(), totalBytes: item.getTotalBytes(),
        paused: item.isPaused(), canResume: item.canResume(), savePath: candidate,
      }, target);
    });
    item.once('done', (_event, state) => {
      activeDownloads.delete(id);
      downloadOwners.delete(id);
      sendToRenderer('download:done', {
        id, state, savePath: candidate, receivedBytes: item.getReceivedBytes(), totalBytes: item.getTotalBytes(),
      }, target);
    });
  });
}

function setupSession() {
  configureSession(
    session.fromPartition(PARTITION),
    () => (mainWindow && !mainWindow.isDestroyed() ? mainWindow : null),
    { persistent: true },
  );
  // Приватное окно работает в отдельной сессии в памяти: куки, кеш и хранилища
  // не пишутся на диск и стираются при закрытии окна.
  configureSession(
    session.fromPartition(PRIVATE_PARTITION),
    () => (privateWindow && !privateWindow.isDestroyed() ? privateWindow : null),
    { persistent: false },
  );
  // Встроенный блокировщик рекламы и помощник Яндекс Музыки: один слушатель на сессию, пока выключены — почти ничего не делает.
  for (const ses of [session.fromPartition(PARTITION), session.fromPartition(PRIVATE_PARTITION)]) {
    ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (details, callback) => {
      if (shouldBlockMusicAd(details.url, details.resourceType)) return callback({ cancel: true });
      if (adblockConfig.enabled) {
        try {
          const initiatorHost = adblockInitiatorHost(details);
          if (adblock.shouldBlock(details.url, adblockConfig.allowlist, {
            resourceType: details.resourceType,
            initiatorHost,
          })) return callback({ cancel: true });
        } catch { /* ignore */ }
      }
      callback({});
    });
  }
}

// Настройки блокировщика приходят из интерфейса (Студия → Своё → Блокировка рекламы) и живут в lume-state.json.
let adblockConfig = { enabled: false, allowlist: [] };
const adblockCosmeticKeys = new Map(); // webContents.id -> ключ вставленного CSS
const adblockCosmeticSeq = new Map(); // webContents.id -> номер последнего применения

// Хост страницы, с которой ушёл запрос: нужен для правил 1p/3p и domain= из списков.
function adblockInitiatorHost(details) {
  try {
    const fromReferrer = adblock.hostFromUrl(details.referrer || '');
    if (fromReferrer) return fromReferrer;
  } catch { /* ignore */ }
  try {
    if (details.webContentsId != null) {
      const wc = webContents.fromId(details.webContentsId);
      if (wc && !wc.isDestroyed()) return adblock.hostFromUrl(wc.getURL());
    }
  } catch { /* ignore */ }
  return '';
}

// Скрытие рекламных блоков (hide.css) для конкретной страницы: только если блокировщик
// включён и сайт не в исключениях. insertCSS не зависит от CSP страницы.
async function applyAdblockCosmetic(contents) {
  if (!contents || contents.isDestroyed()) return;
  const id = contents.id;
  const seq = (adblockCosmeticSeq.get(id) || 0) + 1;
  adblockCosmeticSeq.set(id, seq);
  const prevKey = adblockCosmeticKeys.get(id);
  if (prevKey) adblockCosmeticKeys.delete(id);
  let url = '';
  try { url = contents.getURL(); } catch { /* ignore */ }
  const host = adblock.hostFromUrl(url);
  const want = adblockConfig.enabled
    && !!host
    && !adblock.isAllowlisted(host, adblockConfig.allowlist)
    && !!adblock.getCosmeticCss();
  if (prevKey) {
    try { await contents.removeInsertedCSS(prevKey); } catch { /* ключ от старой страницы */ }
  }
  if (!want || contents.isDestroyed() || adblockCosmeticSeq.get(id) !== seq) return;
  try {
    const key = await contents.insertCSS(adblock.getCosmeticCss(), { cssOrigin: 'user' });
    if (contents.isDestroyed() || adblockCosmeticSeq.get(id) !== seq) {
      try { await contents.removeInsertedCSS(key); } catch { /* ignore */ }
      return;
    }
    adblockCosmeticKeys.set(id, key);
  } catch { /* ignore */ }
}

function applyAdblockConfig(payload) {
  const src = payload && typeof payload === 'object' ? payload : {};
  adblockConfig = {
    enabled: !!src.enabled,
    allowlist: adblock.normalizeAllowlist(src.allowlist),
  };
  // Скрытие баннеров применяем сразу ко всем открытым страницам; сетевые правила
  // начинают действовать со следующей загрузки (как и написано в подсказке).
  try {
    for (const contents of webContents.getAllWebContents()) {
      if (contents.getType() === 'webview') applyAdblockCosmetic(contents);
    }
  } catch { /* ignore */ }
}

/* ------------------------------------------------------------------ */
/*  Дополнения (расширения Chrome)                                      */
/* ------------------------------------------------------------------ */

// Предустановленные дополнения Lume. Исходники лежат в src/extensions/<id>,
// при запуске копируются в userData/builtin-extensions/<id> и загружаются как
// обычные распакованные расширения Chromium (без доступа к Node.js).
const BUILTIN_EXTENSIONS = Object.freeze([
  { id: 'lume-radio', name: 'Lume Радио' },
]);
// Раньше помощник Яндекс Музыки был «недоставаемым» дополнением (ZIP внутри app.asar
// распаковывался в userData\runtime\ext-78047ab6 с фиксированным ключом manifest).
// Теперь помощник встроен в Lume как обычная функция; эти константы нужны, чтобы
// при запуске убрать старые записи из extensions.json и удалить прежнюю копию из профиля.
const LEGACY_MUSIC_HELPER_KEY = 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAykSX9TmeZGbPIY6t2J/IDHKZg0wy3eIapaEVZnSVwQfEiP1FeDdzMgrFvUS5Q1gq4gKyeD4eoeTqn9JpREwvVlh765kEHyTIG6AN9g2ckiZvTmDXrcWG7Io5DZfL/t17tQVssdwGimoPxYU3MLnBWDYxmDo3wO3CwH2OWCJvh3A4e4xhaSI+FcZwKFX3doIyoZncFA4OlBix9C+Z9ZYB9c1BjYdMq1/oMri6d1rIQ092oNg9esEFmtPxOQMwZxqRdV/3BbmyIcPXizPJySKo1KebDZd+YEnAw9NLpAuq/QAU7+H5I0GymL0loRy7e5T9z694fj1YcwxOhvlcDhChsQIDAQAB';
const EXTENSION_PAGE_WINDOWS = new Map(); // id дополнения -> Set<BrowserWindow>
const radioPopupWindows = new Set(); // окна встроенного мини-плеера Lume Радио
const extensionErrors = new Map(); // ключ пути -> последняя ошибка загрузки
let extensionRegistry = null;
let extensionStoreBusy = false;

const extensionsRegistryPath = () => path.join(app.getPath('userData'), 'extensions.json');
const extensionsSession = () => session.fromPartition(PARTITION);
const extPathKey = (value) => (process.platform === 'win32' ? String(value).toLowerCase() : String(value));

function builtinExtensionSourceDir(id) {
  return path.join(SRC_ROOT, 'extensions', id);
}

function builtinExtensionTargetDir(id) {
  return path.join(app.getPath('userData'), 'builtin-extensions', id);
}

// Прежняя скрытая папка «недоставаемого» помощника: userData\runtime\ext-78047ab6.
// Папка runtime принадлежит только Lume, поэтому её можно удалить целиком.
function legacySealedRuntimeDir() {
  return path.join(app.getPath('userData'), 'runtime');
}

function isLegacySealedPath(rawPath) {
  const abs = normalizeExtensionPath(rawPath);
  if (!abs) return false;
  const key = extPathKey(abs);
  const runtime = extPathKey(legacySealedRuntimeDir());
  return key === runtime || key.startsWith(runtime + path.sep);
}

// Старая запись из extensions.json или папка из userData\runtime: помощник больше не дополнение.
function isLegacyMusicHelperExtension(rawPath) {
  if (isLegacySealedPath(rawPath)) return true;
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(rawPath, 'manifest.json'), 'utf8').replace(/^\uFEFF/, ''));
    return !!(manifest && typeof manifest.key === 'string' && manifest.key.trim() === LEGACY_MUSIC_HELPER_KEY);
  } catch {
    return false;
  }
}

// Один раз при запуске: убираем прежнюю распакованную копию помощника из профиля.
function cleanupLegacySealedHelper() {
  try {
    const dir = legacySealedRuntimeDir();
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
  } catch { /* папка занята или уже удалена */ }
}

function builtinExtensionIdForPath(rawPath) {
  const abs = normalizeExtensionPath(rawPath);
  if (!abs) return '';
  const key = extPathKey(abs);
  for (const item of BUILTIN_EXTENSIONS) {
    if (extPathKey(builtinExtensionTargetDir(item.id)) === key) return item.id;
  }
  return '';
}

function isBuiltinExtensionPath(rawPath) {
  return !!builtinExtensionIdForPath(rawPath);
}

function collectFilesRecursive(root, current = root, prefix = '', out = []) {
  for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
    if (entry.name === '.lume-builtin') continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(current, entry.name);
    if (entry.isDirectory()) collectFilesRecursive(root, full, rel, out);
    else if (entry.isFile()) out.push(rel);
  }
  return out;
}

// Сверяет исходники встроенного дополнения с копией в userData по SHA-256.
// Работает и из app.asar: читаем через fs.readFileSync, а не системным копированием.
function syncExtensionFiles(source, target) {
  let files;
  try { files = collectFilesRecursive(source).sort(); } catch { return ''; }
  if (!files.includes('manifest.json')) return '';
  const hash = crypto.createHash('sha256');
  const contents = new Map();
  for (const rel of files) {
    const data = fs.readFileSync(path.join(source, ...rel.split('/')));
    contents.set(rel, data);
    hash.update(rel); hash.update('\0'); hash.update(data); hash.update('\0');
  }
  const digest = hash.digest('hex');
  const marker = path.join(target, '.lume-builtin');
  let previous = '';
  try { previous = fs.readFileSync(marker, 'utf8').trim(); } catch { /* первая установка или повреждённая копия */ }
  if (previous !== digest) {
    fs.rmSync(target, { recursive: true, force: true });
    for (const [rel, data] of contents) {
      const file = path.join(target, ...rel.split('/'));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, data);
    }
    fs.writeFileSync(marker, digest, 'utf8');
  }
  return target;
}

function syncBuiltinExtension(item) {
  return syncExtensionFiles(builtinExtensionSourceDir(item.id), builtinExtensionTargetDir(item.id));
}

function syncBuiltinExtensions() {
  for (const item of BUILTIN_EXTENSIONS) {
    try { syncBuiltinExtension(item); }
    catch (error) { console.warn(`[Lume] Не удалось подготовить встроенное дополнение ${item.id}:`, error.message || error); }
  }
}

function normalizeExtensionPath(value) {
  if (typeof value !== 'string') return '';
  let raw = value.trim().replace(/^"(.*)"$/, '$1').trim();
  if (!raw || raw.includes('\0')) return '';
  try { return path.resolve(raw); } catch { return ''; }
}

function loadExtensionRegistry() {
  if (extensionRegistry) return extensionRegistry;
  const raw = readJson(extensionsRegistryPath(), []);
  const list = Array.isArray(raw) ? raw : (raw && Array.isArray(raw.extensions) ? raw.extensions : []);
  const seen = new Set();
  let changed = false;
  extensionRegistry = [];
  for (const item of list) {
    if (!item || typeof item.path !== 'string') continue;
    const abs = normalizeExtensionPath(item.path);
    if (!abs) continue;
    // Старая запись про дополнение, которое теперь встроено в Lume (помощник Яндекс Музыки):
    // убираем её из списка. Пропавшие папки тоже убираем из списка.
    if (isLegacyMusicHelperExtension(abs)) { changed = true; continue; }
    if (!fs.existsSync(abs)) { changed = true; continue; }
    const key = extPathKey(abs);
    if (seen.has(key)) continue;
    seen.add(key);
    extensionRegistry.push({ path: abs, enabled: item.enabled !== false });
  }
  // Встроенные дополнения всегда присутствуют в списке; выключить их можно,
  // а отсутствующую запись (новый профиль или очищенный extensions.json) вернём сами.
  for (const item of BUILTIN_EXTENSIONS) {
    const dir = builtinExtensionTargetDir(item.id);
    if (!fs.existsSync(path.join(dir, 'manifest.json'))) continue;
    const key = extPathKey(dir);
    if (seen.has(key)) continue;
    seen.add(key);
    extensionRegistry.push({ path: dir, enabled: true });
    changed = true;
  }
  if (changed) {
    writeJson(extensionsRegistryPath(), {
      version: 1,
      extensions: extensionRegistry.map((record) => ({ path: record.path, enabled: !!record.enabled })),
    });
  }
  return extensionRegistry;
}

function saveExtensionRegistry() {
  writeJson(extensionsRegistryPath(), {
    version: 1,
    extensions: loadExtensionRegistry().map((record) => ({ path: record.path, enabled: !!record.enabled })),
  });
}

function findExtensionRecord(rawPath) {
  const abs = normalizeExtensionPath(rawPath);
  if (!abs) return null;
  const key = extPathKey(abs);
  return loadExtensionRegistry().find((record) => extPathKey(record.path) === key) || null;
}

function loadedExtensionByPath(rawPath) {
  const abs = normalizeExtensionPath(rawPath);
  if (!abs) return null;
  const key = extPathKey(abs);
  try {
    return extensionsSession().getAllExtensions().find((ext) => ext && ext.path && extPathKey(path.resolve(ext.path)) === key) || null;
  } catch {
    return null;
  }
}

function resolveExtensionMessage(value, dir, manifest) {
  if (typeof value !== 'string') return '';
  const match = /^__MSG_(.+)__$/i.exec(value.trim());
  if (!match) return value;
  try {
    const localesDir = path.join(dir, '_locales');
    let locale = typeof manifest.default_locale === 'string' ? manifest.default_locale : '';
    if (!locale || !fs.existsSync(path.join(localesDir, locale, 'messages.json'))) {
      const dirs = fs.existsSync(localesDir) ? fs.readdirSync(localesDir) : [];
      locale = dirs.find((name) => fs.existsSync(path.join(localesDir, name, 'messages.json'))) || '';
    }
    if (!locale) return value;
    const messages = JSON.parse(fs.readFileSync(path.join(localesDir, locale, 'messages.json'), 'utf8'));
    const key = Object.keys(messages).find((name) => name.toLowerCase() === match[1].toLowerCase());
    const message = key && messages[key] && typeof messages[key].message === 'string' ? messages[key].message : '';
    return message || value;
  } catch {
    return value;
  }
}

function readExtensionMeta(dir) {
  let stat;
  try {
    stat = fs.statSync(dir);
  } catch {
    throw new Error('Папка с дополнением не найдена.');
  }
  if (!stat.isDirectory()) throw new Error('Путь не является папкой.');
  let raw;
  try {
    raw = fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8');
  } catch {
    throw new Error('В папке нет manifest.json — это не распакованное дополнение Chrome.');
  }
  let manifest;
  try {
    manifest = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('manifest.json повреждён: не удалось прочитать JSON.');
  }
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error('manifest.json должен содержать объект.');
  }
  const manifestVersion = Number(manifest.manifest_version);
  if (manifestVersion !== 2 && manifestVersion !== 3) {
    throw new Error('Нужен manifest_version 2 или 3.');
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) {
    throw new Error('В manifest.json не указано имя дополнения.');
  }
  if (typeof manifest.version !== 'string' && typeof manifest.version !== 'number') {
    throw new Error('В manifest.json не указана версия дополнения.');
  }
  const name = resolveExtensionMessage(manifest.name, dir, manifest).replace(/\s+/g, ' ').trim() || path.basename(dir);
  const version = String(manifest.version);
  const description = resolveExtensionMessage(typeof manifest.description === 'string' ? manifest.description : '', dir, manifest)
    .replace(/\s+/g, ' ').trim();

  let icon = '';
  const icons = manifest.icons && typeof manifest.icons === 'object' && !Array.isArray(manifest.icons) ? manifest.icons : {};
  const sizes = Object.keys(icons).map((key) => Number(key)).filter((size) => Number.isFinite(size) && size > 0).sort((a, b) => b - a);
  const mimeByExt = {
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif',
  };
  const base = dir.endsWith(path.sep) ? dir : dir + path.sep;
  for (const size of sizes) {
    const rel = icons[String(size)];
    if (typeof rel !== 'string' || !rel || rel.includes('\0')) continue;
    const iconPath = path.resolve(dir, rel.replace(/^\/+/, ''));
    if (!iconPath.startsWith(base)) continue;
    const mime = mimeByExt[path.extname(iconPath).toLowerCase()];
    if (!mime) continue;
    try {
      const buffer = fs.readFileSync(iconPath);
      if (!buffer.length || buffer.length > 160 * 1024) continue;
      icon = `data:${mime};base64,${buffer.toString('base64')}`;
      break;
    } catch { /* пробуем следующий размер */ }
  }

  const action = manifest.action && typeof manifest.action === 'object'
    ? manifest.action
    : (manifest.browser_action && typeof manifest.browser_action === 'object' ? manifest.browser_action : {});
  const popup = typeof action.default_popup === 'string' && action.default_popup.trim() ? action.default_popup.trim() : '';
  const options = manifest.options_ui && typeof manifest.options_ui === 'object' && typeof manifest.options_ui.page === 'string' && manifest.options_ui.page.trim()
    ? manifest.options_ui.page.trim()
    : (typeof manifest.options_page === 'string' && manifest.options_page.trim() ? manifest.options_page.trim() : '');
  return { name, version, description, manifestVersion, icon, popup, options };
}

function extensionPageUrl(extensionId, page) {
  try {
    const url = new URL(String(page).replace(/^\/+/, ''), `chrome-extension://${extensionId}/`);
    if (url.protocol !== 'chrome-extension:' || url.host !== extensionId) return '';
    return url.href;
  } catch {
    return '';
  }
}

function extensionLoadError(error) {
  const message = String((error && error.message) || error || '').trim();
  if (!message) return 'Не удалось загрузить дополнение.';
  return /manifest/i.test(message) ? message : `Не удалось загрузить: ${message}`;
}

function extensionState() {
  let loaded = [];
  try { loaded = extensionsSession().getAllExtensions(); } catch { loaded = []; }
  const loadedByPath = new Map();
  for (const ext of loaded) {
    if (ext && ext.path) loadedByPath.set(extPathKey(path.resolve(ext.path)), ext);
  }
  return loadExtensionRegistry()
    .map((record) => {
    let meta = null;
    let metaError = '';
    try { meta = readExtensionMeta(record.path); } catch (error) { metaError = error.message || 'Не удалось прочитать manifest.json.'; }
    const ext = loadedByPath.get(extPathKey(record.path)) || null;
    const isLoaded = !!ext;
    let error = '';
    if (metaError) error = metaError;
    else if (record.enabled && !isLoaded) error = extensionErrors.get(extPathKey(record.path)) || 'Дополнение не загружено.';
    const builtinId = builtinExtensionIdForPath(record.path);
    return {
      path: record.path,
      enabled: !!record.enabled,
      loaded: isLoaded,
      builtin: !!builtinId,
      builtinId,
      id: ext ? ext.id : '',
      name: meta ? meta.name : path.basename(record.path),
      version: meta ? meta.version : '',
      description: meta ? meta.description : '',
      manifestVersion: meta ? meta.manifestVersion : 0,
      icon: meta ? meta.icon : '',
      hasPopup: !!(meta && meta.popup && isLoaded),
      hasOptions: !!(meta && meta.options && isLoaded),
      error,
    };
  });
}

function broadcastExtensions() {
  sendToRenderer('extensions:changed', { extensions: extensionState() });
}

function closeExtensionWindows(extensionId) {
  if (!extensionId) return;
  const bucket = EXTENSION_PAGE_WINDOWS.get(extensionId);
  if (!bucket) return;
  EXTENSION_PAGE_WINDOWS.delete(extensionId);
  for (const win of bucket) {
    try { if (!win.isDestroyed()) win.close(); } catch { /* ignore */ }
  }
}

async function loadEnabledExtensions() {
  const ses = extensionsSession();
  for (const record of loadExtensionRegistry()) {
    if (!record.enabled) continue;
    const key = extPathKey(record.path);
    extensionErrors.delete(key);
    if (loadedExtensionByPath(record.path)) continue;
    try {
      readExtensionMeta(record.path);
      await ses.loadExtension(record.path);
    } catch (error) {
      extensionErrors.set(key, extensionLoadError(error));
      console.warn(`[Lume] Дополнение не загружено (${record.path}):`, error.message || error);
    }
  }
}

async function addExtension(rawPath) {
  const dir = normalizeExtensionPath(rawPath);
  if (!dir) return { ok: false, error: 'Не выбрана папка с дополнением.', extensions: extensionState() };
  // Это старый помощник Яндекс Музыки (прежняя версия была дополнением) — он уже встроен в Lume.
  if (isLegacyMusicHelperExtension(dir)) return { ok: false, error: 'Помощник Яндекс Музыки уже встроен в Lume.', extensions: extensionState() };
  if (findExtensionRecord(dir)) return { ok: false, error: 'Это дополнение уже добавлено.', extensions: extensionState() };
  let meta;
  try { meta = readExtensionMeta(dir); } catch (error) { return { ok: false, error: error.message, extensions: extensionState() }; }
  try {
    await extensionsSession().loadExtension(dir);
    loadExtensionRegistry().push({ path: dir, enabled: true });
    extensionErrors.delete(extPathKey(dir));
    saveExtensionRegistry();
    broadcastExtensions();
    return { ok: true, extension: { path: dir, name: meta.name }, extensions: extensionState() };
  } catch (error) {
    return { ok: false, error: extensionLoadError(error), extensions: extensionState() };
  }
}

async function pickExtensionFolder() {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      title: 'Выберите папку с распакованным дополнением',
      buttonLabel: 'Добавить дополнение',
      properties: ['openDirectory'],
    });
    if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
    return await addExtension(filePaths[0]);
  } catch (error) {
    return { ok: false, error: error.message || 'Не удалось открыть выбор папки.' };
  }
}

async function setExtensionEnabled(rawPath, enabled) {
  const record = findExtensionRecord(rawPath);
  if (!record) return { ok: false, error: 'Дополнение не найдено в списке.', extensions: extensionState() };
  const key = extPathKey(record.path);
  const ses = extensionsSession();
  const loaded = loadedExtensionByPath(record.path);

  if (enabled) {
    if (loaded) {
      record.enabled = true;
      extensionErrors.delete(key);
      saveExtensionRegistry();
      broadcastExtensions();
      return { ok: true, extensions: extensionState() };
    }
    try {
      readExtensionMeta(record.path);
      await ses.loadExtension(record.path);
      record.enabled = true;
      extensionErrors.delete(key);
      saveExtensionRegistry();
      broadcastExtensions();
      return { ok: true, extensions: extensionState() };
    } catch (error) {
      record.enabled = false;
      extensionErrors.set(key, extensionLoadError(error));
      saveExtensionRegistry();
      broadcastExtensions();
      return { ok: false, error: extensionLoadError(error), extensions: extensionState() };
    }
  }

  if (loaded) {
    try {
      closeExtensionWindows(loaded.id);
      ses.removeExtension(loaded.id);
    } catch (error) {
      return { ok: false, error: `Не удалось выключить дополнение: ${error.message || error}`, extensions: extensionState() };
    }
  }
  record.enabled = false;
  saveExtensionRegistry();
  broadcastExtensions();
  return { ok: true, extensions: extensionState() };
}

function removeExtensionRecord(rawPath) {
  const record = findExtensionRecord(rawPath);
  if (!record) return { ok: false, error: 'Дополнение не найдено в списке.', extensions: extensionState() };
  if (isBuiltinExtensionPath(record.path)) {
    return { ok: false, error: 'Это встроенное дополнение Lume — его можно выключить, но не удалить.', extensions: extensionState() };
  }
  const loaded = loadedExtensionByPath(record.path);
  if (loaded) {
    try {
      closeExtensionWindows(loaded.id);
      extensionsSession().removeExtension(loaded.id);
    } catch (error) {
      return { ok: false, error: `Не удалось выгрузить дополнение: ${error.message || error}`, extensions: extensionState() };
    }
  }
  extensionRegistry = loadExtensionRegistry().filter((item) => item !== record);
  extensionErrors.delete(extPathKey(record.path));
  saveExtensionRegistry();
  broadcastExtensions();
  return { ok: true, removed: path.basename(record.path), extensions: extensionState() };
}

async function reloadExtensionRecord(rawPath) {
  const record = findExtensionRecord(rawPath);
  if (!record) return { ok: false, error: 'Дополнение не найдено в списке.', extensions: extensionState() };
  if (!record.enabled) return { ok: false, error: 'Сначала включите дополнение, затем перезагрузите его.', extensions: extensionState() };
  const key = extPathKey(record.path);
  const builtinId = builtinExtensionIdForPath(record.path);
  if (builtinId) {
    const builtin = BUILTIN_EXTENSIONS.find((item) => item.id === builtinId);
    if (builtin) { try { syncBuiltinExtension(builtin); } catch { /* ignore */ } }
  }
  try { readExtensionMeta(record.path); } catch (error) { return { ok: false, error: error.message, extensions: extensionState() }; }
  const ses = extensionsSession();
  const loaded = loadedExtensionByPath(record.path);
  try {
    if (loaded) {
      closeExtensionWindows(loaded.id);
      ses.removeExtension(loaded.id);
    }
    await ses.loadExtension(record.path);
    extensionErrors.delete(key);
  } catch (error) {
    extensionErrors.set(key, extensionLoadError(error));
    broadcastExtensions();
    return { ok: false, error: extensionLoadError(error), extensions: extensionState() };
  }
  saveExtensionRegistry();
  broadcastExtensions();
  return { ok: true, extensions: extensionState() };
}

async function openExtensionWindow(rawPath, kind) {
  const record = findExtensionRecord(rawPath);
  if (!record) return { ok: false, error: 'Дополнение не найдено в списке.' };
  const loaded = loadedExtensionByPath(record.path);
  if (!loaded) return { ok: false, error: 'Дополнение выключено — сначала включите его.' };
  let meta;
  try { meta = readExtensionMeta(record.path); } catch (error) { return { ok: false, error: error.message }; }
  const page = kind === 'popup' ? meta.popup : meta.options;
  if (!page) return { ok: false, error: kind === 'popup' ? 'У дополнения нет всплывающей панели.' : 'У дополнения нет страницы настроек.' };
  const url = extensionPageUrl(loaded.id, page);
  if (!url) return { ok: false, error: 'В manifest.json указана некорректная страница дополнения.' };
  const isPopup = kind === 'popup';
  const isBuiltinRadio = isPopup && isBuiltinExtensionPath(record.path);
  // У встроенного плеера Lume Радио одно окно: повторный клик не запускает
  // вторую станцию одновременно, а показывает уже открытый плеер.
  if (isBuiltinRadio) {
    const existingBucket = EXTENSION_PAGE_WINDOWS.get(loaded.id);
    if (existingBucket) {
      for (const existing of existingBucket) {
        if (existing.isDestroyed()) continue;
        if (existing.isMinimized()) existing.restore();
        existing.show();
        existing.focus();
        return { ok: true, focused: true };
      }
    }
  }
  const win = new BrowserWindow({
    width: isPopup ? 420 : 920,
    height: isPopup ? 600 : 720,
    minWidth: 320,
    minHeight: 240,
    parent: mainWindow || undefined,
    show: false,
    title: meta.name,
    backgroundColor: '#0f1424',
    icon: path.join(ASSETS_DIR, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      session: extensionsSession(),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      ...(isBuiltinRadio ? { preload: RADIO_PRELOAD } : {}),
    },
  });
  if (typeof win.removeMenu === 'function') win.removeMenu();
  const bucket = EXTENSION_PAGE_WINDOWS.get(loaded.id) || new Set();
  bucket.add(win);
  EXTENSION_PAGE_WINDOWS.set(loaded.id, bucket);
  if (isBuiltinRadio) {
    radioPopupWindows.add(win);
    win.__lumeRadioMini = false;
    win.__lumeRadioBounds = null;
  }
  win.on('closed', () => {
    bucket.delete(win);
    radioPopupWindows.delete(win);
    if (!bucket.size && EXTENSION_PAGE_WINDOWS.get(loaded.id) === bucket) EXTENSION_PAGE_WINDOWS.delete(loaded.id);
  });
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:\/\//i.test(target)) shell.openExternal(target).catch(() => {});
    return { action: 'deny' };
  });
  win.once('ready-to-show', () => { if (!win.isDestroyed()) win.show(); });
  try {
    await win.loadURL(url);
  } catch (error) {
    if (!win.isDestroyed()) win.destroy();
    return { ok: false, error: `Не удалось открыть страницу дополнения: ${error.message || error}` };
  }
  return { ok: true };
}

/* Мини-плеер Lume Радио: то же окно уменьшается до компактной панели поверх
   остальных окон и возвращается обратно; воспроизведение при этом не прерывается. */
function radioWindowFor(event) {
  const win = BrowserWindow.fromWebContents(event.sender);
  return win && !win.isDestroyed() && radioPopupWindows.has(win) ? win : null;
}

function setRadioMini(win, mini) {
  if (!win || win.isDestroyed()) return false;
  const next = !!mini;
  if (next === !!win.__lumeRadioMini) {
    try { win.webContents.send('radio:mini', next); } catch { /* ignore */ }
    return next;
  }
  if (next) {
    win.__lumeRadioBounds = win.getBounds();
    win.__lumeRadioMini = true;
    try {
      win.setAlwaysOnTop(true, 'floating');
      win.setMinimumSize(320, 110);
      const bounds = win.getBounds();
      const area = screen.getDisplayMatching(bounds).workArea;
      const width = 390;
      const height = 132;
      const maxX = Math.max(area.x + 8, area.x + area.width - width - 8);
      const maxY = Math.max(area.y + 8, area.y + area.height - height - 8);
      // Сначала меняем размер (пока окно resizable), и только потом запрещаем растягивание:
      // на Windows setResizable(false) до setBounds может проигнорировать новый размер.
      win.setBounds({
        x: clamp(bounds.x + bounds.width - width, area.x + 8, maxX),
        y: clamp(bounds.y + bounds.height - height, area.y + 8, maxY),
        width,
        height,
      });
      win.setResizable(false);
    } catch { /* окно могло закрыться */ }
  } else {
    win.__lumeRadioMini = false;
    try {
      win.setAlwaysOnTop(false);
      win.setResizable(true);
      win.setMinimumSize(320, 240);
      const bounds = win.__lumeRadioBounds || { width: 420, height: 600 };
      win.setBounds(bounds);
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    } catch { /* ignore */ }
    win.__lumeRadioBounds = null;
  }
  try { win.webContents.send('radio:mini', win.__lumeRadioMini); } catch { /* ignore */ }
  return win.__lumeRadioMini;
}

function showExtensionFolder(rawPath) {
  const record = findExtensionRecord(rawPath);
  if (!record) return { ok: false, error: 'Дополнение не найдено в списке.' };
  if (!fs.existsSync(record.path)) return { ok: false, error: 'Папка дополнения не найдена — возможно, её переместили или удалили.' };
  shell.openPath(record.path).catch(() => {});
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/*  Chrome Web Store: скачивание CRX, распаковка и установка            */
/* ------------------------------------------------------------------ */

const STORE_UPDATE_URL = 'https://clients2.google.com/service/update2/crx';
const STORE_MAX_CRX_BYTES = 150 * 1024 * 1024;
const STORE_MAX_UNPACKED_BYTES = 600 * 1024 * 1024;

// Понимает ID (32 буквы a–p), ссылку вида chromewebstore.google.com/detail/<имя>/<id> и старый chrome.google.com/webstore/detail/...
function parseStoreExtensionId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (/^[a-p]{32}$/.test(raw)) return raw;
  const detail = /\/detail\/(?:[^/?#\s]+\/)?([a-p]{32})(?=$|[^a-p])/i.exec(raw);
  if (detail) return detail[1].toLowerCase();
  const query = /[?&]id=([a-p]{32})(?=$|[^a-p])/i.exec(raw);
  if (query) return query[1].toLowerCase();
  const loose = /(?:^|[^a-zA-Z0-9])([a-p]{32})(?:$|[^a-zA-Z0-9])/.exec(raw);
  return loose ? loose[1] : '';
}

// CRX (Cr24) — это заголовок с подписью, за которым лежит обычный ZIP.
function crxZipBuffer(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 16 || buf.toString('latin1', 0, 4) !== 'Cr24') {
    throw new Error('магазин вернул файл не в формате CRX — возможно, дополнение не найдено или недоступно в вашем регионе.');
  }
  const version = buf.readUInt32LE(4);
  let offset;
  if (version === 3) {
    offset = 12 + buf.readUInt32LE(8);
  } else if (version === 2) {
    offset = 16 + buf.readUInt32LE(8) + buf.readUInt32LE(12);
  } else {
    throw new Error(`неподдерживаемая версия формата CRX (${version}).`);
  }
  if (offset <= 0 || offset >= buf.length) throw new Error('файл CRX повреждён.');
  return buf.subarray(offset);
}

function readVarint(buf, pos) {
  let result = 0;
  let shift = 0;
  let p = pos;
  while (p < buf.length && shift < 35) {
    const byte = buf[p];
    p += 1;
    result += (byte & 0x7f) * (2 ** shift);
    if (!(byte & 0x80)) return { value: result, next: p };
    shift += 7;
  }
  return null;
}

// Достаёт crx_id из подписанного заголовка CRX3 и переводит в буквенный ID (a–p).
function crx3DeclaredId(buf) {
  try {
    if (buf.toString('latin1', 0, 4) !== 'Cr24' || buf.readUInt32LE(4) !== 3) return '';
    const headerSize = buf.readUInt32LE(8);
    const header = buf.subarray(12, 12 + headerSize);
    let pos = 0;
    let signed = null;
    while (pos < header.length && !signed) {
      const tag = readVarint(header, pos);
      if (!tag) break;
      const field = Math.floor(tag.value / 8);
      const wire = tag.value & 7;
      pos = tag.next;
      if (wire === 2) {
        const len = readVarint(header, pos);
        if (!len) break;
        pos = len.next;
        if (field === 3) { signed = header.subarray(pos, pos + len.value); break; }
        pos += len.value;
      } else if (wire === 0) {
        const value = readVarint(header, pos);
        if (!value) break;
        pos = value.next;
      } else if (wire === 1) pos += 8;
      else if (wire === 5) pos += 4;
      else break;
    }
    if (!signed) return '';
    let p = 0;
    let crxId = null;
    while (p < signed.length && !crxId) {
      const tag = readVarint(signed, p);
      if (!tag) break;
      const field = Math.floor(tag.value / 8);
      const wire = tag.value & 7;
      p = tag.next;
      if (wire === 2) {
        const len = readVarint(signed, p);
        if (!len) break;
        p = len.next;
        if (field === 1) { crxId = signed.subarray(p, p + len.value); break; }
        p += len.value;
      } else if (wire === 0) {
        const value = readVarint(signed, p);
        if (!value) break;
        p = value.next;
      } else if (wire === 1) p += 8;
      else if (wire === 5) p += 4;
      else break;
    }
    if (!crxId || crxId.length !== 16) return '';
    let id = '';
    for (const byte of crxId) {
      id += String.fromCharCode(97 + ((byte >> 4) & 0x0f));
      id += String.fromCharCode(97 + (byte & 0x0f));
    }
    return id;
  } catch {
    return '';
  }
}

// Минимальный распаковщик ZIP (stored/deflate) без внешних зависимостей.
function extractZip(zip, destDir, { maxTotalBytes = STORE_MAX_UNPACKED_BYTES } = {}) {
  let eocd = -1;
  const minPos = Math.max(0, zip.length - 65557);
  for (let i = zip.length - 22; i >= minPos; i -= 1) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('архив дополнения повреждён (не найден каталог ZIP).');
  const entries = zip.readUInt16LE(eocd + 10);
  let cd = zip.readUInt32LE(eocd + 16);
  const destRoot = path.resolve(destDir);
  fs.mkdirSync(destRoot, { recursive: true });
  let total = 0;
  for (let n = 0; n < entries; n += 1) {
    if (cd + 46 > zip.length || zip.readUInt32LE(cd) !== 0x02014b50) throw new Error('архив дополнения повреждён (каталог ZIP).');
    const method = zip.readUInt16LE(cd + 10);
    const compressedSize = zip.readUInt32LE(cd + 20);
    const nameLen = zip.readUInt16LE(cd + 28);
    const extraLen = zip.readUInt16LE(cd + 30);
    const commentLen = zip.readUInt16LE(cd + 32);
    const localOffset = zip.readUInt32LE(cd + 42);
    const name = zip.subarray(cd + 46, cd + 46 + nameLen).toString('utf8').replace(/\\/g, '/');
    cd += 46 + nameLen + extraLen + commentLen;
    if (!name || name.endsWith('/')) continue;
    const parts = name.split('/').filter(Boolean);
    if (!parts.length || parts.some((part) => part === '..' || part === '.' || /^[a-zA-Z]:$/.test(part))) continue;
    if (parts[0] === '__MACOSX' || parts[0] === '_metadata') continue;
    const target = path.resolve(destRoot, ...parts);
    if (!target.startsWith(destRoot + path.sep)) continue;
    if (localOffset + 30 > zip.length || zip.readUInt32LE(localOffset) !== 0x04034b50) throw new Error('архив дополнения повреждён (заголовок файла).');
    const dataStart = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > zip.length) throw new Error('архив дополнения повреждён (данные файла).');
    const raw = zip.subarray(dataStart, dataEnd);
    let data;
    if (method === 0) data = raw;
    else if (method === 8) data = zlib.inflateRawSync(raw);
    else throw new Error(`неподдерживаемый способ сжатия в архиве (${method}).`);
    total += data.length;
    if (total > maxTotalBytes) throw new Error('дополнение слишком большое для установки.');
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
  }
}

async function fetchStoreCrx(id) {
  const chromeVersion = process.versions.chrome || '156.0.0.0';
  const url = `${STORE_UPDATE_URL}?response=redirect&prodversion=${encodeURIComponent(chromeVersion)}&acceptformat=crx3&x=${encodeURIComponent(`id=${id}&uc`)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const res = await net.fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${chromeVersion} Safari/537.36`,
      },
    });
    if (!res.ok) throw new Error(`Chrome Web Store ответил кодом ${res.status}.`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length) throw new Error('магазин вернул пустой файл.');
    if (buf.length > STORE_MAX_CRX_BYTES) throw new Error('файл дополнения больше 150 МБ.');
    return buf;
  } catch (error) {
    if (error && error.name === 'AbortError') throw new Error('Chrome Web Store не ответил вовремя — проверьте подключение к интернету.');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function installStoreExtension(input) {
  const id = parseStoreExtensionId(input);
  if (!id) {
    return { ok: false, error: 'Укажите ссылку на страницу дополнения в Chrome Web Store или его ID (32 буквы от a до p).', extensions: extensionState() };
  }
  const targetDir = path.join(app.getPath('userData'), 'extensions', id);
  if (findExtensionRecord(targetDir)) return { ok: false, error: 'Это дополнение уже добавлено в Lume.', extensions: extensionState() };
  if (extensionStoreBusy) return { ok: false, error: 'Установка из Chrome Web Store уже идёт — подождите немного.', extensions: extensionState() };
  extensionStoreBusy = true;
  const stagingDir = path.join(app.getPath('userData'), 'extensions', `.store-${id}-${Date.now()}`);
  try {
    const crx = await fetchStoreCrx(id);
    // Проверяем подпись CRX3 и соответствие ID: подмена файла при перехвате TLS не пройдёт.
    const crxProof = crxLib.verifyCrx3(crx, id);
    if (!crxProof.ok) throw new Error(crxProof.error || 'подпись дополнения Chrome Web Store не подтверждена.');
    extractZip(crxLib.crxZipBuffer(crx), stagingDir);
    if (!fs.existsSync(path.join(stagingDir, 'manifest.json'))) throw new Error('в скачанном дополнении нет manifest.json.');
    fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    fs.renameSync(stagingDir, targetDir);
    const res = await addExtension(targetDir);
    if (!res.ok) {
      try { fs.rmSync(targetDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
    return res;
  } catch (error) {
    try { fs.rmSync(stagingDir, { recursive: true, force: true }); } catch { /* ignore */ }
    return { ok: false, error: `Не удалось установить из Chrome Web Store: ${error.message || error}`, extensions: extensionState() };
  } finally {
    extensionStoreBusy = false;
  }
}

/* ------------------------------------------------------------------ */
/*  Горячие клавиши                                                    */
/* ------------------------------------------------------------------ */

function handleInput(event, input, ownerWindow) {
  if (input.type !== 'keyDown') return;
  const win = ownerWindow || windowForContents(event.sender) || mainWindow;
  if (!win || win.isDestroyed()) return;
  if (input.key === 'F11' && !input.control && !input.alt && !input.shift) {
    event.preventDefault();
    win.setFullScreen(!win.isFullScreen());
    return;
  }
  if (input.key === 'Escape' && win.isFullScreen()) {
    event.preventDefault();
    win.setFullScreen(false);
    return;
  }
  const combo = comboFromInput(input);
  if (!combo) return;
  event.preventDefault();
  sendToRenderer('shortcut', combo, win);
}

/* ------------------------------------------------------------------ */
/*  Контекстное меню веб-страниц                                       */
/* ------------------------------------------------------------------ */

function openInNewTab(url, target) {
  if (!url) return;
  if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url)) sendToRenderer('webview:new-tab', { url }, target);
}

// Переключает картинку в картинке у активного видео на странице (контекстное меню).
const PIP_TOGGLE_SCRIPT = `(function () {
  var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
  function can(v) { return v && !v.disablePictureInPicture && (v.videoWidth > 0 || v.readyState >= 1); }
  if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(function () {}); return 'exit'; }
  var list = vids.filter(can).map(function (v) {
    var r = v.getBoundingClientRect();
    var area = Math.max(0, r.width) * Math.max(0, r.height);
    var score = area;
    if (!v.paused && !v.ended) score += 1e9;
    return { v: v, score: score, area: area };
  }).filter(function (x) { return x.area > 1600 || !x.v.paused; }).sort(function (a, b) { return b.score - a.score; });
  var target = list.length ? list[0].v : null;
  if (!target) return 'none';
  return target.requestPictureInPicture().then(function () { return 'enter'; }).catch(function () { return 'error'; });
})()`;

function togglePictureInPicture(contents) {
  if (!contents || contents.isDestroyed()) return;
  try { contents.executeJavaScript(PIP_TOGGLE_SCRIPT, true).catch(() => {}); } catch { /* ignore */ }
}

function showPageContextMenu(contents, params) {
  const targetWin = windowForContents(contents) || null;
  const template = [];

  if (params.mediaType === 'video') {
    template.push({
      label: 'Картинка в картинке',
      enabled: !!(params.mediaFlags && params.mediaFlags.canShowPictureInPicture),
      click: () => togglePictureInPicture(contents),
    });
    template.push({ type: 'separator' });
  }

  if (params.misspelledWord && Array.isArray(params.dictionarySuggestions) && params.dictionarySuggestions.length) {
    for (const suggestion of params.dictionarySuggestions.slice(0, 4)) {
      template.push({ label: suggestion, click: () => contents.replaceMisspelling(suggestion) });
    }
    template.push({ type: 'separator' });
  }

  if (params.linkURL) {
    template.push(
      { label: 'Открыть ссылку в новой вкладке', click: () => openInNewTab(params.linkURL, targetWin) },
      { label: 'Копировать адрес ссылки', click: () => clipboard.writeText(params.linkURL) },
      { type: 'separator' },
    );
  }

  const imageSrc = String(params.srcURL || '');
  const imageIsDownloadable = params.mediaType === 'image' && /^(https?:|data:image\/|blob:)/i.test(imageSrc);
  const downloadImageItem = {
    label: 'Скачать картинку',
    click: () => {
      downloadPageImage(targetWin, contents, params).then((result) => {
        if (result && !result.ok) announcePageResult(targetWin, 'download-image', result);
      });
    },
  };
  if (imageSrc && /^https?:/i.test(imageSrc)) {
    template.push({ label: 'Открыть картинку в новой вкладке', click: () => openInNewTab(imageSrc, targetWin) });
    template.push({ label: 'Копировать адрес картинки', click: () => clipboard.writeText(imageSrc) });
    if (imageIsDownloadable) template.push(downloadImageItem);
    template.push({ type: 'separator' });
  } else if (imageIsDownloadable) {
    template.push(downloadImageItem, { type: 'separator' });
  }

  if (params.isEditable) {
    template.push(
      { label: 'Вырезать', role: 'cut', enabled: params.editFlags.canCut },
      { label: 'Копировать', role: 'copy', enabled: params.editFlags.canCopy },
      { label: 'Вставить', role: 'paste', enabled: params.editFlags.canPaste },
      { label: 'Выделить всё', role: 'selectAll' },
      { type: 'separator' },
    );
  } else if (params.selectionText) {
    template.push(
      { label: 'Копировать', role: 'copy' },
      {
        label: `Найти «${params.selectionText.trim().slice(0, 28)}${params.selectionText.trim().length > 28 ? '…' : ''}» в Lume`,
        click: () => sendToRenderer('webview:search', { text: params.selectionText.trim() }, targetWin),
      },
      {
        label: `Перевести выделенное (${translateTargetLabel()})`,
        click: () => sendToRenderer('webview:translate-selection', {}, targetWin),
      },
      { type: 'separator' },
    );
  }

  const history = contents.navigationHistory;
  const canBack = history ? history.canGoBack() : contents.canGoBack();
  const canForward = history ? history.canGoForward() : contents.canGoForward();

  template.push(
    { label: 'Назад', enabled: canBack, click: () => (history ? history.goBack() : contents.goBack()) },
    { label: 'Вперёд', enabled: canForward, click: () => (history ? history.goForward() : contents.goForward()) },
    { label: 'Обновить', click: () => contents.reload() },
    { type: 'separator' },
    { label: 'Копировать адрес страницы', click: () => clipboard.writeText(contents.getURL()) },
    {
      label: 'Посмотреть исходный код страницы',
      enabled: /^https?:\/\//i.test(contents.getURL()),
      click: () => sendToRenderer('webview:view-source', { url: contents.getURL() }, targetWin),
    },
    {
      label: 'Снимок страницы',
      enabled: /^https?:/i.test(contents.getURL()),
      click: () => { takePageScreenshot(targetWin, contents, 'visible').then((result) => announcePageResult(targetWin, 'screenshot', result)); },
    },
    {
      label: 'Снимок страницы целиком',
      enabled: /^https?:/i.test(contents.getURL()),
      click: () => { takePageScreenshot(targetWin, contents, 'full').then((result) => announcePageResult(targetWin, 'screenshot-full', result)); },
    },
    {
      label: 'Сохранить страницу (MHTML)…',
      enabled: /^https?:\/\//i.test(contents.getURL()),
      click: () => { savePageArchive(targetWin, contents).then((result) => announcePageResult(targetWin, 'save-mhtml', result)); },
    },
    {
      label: 'Режим чтения',
      enabled: /^https?:\/\//i.test(contents.getURL()),
      click: () => { try { contents.send('lume:reader', { action: 'extract', purpose: 'reader' }); } catch { /* ignore */ } },
    },
    {
      label: `Перевести страницу на ${translateTargetLabel()}`,
      enabled: /^https?:\/\//i.test(contents.getURL()),
      click: () => sendToRenderer('webview:translate-page', {}, targetWin),
    },
    {
      label: 'Добавить в список для чтения',
      enabled: /^https?:\/\//i.test(contents.getURL()),
      click: () => { try { contents.send('lume:reader', { action: 'extract', purpose: 'save' }); } catch { /* ignore */ } },
    },
    { label: 'Печать…', click: () => contents.print({}) },
    { type: 'separator' },
    { label: 'Исследовать элемент', click: () => contents.inspectElement(params.x, params.y) },
  );

  const popupWin = targetWin || mainWindow;
  Menu.buildFromTemplate(template).popup(popupWin ? { window: popupWin } : {});
}

/* ------------------------------------------------------------------ */
/*  Окно и веб-вкладки                                                 */
/* ------------------------------------------------------------------ */

// Общая «обвязка» главного и приватного окна: безопасность webview и события от гостевых страниц.
function wireWindow(win) {
  const wc = win.webContents;
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', (event) => event.preventDefault());
  wc.on('before-input-event', (event, input) => handleInput(event, input, win));

  // Безопасность гостевых страниц: всегда наш preload, без Node.js.
  // Плашка редактирования для полей самого Lume (адресная строка, поиск, Студия, пароли и т.д.).
  // Для страниц сайтов меню строится отдельно в showPageContextMenu.
  wc.on('context-menu', (_event, params) => {
    if (!params || (!params.isEditable && !params.selectionText)) return;
    const flags = params.editFlags || {};
    sendToRenderer('ui:context-menu', {
      x: params.x,
      y: params.y,
      isEditable: !!params.isEditable,
      hasSelection: !!params.selectionText,
      editFlags: {
        canUndo: !!flags.canUndo,
        canRedo: !!flags.canRedo,
        canCut: !!flags.canCut,
        canCopy: !!flags.canCopy,
        canPaste: !!flags.canPaste,
        canDelete: !!flags.canDelete,
        canSelectAll: !!flags.canSelectAll,
      },
    }, win);
  });

  wc.on('will-attach-webview', (event, webPreferences, params) => {
    delete webPreferences.preload;
    delete webPreferences.preloadURL;
    webPreferences.preload = WEBVIEW_PRELOAD;
    webPreferences.nodeIntegration = false;
    webPreferences.nodeIntegrationInSubFrames = false;
    webPreferences.nodeIntegrationInWorker = false;
    webPreferences.webviewTag = false;
    // Сессию гостевой страницы всегда задаёт окно-владелец: обычное окно — persist:lume,
    // приватное — lume-private. Renderer не может подсунуть webview в чужую сессию
    // без настроенных обработчиков прав и запросов.
    const ownerIsPrivate = !!(privateWindow && !privateWindow.isDestroyed() && event.sender === privateWindow.webContents);
    const forcedPartition = ownerIsPrivate ? PRIVATE_PARTITION : PARTITION;
    webPreferences.partition = forcedPartition;
    if (params && typeof params === 'object') params.partition = forcedPartition;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
    webPreferences.webSecurity = true;
    webPreferences.allowRunningInsecureContent = false;
    webPreferences.experimentalFeatures = false;
    webPreferences.backgroundThrottling = true;
    webPreferences.spellcheck = false;
    const extraArgs = Array.isArray(webPreferences.additionalArguments) ? webPreferences.additionalArguments.slice() : [];
    extraArgs.push(`--lume-google-auth=${encodeURIComponent(JSON.stringify(getGoogleAuthIdentity()))}`);
    webPreferences.additionalArguments = extraArgs;
    if (params && params.src && !/^(https?:|view-source:https?:|about:blank|file:)/i.test(params.src)) {
      event.preventDefault();
    }
  });

  wc.on('did-attach-webview', (_event, contents) => {
    guestOwners.set(contents, win);
    // Вкладки Lume открывают только http(s), view-source и about:blank:
    // страницы chrome-extension:// (в том числе служебного дополнения), file:// и т.п. недоступны.
    contents.on('will-navigate', (event, url) => {
      if (url && !/^(https?:\/\/|view-source:https?:\/\/|about:blank|file:\/\/)/i.test(String(url))) event.preventDefault();
    });
    contents.setWindowOpenHandler(({ url }) => {
      if (url && url !== 'about:blank' && /^(https?:\/\/|file:\/\/)/i.test(url)) {
        sendToRenderer('webview:new-tab', { url }, win);
      } else {
        sendToRenderer('webview:new-tab', { url: '' }, win);
      }
      return { action: 'deny' };
    });
    contents.on('before-input-event', (event, input) => handleInput(event, input, win));
    contents.on('context-menu', (_e, params) => showPageContextMenu(contents, params));
    contents.on('will-prevent-unload', (event) => event.preventDefault());
    contents.on('render-process-gone', (_e, details) => {
      sendToRenderer('webview:crashed', { reason: details.reason }, win);
    });
    contents.on('dom-ready', () => { applyAdblockCosmetic(contents); });
    contents.once('destroyed', () => {
      guestOwners.delete(contents);
      adblockCosmeticKeys.delete(contents.id);
      adblockCosmeticSeq.delete(contents.id);
    });
  });
}

function bindWindowEvents(win) {
  win.on('maximize', () => sendToRenderer('window:maximized', true, win));
  win.on('unmaximize', () => sendToRenderer('window:maximized', false, win));
  win.on('enter-full-screen', () => sendToRenderer('window:fullscreen', true, win));
  win.on('leave-full-screen', () => sendToRenderer('window:fullscreen', false, win));
  win.on('focus', () => sendToRenderer('window:active', true, win));
  win.on('blur', () => sendToRenderer('window:active', false, win));
  win.on('minimize', () => sendToRenderer('window:active', false, win));
  win.on('restore', () => sendToRenderer('window:active', true, win));
}

function createWindow() {
  const state = loadWindowState();
  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 960,
    minHeight: 620,
    show: false,
    frame: false,
    title: APP_NAME,
    backgroundColor: '#070b16',
    icon: path.join(ASSETS_DIR, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });

  // Если процесс окна всё же упал — перезагружаем оболочку (вкладки поднимутся из
  // lume-state.json), но не чаще двух раз за 30 секунд, чтобы не зациклиться.
  let windowCrashTimes = [];
  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    try {
      const reason = details && details.reason ? details.reason : 'unknown';
      console.error('[Lume] Процесс окна завершился:', reason);
      if (reason === 'clean-exit' || mainWindow.isDestroyed()) return;
      const now = Date.now();
      windowCrashTimes = windowCrashTimes.filter((t) => now - t < 30000);
      if (windowCrashTimes.length >= 2) return;
      windowCrashTimes.push(now);
      setTimeout(() => { try { if (!mainWindow.isDestroyed()) mainWindow.reload(); } catch { /* ignore */ } }, 400);
    } catch { /* ignore */ }
  });

  mainWindow.once('ready-to-show', () => {
    if (state.maximized) mainWindow.maximize();
    if (state.fullscreen) mainWindow.setFullScreen(true);
    mainWindow.show();
  });

  bindWindowEvents(mainWindow);
  mainWindow.on('close', saveWindowState);
  mainWindow.on('closed', () => {
    mainWindow = null;
    if (vaultStore && vaultStore.lock()) clearVaultClipboard();
  });
  wireWindow(mainWindow);
  mainWindow.loadFile(path.join(SRC_ROOT, 'renderer', 'index.html'));
}

function createPrivateWindow() {
  if (privateWindow && !privateWindow.isDestroyed()) {
    if (privateWindow.isMinimized()) privateWindow.restore();
    privateWindow.show();
    privateWindow.focus();
    return privateWindow;
  }

  const win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    show: false,
    frame: false,
    title: `${APP_NAME} — приватное окно`,
    backgroundColor: '#0b0b18',
    icon: path.join(ASSETS_DIR, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      spellcheck: false,
      backgroundThrottling: true,
    },
  });
  privateWindow = win;
  win.once('ready-to-show', () => {
    if (win.isDestroyed()) return;
    win.center();
    win.show();
    win.focus();
  });
  bindWindowEvents(win);
  win.on('closed', () => {
    if (privateWindow === win) privateWindow = null;
    // Отменяем незавершённые загрузки этого окна (недокачанные файлы не должны оставаться).
    for (const [id, item] of activeDownloads) {
      if (downloadOwners.get(id) === win) {
        try { item.cancel(); } catch { /* ignore */ }
        activeDownloads.delete(id);
        downloadOwners.delete(id);
      }
    }
    // Стираем куки, хранилища и кеш приватной сессии из памяти.
    const ses = session.fromPartition(PRIVATE_PARTITION);
    Promise.allSettled([ses.clearStorageData(), ses.clearCache()]).catch(() => {});
  });
  wireWindow(win);
  win.loadFile(path.join(SRC_ROOT, 'renderer', 'index.html'), { query: { private: '1' } });
  return win;
}

/* ------------------------------------------------------------------ */
/*  Хранилище паролей                                                  */
/* ------------------------------------------------------------------ */

let vaultStore = null;
let vaultClipboardTimer = null;
let vaultClipboardValue = '';

function clearVaultClipboard() {
  if (vaultClipboardTimer) { clearTimeout(vaultClipboardTimer); vaultClipboardTimer = null; }
  if (vaultClipboardValue) {
    try { if (clipboard.readText() === vaultClipboardValue) clipboard.clear(); } catch { /* ignore */ }
    vaultClipboardValue = '';
  }
}

function getVaultStore() {
  if (vaultStore) return vaultStore;
  const envIdle = Number(process.env.LUME_VAULT_IDLE_MS);
  const idleMs = Number.isFinite(envIdle) && envIdle > 0 ? Math.min(envIdle, 24 * 60 * 60 * 1000) : 5 * 60 * 1000;
  vaultStore = createVaultStore({
    filePath: path.join(app.getPath('userData'), 'vault.lmv'),
    idleMs,
    onLock: () => {
      clearVaultClipboard();
      sendToRenderer('vault:locked', {});
    },
  });
  return vaultStore;
}

function vaultDenied(event) {
  return isPrivateSender(event.sender)
    ? { ok: false, error: 'Хранилище паролей недоступно в приватном окне.' }
    : null;
}

function copyVaultText(text) {
  const value = typeof text === 'string' ? text : '';
  if (!value || value.length > 4096) return { ok: false, error: 'Нечего копировать.' };
  clipboard.writeText(value);
  vaultClipboardValue = value;
  if (vaultClipboardTimer) clearTimeout(vaultClipboardTimer);
  // Пароль не должен висеть в буфере обмена вечно: чистим, только если его никто не заменил.
  vaultClipboardTimer = setTimeout(() => {
    const expected = vaultClipboardValue;
    vaultClipboardTimer = null;
    vaultClipboardValue = '';
    try { if (expected && clipboard.readText() === expected) clipboard.clear(); } catch { /* ignore */ }
  }, 30000);
  if (typeof vaultClipboardTimer.unref === 'function') vaultClipboardTimer.unref();
  return { ok: true, autoClearSec: 30 };
}

/* ------------------------------------------------------------------ */
/*  Обход блокировок (ByeDPI и Tor — только для сессий Lume)            */
/* ------------------------------------------------------------------ */

// Три независимых способа обхода (byedpi/tor можно включать вместе; VPN —
// полный туннель, приоритетнее и не смешивается с точечным обходом):
//  - byedpi — локальный SOCKS5-прокси ByeDPI (ciadpi.exe) с DPI-обходом
//    YouTube и доменов Google Video;
//  - tor — локальный SOCKS5-прокси Tor с мостами Snowflake для Telegram и
//    связанных доменов (заблокированы по IP);
//  - vpn — локальный sing-box с выбранным VPN-профилем (VLESS/VMess/Trojan/
//    Shadowsocks), весь трафик Lume идёт через него, пока он включён.
// В сессии Lume направляются только нужные домены через PAC-скрипт, остальные
// сайты идут напрямую — так обычный веб не замедляется.
let byedpiManager = null;
let torManager = null;
let vpnManager = null;
const bypassPorts = { byedpi: 0, tor: 0, vpn: 0 }; // порт активного локального прокси; 0 — выключен
let bypassApplyChain = Promise.resolve();

function broadcastToRenderers(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || !win.webContents || win.webContents.isDestroyed()) continue;
    try { win.webContents.send(channel, payload); } catch { /* ignore */ }
  }
}

function bundledByedpiDir() {
  if (process.env.LUME_BYEDPI_DIR) return path.resolve(process.env.LUME_BYEDPI_DIR);
  // В готовой сборке папка лежит вне app.asar: resources/byedpi.
  if (app.isPackaged) return path.join(process.resourcesPath, 'byedpi');
  return path.join(SRC_ROOT, '..', 'vendor', 'byedpi');
}

function bundledTorDir() {
  if (process.env.LUME_TOR_DIR) return path.resolve(process.env.LUME_TOR_DIR);
  // В готовой сборке папка лежит вне app.asar: resources/tor.
  if (app.isPackaged) return path.join(process.resourcesPath, 'tor');
  return path.join(SRC_ROOT, '..', 'vendor', 'tor');
}

function bundledVpnDir() {
  if (process.env.LUME_VPN_DIR) return path.resolve(process.env.LUME_VPN_DIR);
  // В готовой сборке папка лежит вне app.asar: resources/vpn.
  if (app.isPackaged) return path.join(process.resourcesPath, 'vpn');
  return path.join(SRC_ROOT, '..', 'vendor', 'vpn');
}

// Прокси применяется только к сессиям Lume (обычное и приватное окно):
// другие программы на компьютере обход не затрагивает.
// bypassMode: 'byedpi' | 'tor' | 'vpn'; enabled=false снимает этот прокси.
// Если включён VPN — он приоритетнее и забирает ВЕСЬ трафик Lume; иначе PAC
// собирается из точечных портов byedpi/tor (Telegram → Tor, YouTube/Google
// Video → ByeDPI, остальные сайты → DIRECT). Применение к сессиям идёт
// очередью, чтобы одновременные включения/выключения не перезаписывали
// настройки друг друга.
function applyBypassProxy(enabled, port, bypassMode) {
  if (bypassMode !== 'byedpi' && bypassMode !== 'tor' && bypassMode !== 'vpn') return Promise.resolve();
  bypassPorts[bypassMode] = enabled ? port : 0;
  const pacScript = (bypassPorts.byedpi || bypassPorts.tor || bypassPorts.vpn)
    ? buildBypassPac({ torPort: bypassPorts.tor, byedpiPort: bypassPorts.byedpi, vpnPort: bypassPorts.vpn })
    : '';
  bypassApplyChain = bypassApplyChain.catch(() => {}).then(async () => {
    for (const partition of [PARTITION, PRIVATE_PARTITION]) {
      const ses = session.fromPartition(partition);
      if (pacScript) await ses.setProxy({ pacScript });
      else await ses.setProxy({ mode: 'direct' });
    }
  }).catch(() => {});
  return bypassApplyChain;
}

function broadcastBypassStatus() {
  try { broadcastToRenderers('byedpi:changed', getByedpiManager().getStatus()); } catch { /* ignore */ }
  try { broadcastToRenderers('tor:changed', getTorManager().getStatus()); } catch { /* ignore */ }
  try { broadcastToRenderers('vpn:changed', getVpnManager().getStatus()); } catch { /* ignore */ }
}

function getByedpiManager() {
  if (byedpiManager) return byedpiManager;
  byedpiManager = createByedpiManager({
    exePath: path.join(bundledByedpiDir(), 'ciadpi.exe'),
    applyProxy: (enabled, port) => applyBypassProxy(enabled, port, 'byedpi'),
    onChanged: () => { broadcastBypassStatus(); },
  });
  return byedpiManager;
}

function getTorManager() {
  if (torManager) return torManager;
  torManager = createTorManager({
    exePath: path.join(bundledTorDir(), 'tor.exe'),
    ptPath: path.join(bundledTorDir(), 'pluggable_transports', 'lyrebird.exe'),
    dataDir: path.join(app.getPath('userData'), 'tor'),
    applyProxy: (enabled, port) => applyBypassProxy(enabled, port, 'tor'),
    onChanged: () => { broadcastBypassStatus(); },
  });
  return torManager;
}

function getVpnManager() {
  if (vpnManager) return vpnManager;
  vpnManager = createVpnManager({
    exePath: path.join(bundledVpnDir(), 'sing-box.exe'),
    xrayPath: path.join(bundledVpnDir(), 'xray.exe'),
    dataDir: path.join(app.getPath('userData'), 'vpn'),
    applyProxy: (enabled, port) => applyBypassProxy(enabled, port, 'vpn'),
    onChanged: () => { broadcastBypassStatus(); },
  });
  return vpnManager;
}

// Обходы byedpi/tor независимы и могут работать одновременно (Telegram → Tor,
// YouTube → ByeDPI, остальное → напрямую). VPN запускается отдельным вызовом
// startVpn(profile), так как ему нужен выбранный профиль.
async function startBypass(kind) {
  return kind === 'tor' ? getTorManager().start() : getByedpiManager().start();
}

async function stopBypass(kind) {
  const manager = kind === 'tor' ? getTorManager() : getByedpiManager();
  return manager.stop();
}

async function startVpn(profile) {
  return getVpnManager().start(profile);
}

async function stopVpn() {
  return getVpnManager().stop();
}

// Автозапуск сохранённых обходов при старте Lume (settings.bypass в lume-state.json).
// Ошибки не роняют приложение: менеджеры перейдут в состояние error, а тумблеры
// останутся доступными для ручного повтора.
function autoStartSavedBypass() {
  if (bypassDesired.byedpi) {
    try { Promise.resolve(getByedpiManager().start()).catch(() => {}); } catch { /* ignore */ }
  }
  if (bypassDesired.tor) {
    try { Promise.resolve(getTorManager().start()).catch(() => {}); } catch { /* ignore */ }
  }
  if (bypassDesired.vpn) {
    const profile = vpnProfiles.find((p) => p && p.id === vpnActiveProfileId);
    if (profile) { try { Promise.resolve(startVpn(profile)).catch(() => {}); } catch { /* ignore */ } }
  }
}

/* ------------------------------------------------------------------ */
/*  Встроенный переводчик                                              */
/* ------------------------------------------------------------------ */

let translator = null;

function getTranslator() {
  if (!translator) translator = translatorLib.createTranslator();
  return translator;
}

function translateTargetLang() {
  try {
    const settings = readStoreSettingsSafe();
    const lang = settings.translate && typeof settings.translate.targetLang === 'string' ? settings.translate.targetLang : 'ru';
    return translatorLib.LANG_LABELS[lang] ? lang : 'ru';
  } catch { return 'ru'; }
}

function translateTargetLabel() {
  return translatorLib.langLabel(translateTargetLang());
}

/* ------------------------------------------------------------------ */
/*  Поисковые подсказки                                                */
/* ------------------------------------------------------------------ */

let suggester = null;

function getSuggester() {
  if (suggester) return suggester;
  const platform = process.platform === 'darwin'
    ? 'Macintosh; Intel Mac OS X 10_15_7'
    : process.platform === 'linux' ? 'X11; Linux x86_64' : 'Windows NT 10.0; Win64; x64';
  suggester = createSuggester({
    fetchImpl: (url, init) => net.fetch(url, init),
    baseUrl: process.env.LUME_SUGGEST_TEST_BASE || '',
    userAgent: `Mozilla/5.0 (${platform}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`,
  });
  return suggester;
}

/* ------------------------------------------------------------------ */
/*  Автозапуск и обновления по воздуху                                 */
/* ------------------------------------------------------------------ */

let autostartManager = null;
let updater = null;
let defaultBrowserManager = null;

function getAutostartManager() {
  if (autostartManager) return autostartManager;
  autostartManager = createAutostartManager({
    app,
    platform: process.platform,
    execPath: process.execPath,
    packaged: app.isPackaged,
  });
  return autostartManager;
}

function getDefaultBrowserManager() {
  if (defaultBrowserManager) return defaultBrowserManager;
  const build = Number(String(os.release() || '').split('.')[2] || 0);
  const settingsUrl = build >= 22000 ? 'ms-settings:defaultapps?registeredAppUser=Lume' : 'ms-settings:defaultapps';
  defaultBrowserManager = createDefaultBrowserManager({
    platform: process.platform,
    packaged: app.isPackaged,
    execPath: app.getPath('exe'),
    registryBase: process.env.LUME_DEFAULT_BROWSER_REG_ROOT || 'HKCU\\Software',
    settingsUrl,
    openSettings: (url) => shell.openExternal(url),
    noOpenSettings: process.env.LUME_DEFAULT_BROWSER_NO_OPEN === '1',
  });
  return defaultBrowserManager;
}

function updaterConfigPath() {
  if (process.env.LUME_UPDATE_CONFIG) return path.resolve(process.env.LUME_UPDATE_CONFIG);
  if (app.isPackaged) return path.join(process.resourcesPath, 'update-config.json');
  return path.join(SRC_ROOT, '..', 'resources', 'update-config.json');
}

function readUpdaterConfig() {
  let fromFile = {};
  const configPath = updaterConfigPath();
  let raw;
  try {
    raw = fs.readFileSync(configPath, 'utf8');
  } catch (error) {
    if (!error || error.code !== 'ENOENT') throw new Error(`не удалось прочитать ${configPath}`);
    raw = '';
  }
  if (raw) {
    try { fromFile = JSON.parse(raw.replace(/^\uFEFF/, '')) || {}; } catch { throw new Error(`файл ${configPath} повреждён (не JSON)`); }
  }
  const envFeed = String(process.env.LUME_UPDATE_FEED || '').trim();
  return {
    feedUrl: envFeed || (typeof fromFile.feedUrl === 'string' ? fromFile.feedUrl.trim() : ''),
    publicKey: typeof fromFile.publicKey === 'string' ? fromFile.publicKey : '',
  };
}

function readUpdaterConfigSafe() {
  try { return readUpdaterConfig(); } catch { return {}; }
}

function updaterStagingDir() {
  if (process.platform !== 'win32') return '';
  const base = process.env.ProgramData || 'C:\\ProgramData';
  return path.join(base, 'Lume', 'Updates');
}

function getUpdater() {
  if (updater) return updater;
  updater = createUpdater({
    currentVersion: app.getVersion(),
    platform: process.platform,
    packaged: app.isPackaged,
    getConfig: readUpdaterConfig,
    fetchImpl: (url, init) => net.fetch(url, init),
    tempDir: path.join(app.getPath('temp'), 'lume-updates'),
    stagingDir: updaterStagingDir(),
    installDir: app.isPackaged ? path.dirname(app.getPath('exe')) : '',
    allowInsecureLocal: process.env.LUME_UPDATE_ALLOW_LOCAL === '1',
    onChanged: (status) => broadcastToRenderers('updater:changed', status),
  });
  return updater;
}

/* ------------------------------------------------------------------ */
/*  Пауза и докачка загрузок                                           */
/* ------------------------------------------------------------------ */

function downloadItemAction(id, action) {
  const item = activeDownloads.get(id);
  if (!item) return false;
  try {
    if (action === 'pause') item.pause();
    else if (action === 'resume') item.resume();
    else if (action === 'cancel') item.cancel();
  } catch {
    return false;
  }
  // Не ждём следующего события updated: сразу сообщаем интерфейсу новое состояние (пауза/ход/отмена).
  if (typeof item.__lumeEmitProgress === 'function' && action !== 'cancel') {
    try { item.__lumeEmitProgress(); } catch { /* ignore */ }
  }
  return true;
}

/* ------------------------------------------------------------------ */
/*  Диалоги сохранения/открытия, снимки и MHTML                        */
/* ------------------------------------------------------------------ */

// В smoke-тестах нативные диалоги сохранить/открыть нельзя, поэтому окружение может их подменить:
// LUME_TEST_SAVE_DIR — папка для «Сохранить как», LUME_TEST_OPEN_QUEUE — файл, в котором лежит
// путь для следующего «Открыть». В обычном запуске эти переменные пусты и работают штатные диалоги.
function testOpenQueuePath() {
  const queue = process.env.LUME_TEST_OPEN_QUEUE;
  if (!queue) return '';
  try { return fs.readFileSync(queue, 'utf8').trim(); } catch { return ''; }
}

function sanitizeFileName(raw, fallback = 'Lume', maxLength = 80) {
  const cleaned = String(raw || '')
    .replace(/[<>:"/\\|?*\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return (cleaned || fallback).slice(0, maxLength);
}

function timestampForFile(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

async function chooseSaveFile(win, { title, defaultName, filters }) {
  const overrideDir = process.env.LUME_TEST_SAVE_DIR ? path.resolve(process.env.LUME_TEST_SAVE_DIR) : '';
  const name = sanitizeFileName(defaultName, 'Lume', 150);
  if (overrideDir) {
    fs.mkdirSync(overrideDir, { recursive: true });
    return { canceled: false, filePath: path.join(overrideDir, name) };
  }
  const options = { title, defaultPath: path.join(app.getPath('downloads'), name), filters };
  const result = win && !win.isDestroyed() ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  return { canceled: !result || result.canceled || !result.filePath, filePath: (result && result.filePath) || '' };
}

async function chooseOpenFile(win, { title, filters }) {
  const overridePath = testOpenQueuePath();
  if (overridePath) return { canceled: false, filePaths: [overridePath] };
  const options = { title, filters, properties: ['openFile'] };
  const result = win && !win.isDestroyed() ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const filePaths = (result && Array.isArray(result.filePaths)) ? result.filePaths : [];
  return { canceled: !result || result.canceled || !filePaths.length, filePaths };
}

async function chooseOpenFiles(win, { title, filters }) {
  const overridePath = testOpenQueuePath();
  if (overridePath) return { canceled: false, filePaths: [overridePath] };
  const options = { title, filters, properties: ['openFile', 'multiSelections'] };
  const result = win && !win.isDestroyed() ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
  const filePaths = (result && Array.isArray(result.filePaths)) ? result.filePaths : [];
  return { canceled: !result || result.canceled || !filePaths.length, filePaths };
}

// Гостевая страница (webview) по её webContents id — только если она принадлежит окну отправителя.
function guestForSender(sender, webContentsId) {
  const win = targetWindow(sender);
  const id = Number(webContentsId);
  if (!win || !Number.isInteger(id) || id <= 0) return { win, guest: null };
  const guest = webContents.fromId(id) || null;
  if (!guest || guest.isDestroyed() || guestOwners.get(guest) !== win) return { win, guest: null };
  return { win, guest };
}

// Снимок видимой области (capturePage) или страницы целиком (CDP Page.captureScreenshot
// с captureBeyondViewport). Слишком высокие страницы масштабируются до 16 000 px по стороне.
async function capturePageImage(guest, mode = 'visible') {
  if (mode === 'full') {
    const dbg = guest.debugger;
    let attachedHere = false;
    try {
      if (!dbg.isAttached()) { dbg.attach('1.3'); attachedHere = true; }
      await dbg.sendCommand('Page.enable').catch(() => {});
      const metrics = await dbg.sendCommand('Page.getLayoutMetrics');
      const content = metrics.cssContentSize || metrics.contentSize || {};
      const rawWidth = Math.max(1, Math.ceil(Number(content.width) || 0));
      const rawHeight = Math.max(1, Math.ceil(Number(content.height) || 0));
      const maxSide = 16000;
      const scale = Math.min(1, maxSide / rawWidth, maxSide / rawHeight);
      const shot = await dbg.sendCommand('Page.captureScreenshot', {
        format: 'png',
        fromSurface: true,
        captureBeyondViewport: true,
        clip: { x: 0, y: 0, width: rawWidth, height: rawHeight, scale },
      });
      if (!shot || !shot.data) throw new Error('страница не вернула изображение');
      return { png: Buffer.from(shot.data, 'base64'), width: Math.round(rawWidth * scale), height: Math.round(rawHeight * scale), clipped: scale < 1 };
    } finally {
      if (attachedHere) { try { dbg.detach(); } catch { /* ignore */ } }
    }
  }
  const image = await guest.capturePage();
  const size = image.getSize();
  if (!size || !size.width || !size.height) throw new Error('страница ещё не отрисована');
  return { png: image.toPNG(), width: size.width, height: size.height, clipped: false };
}

async function takePageScreenshot(win, guest, mode = 'visible') {
  if (!guest || guest.isDestroyed()) return { ok: false, error: 'Страница не найдена' };
  const full = mode === 'full';
  try {
    const shot = await capturePageImage(guest, full ? 'full' : 'visible');
    const base = sanitizeFileName(guest.getTitle() || 'Lume', 'Lume', 50);
    const chosen = await chooseSaveFile(win, {
      title: full ? 'Сохранить снимок страницы целиком' : 'Сохранить снимок страницы',
      defaultName: `${base}${full ? ' (вся страница)' : ''} ${timestampForFile()}.png`,
      filters: [{ name: 'PNG-изображение', extensions: ['png'] }],
    });
    if (chosen.canceled) return { ok: false, canceled: true };
    let filePath = chosen.filePath;
    if (!/\.png$/i.test(filePath)) filePath += '.png';
    await fs.promises.writeFile(filePath, shot.png);
    return { ok: true, path: filePath, width: shot.width, height: shot.height, clipped: shot.clipped };
  } catch (error) {
    return { ok: false, error: `Не удалось сделать снимок: ${(error && error.message) || error}` };
  }
}

async function savePageArchive(win, guest) {
  if (!guest || guest.isDestroyed()) return { ok: false, error: 'Страница не найдена' };
  if (!/^https?:\/\//i.test(guest.getURL())) return { ok: false, error: 'Сохранить можно только открытую веб-страницу' };
  try {
    const base = sanitizeFileName(guest.getTitle() || 'Lume', 'Lume', 60);
    const chosen = await chooseSaveFile(win, {
      title: 'Сохранить страницу как MHTML',
      defaultName: `${base}.mhtml`,
      filters: [{ name: 'Веб-архив MHTML', extensions: ['mhtml', 'mht'] }],
    });
    if (chosen.canceled) return { ok: false, canceled: true };
    let filePath = chosen.filePath;
    if (!/\.mht(ml)?$/i.test(filePath)) filePath += '.mhtml';
    await guest.savePage(filePath, 'MHTML');
    if (!fs.existsSync(filePath) || fs.statSync(filePath).size <= 0) return { ok: false, error: 'Файл не сохранился' };
    return { ok: true, path: filePath, size: fs.statSync(filePath).size };
  } catch (error) {
    return { ok: false, error: `Не удалось сохранить страницу: ${(error && error.message) || error}` };
  }
}

function announcePageResult(targetWin, action, result) {
  const payload = { action, ...result };
  // Для тестового окружения дополнительно пишем имя сохранённого файла в лог-файл рядом с очередью.
  sendToRenderer('page:action-result', payload, targetWin);
}

/* ------------------------------------------------------------------ */
/*  Скачивание картинки из контекстного меню страницы                  */
/* ------------------------------------------------------------------ */

const IMAGE_DATA_URL_LIMIT = 128 * 1024 * 1024;

// Разбирает data:-адрес в буфер. Возвращает { mime, buffer } или null, если адрес битый.
function decodeDataUrl(dataUrl) {
  const raw = String(dataUrl || '');
  const comma = raw.indexOf(',');
  if (!/^data:/i.test(raw) || comma < 0) return null;
  const meta = raw.slice(5, comma);
  const parts = meta.split(';').map((part) => part.trim());
  const mime = (parts[0] || 'application/octet-stream').toLowerCase();
  const isBase64 = parts.slice(1).some((part) => part.toLowerCase() === 'base64');
  const payload = raw.slice(comma + 1);
  try {
    const buffer = isBase64 ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8');
    return { mime, buffer };
  } catch {
    return null;
  }
}

// Имя файла для картинки из data:/blob:-адреса: «image-2027-01-01 12-30-00.png».
function imageFileName(sourceUrl, mime) {
  let base = '';
  if (sourceUrl && !/^(data:|blob:)/i.test(sourceUrl)) {
    try {
      const last = new URL(sourceUrl).pathname.split('/').filter(Boolean).pop() || '';
      try { base = decodeURIComponent(last); } catch { base = last; }
    } catch { /* ignore */ }
  }
  const name = sanitizeDownloadFileName(base || `image-${timestampForFile()}`);
  const current = path.extname(name).toLowerCase();
  if (current && KNOWN_IMAGE_EXTENSIONS.has(current)) return name;
  const ext = extensionForMime(mime) || '.png';
  return current ? `${name.slice(0, -current.length)}${ext}` : `${name}${ext}`;
}

// Забирает blob:-картинку со страницы: сам blob живёт только в её контексте.
// Сначала пробуем fetch, а если правила сайта (CSP) его запрещают — рисуем через <img> и canvas.
const BLOB_IMAGE_READ_SCRIPT = `(async (url) => {
  const blobToDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('read error'));
    reader.readAsDataURL(blob);
  });
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    return { ok: true, dataUrl: await blobToDataUrl(blob), mime: blob.type || response.headers.get('content-type') || '' };
  } catch (error) {
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth || img.width;
            canvas.height = img.naturalHeight || img.height;
            canvas.getContext('2d').drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png'));
          } catch (canvasError) { reject(canvasError); }
        };
        img.onerror = () => reject(new Error('image load error'));
        img.src = url;
      });
      return { ok: true, dataUrl, mime: 'image/png' };
    } catch (fallbackError) {
      return { ok: false, error: String((fallbackError && fallbackError.message) || (error && error.message) || error) };
    }
  }
})`;

async function readBlobImageFromPage(contents, blobUrl) {
  try {
    const result = await contents.executeJavaScript(`(${BLOB_IMAGE_READ_SCRIPT})(${JSON.stringify(blobUrl)})`, true);
    if (!result || !result.ok || !result.dataUrl) return { ok: false, error: (result && result.error) || 'страница не отдала картинку' };
    const decoded = decodeDataUrl(result.dataUrl);
    if (!decoded) return { ok: false, error: 'страница вернула повреждённые данные картинки' };
    return { ok: true, buffer: decoded.buffer, mime: result.mime || decoded.mime };
  } catch (error) {
    return { ok: false, error: (error && error.message) || String(error) };
  }
}

// Сохраняет готовый буфер картинки (data:/blob:) в папку загрузок и показывает его
// в списке загрузок Lume теми же событиями, что и обычные загрузки.
function saveImageBuffer(targetWin, { buffer, mime, sourceUrl }) {
  if (!buffer || !buffer.length) return { ok: false, error: 'Картинка пустая' };
  if (buffer.length > IMAGE_DATA_URL_LIMIT) return { ok: false, error: 'Картинка слишком большая' };
  try {
    const filename = imageFileName(sourceUrl, mime);
    const savePath = uniqueDownloadPath(filename);
    fs.writeFileSync(savePath, buffer);
    const id = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    sendToRenderer('download:started', {
      id, filename, savePath, totalBytes: buffer.length, url: '', paused: false, canResume: false,
    }, targetWin);
    sendToRenderer('download:done', {
      id, state: 'completed', savePath, receivedBytes: buffer.length, totalBytes: buffer.length,
    }, targetWin);
    return { ok: true, path: savePath };
  } catch (error) {
    return { ok: false, error: `Не удалось сохранить картинку: ${(error && error.message) || error}` };
  }
}

// Контекстное меню страницы → «Скачать картинку». Обычные http(s)-картинки уходят в штатную
// загрузку Chromium (will-download): папка загрузок, история, пауза и тосты работают как обычно.
// data:- и blob:-картинки сохраняем сами — доступа к ним у загрузчика браузера нет.
async function downloadPageImage(targetWin, contents, params) {
  if (!contents || contents.isDestroyed()) return { ok: false, error: 'Страница не найдена' };
  const src = String((params && params.srcURL) || '').trim();
  if (!src) return { ok: false, error: 'У картинки нет адреса' };

  if (/^https?:\/\//i.test(src)) {
    try {
      const pageUrl = contents.getURL();
      // Referer как у страницы: иначе сайты с защитой от хотлинка отдают заглушку вместо картинки.
      const options = /^https?:\/\//i.test(pageUrl) ? { headers: { Referer: pageUrl } } : undefined;
      contents.downloadURL(src, options);
      return { ok: true, started: true };
    } catch (error) {
      return { ok: false, error: `Не удалось скачать картинку: ${(error && error.message) || error}` };
    }
  }

  if (/^data:image\//i.test(src)) {
    const decoded = decodeDataUrl(src);
    if (!decoded) return { ok: false, error: 'Не удалось разобрать встроенную картинку' };
    return saveImageBuffer(targetWin, { buffer: decoded.buffer, mime: decoded.mime, sourceUrl: '' });
  }

  if (/^blob:/i.test(src)) {
    const fetched = await readBlobImageFromPage(contents, src);
    if (!fetched || !fetched.ok) return { ok: false, error: `Не удалось прочитать картинку со страницы: ${(fetched && fetched.error) || 'неизвестная ошибка'}` };
    return saveImageBuffer(targetWin, { buffer: fetched.buffer, mime: fetched.mime, sourceUrl: '' });
  }

  return { ok: false, error: 'Картинку по такому адресу скачать нельзя' };
}

const privateDenied = (event, message) => (isPrivateSender(event.sender) ? { ok: false, error: message, status: null } : null);

/* ------------------------------------------------------------------ */
/*  IPC                                                                 */
/* ------------------------------------------------------------------ */

function registerIpc() {
  ipcMain.handle('store:load', () => readJson(statePath(), {}));
  ipcMain.handle('store:save', (event, data) => {
    if (isPrivateSender(event.sender)) return { ok: true, skipped: true };
    updateDownloadsDirCacheFromStore(data);
    // Держим настройки помощника музыки и очистки истории при выходе в актуальном состоянии.
    try {
      const settings = data && typeof data === 'object' && data.settings && typeof data.settings === 'object' ? data.settings : {};
      const music = settings.music && typeof settings.music === 'object' ? settings.music : {};
      applyMusicHelperConfig({ enabled: music.helper !== false });
      clearHistoryOnExit = !!(settings.privacy && settings.privacy.clearHistoryOnExit === true);
    } catch { /* ignore */ }
    return writeJson(statePath(), data || {});
  });
  ipcMain.on('store:save-sync', (event, data) => {
    if (isPrivateSender(event.sender)) {
      event.returnValue = { ok: true, skipped: true };
      return;
    }
    updateDownloadsDirCacheFromStore(data);
    try {
      const settings = data && typeof data === 'object' && data.settings && typeof data.settings === 'object' ? data.settings : {};
      const music = settings.music && typeof settings.music === 'object' ? settings.music : {};
      applyMusicHelperConfig({ enabled: music.helper !== false });
      clearHistoryOnExit = !!(settings.privacy && settings.privacy.clearHistoryOnExit === true);
    } catch { /* ignore */ }
    event.returnValue = writeJson(statePath(), data || {});
  });

  ipcMain.on('window:minimize', (event) => {
    const win = targetWindow(event.sender);
    if (win) win.minimize();
  });
  ipcMain.on('window:toggle-maximize', (event) => {
    const win = targetWindow(event.sender);
    if (!win) return;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
  });
  ipcMain.on('window:close', (event) => {
    const win = targetWindow(event.sender);
    if (win) win.close();
  });
  ipcMain.handle('window:is-maximized', (event) => {
    const win = targetWindow(event.sender);
    return !!(win && win.isMaximized());
  });
  ipcMain.on('window:open-private', () => { createPrivateWindow(); });
  ipcMain.on('window:set-opacity', (event, value) => {
    const win = targetWindow(event.sender);
    if (!win) return;
    const opacity = clamp(Number(value) || 100, 55, 100) / 100;
    try { win.setOpacity(opacity); } catch { /* не поддерживается на некоторых системах */ }
  });
  ipcMain.on('window:set-always-on-top', (event, value) => {
    const win = targetWindow(event.sender);
    if (!win) return;
    try { win.setAlwaysOnTop(!!value, 'floating'); } catch { /* ignore */ }
  });

  ipcMain.handle('background:save', async (_event, dataUrl, name) => {
    try {
      const match = /^data:image\/(png|jpe?g|webp|gif|avif|bmp);base64,([\s\S]+)$/i.exec(String(dataUrl || ''));
      if (!match) return { ok: false, error: 'Поддерживаются только PNG, JPG, WebP, GIF, AVIF и BMP.' };
      const extMap = { png: 'png', jpg: 'jpg', jpeg: 'jpg', webp: 'webp', gif: 'gif', avif: 'avif', bmp: 'bmp' };
      const ext = extMap[match[1].toLowerCase()] || 'png';
      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length > 15 * 1024 * 1024) return { ok: false, error: 'Картинка больше 15 МБ — выберите файл поменьше.' };
      const dir = path.join(app.getPath('userData'), 'backgrounds');
      await fs.promises.mkdir(dir, { recursive: true });
      const safeBase = String(name || 'background').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_').slice(0, 24) || 'background';
      const filename = `${safeBase}-${Date.now()}.${ext}`;
      const fullPath = path.join(dir, filename);
      await fs.promises.writeFile(fullPath, buffer);
      return { ok: true, url: pathToFileURL(fullPath).href, filename };
    } catch (error) {
      return { ok: false, error: error.message || 'Не удалось сохранить картинку.' };
    }
  });

  ipcMain.handle('background:read', async (_event, fileUrl) => {
    try {
      const parsed = new URL(String(fileUrl || ''));
      if (parsed.protocol !== 'file:') return { ok: false };
      const filePath = fileURLToPath(parsed);
      const base = path.join(app.getPath('userData'), 'backgrounds') + path.sep;
      if (!filePath.startsWith(base)) return { ok: false };
      const ext = path.extname(filePath).slice(1).toLowerCase();
      const mimeMap = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', webp: 'webp', gif: 'gif', avif: 'avif', bmp: 'bmp' };
      const mime = mimeMap[ext];
      if (!mime) return { ok: false };
      const buffer = await fs.promises.readFile(filePath);
      return { ok: true, dataUrl: `data:image/${mime};base64,${buffer.toString('base64')}` };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('settings:export', async (_event, json, suggestedName) => {
    try {
      const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
        title: 'Экспорт настроек Lume',
        defaultPath: path.join(app.getPath('documents'), suggestedName || 'lume-settings.json'),
        filters: [{ name: 'Настройки Lume (JSON)', extensions: ['json'] }],
      });
      if (canceled || !filePath) return { ok: false, canceled: true };
      await fs.promises.writeFile(filePath, String(json), 'utf8');
      return { ok: true, path: filePath };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('settings:import', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        title: 'Импорт настроек Lume',
        properties: ['openFile'],
        filters: [{ name: 'Настройки Lume (JSON)', extensions: ['json'] }],
      });
      if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
      const raw = await fs.promises.readFile(filePaths[0], 'utf8');
      let data;
      try { data = JSON.parse(raw); } catch { return { ok: false, error: 'Файл не похож на JSON с настройками.' }; }
      return { ok: true, data, path: filePaths[0] };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });

  ipcMain.handle('downloads:open', async (_event, filePath) => {
    if (typeof filePath !== 'string' || !filePath) return { ok: false, error: 'Файл не найден' };
    // Открывать можно только файл из текущей папки загрузок: renderer не должен
    // иметь возможность запустить произвольный файл через shell.openPath.
    if (!isPathInsideDir(filePath, downloadsDir())) return { ok: false, error: 'Открыть можно только файл из папки загрузок' };
    let stat;
    try { stat = fs.statSync(filePath); } catch { return { ok: false, error: 'Файл не найден' }; }
    if (!stat.isFile()) return { ok: false, error: 'Файл не найден' };
    const error = await shell.openPath(filePath);
    return error ? { ok: false, error } : { ok: true };
  });
  ipcMain.handle('downloads:show', (_event, filePath) => {
    try {
      if (typeof filePath === 'string' && filePath && isPathInsideDir(filePath, downloadsDir()) && fs.existsSync(filePath)) {
        shell.showItemInFolder(filePath);
      } else {
        shell.openPath(downloadsDir());
      }
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });
  ipcMain.on('downloads:cancel', (_event, id) => { downloadItemAction(id, 'cancel'); });
  ipcMain.on('downloads:pause', (_event, id) => { downloadItemAction(id, 'pause'); });
  ipcMain.on('downloads:resume', (_event, id) => { downloadItemAction(id, 'resume'); });
  ipcMain.handle('downloads:pick-dir', async (event) => {
    try {
      const parent = targetWindow(event.sender) || mainWindow || undefined;
      const options = {
        title: 'Куда сохранять загруженные файлы',
        buttonLabel: 'Выбрать папку',
        defaultPath: downloadsDir(),
        properties: ['openDirectory', 'createDirectory'],
      };
      const { canceled, filePaths } = parent
        ? await dialog.showOpenDialog(parent, options)
        : await dialog.showOpenDialog(options);
      if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
      return { ok: true, dir: path.resolve(filePaths[0]) };
    } catch (error) {
      return { ok: false, error: error.message || 'Не удалось выбрать папку.' };
    }
  });
  ipcMain.handle('downloads:open-folder', async () => {
    try {
      const dir = downloadsDir();
      await fs.promises.mkdir(dir, { recursive: true });
      const error = await shell.openPath(dir);
      return error ? { ok: false, error } : { ok: true };
    } catch (error) {
      return { ok: false, error: error.message };
    }
  });
  ipcMain.handle('downloads:dir-info', () => ({
    ok: true,
    dir: downloadsDir(),
    defaultDir: defaultDownloadsDir(),
    custom: !!downloadsDirCache,
  }));

  ipcMain.handle('bookmarks:import', async (event, existing) => {
    const denied = privateDenied(event, 'Закладки недоступны в приватном окне');
    if (denied) return { ok: false, error: denied.error };
    const win = targetWindow(event.sender);
    try {
      const chosen = await chooseOpenFile(win, {
        title: 'Импорт закладок',
        filters: [
          { name: 'Закладки (HTML, JSON)', extensions: ['html', 'htm', 'json'] },
          { name: 'HTML-файл закладок (Chrome, Edge, Firefox)', extensions: ['html', 'htm'] },
          { name: 'JSON', extensions: ['json'] },
          // Файл Chrome Bookmarks лежит в профиле без расширения — без этого фильтра его не выбрать.
          { name: 'Все файлы', extensions: ['*'] },
        ],
      });
      if (chosen.canceled) return { ok: false, canceled: true };
      const filePath = chosen.filePaths[0];
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile() || stat.size > 25 * 1024 * 1024) return { ok: false, error: 'Файл закладок пуст или больше 25 МБ' };
      const content = await fs.promises.readFile(filePath, 'utf8');
      const parsed = bookmarkFiles.parseBookmarkFile(content);
      if (!parsed.ok) return { ok: false, error: parsed.error };
      const merged = bookmarkFiles.mergeBookmarks(Array.isArray(existing) ? existing : [], parsed.bookmarks);
      return { ok: true, bookmarks: merged.bookmarks, added: merged.added, skipped: merged.skipped, total: parsed.bookmarks.length, format: parsed.format, path: filePath };
    } catch (error) {
      return { ok: false, error: `Не удалось импортировать закладки: ${(error && error.message) || error}` };
    }
  });

  ipcMain.handle('bookmarks:export', async (event, payload) => {
    const denied = privateDenied(event, 'Закладки недоступны в приватном окне');
    if (denied) return { ok: false, error: denied.error };
    const win = targetWindow(event.sender);
    try {
      const format = payload && payload.format === 'json' ? 'json' : 'html';
      const isJson = format === 'json';
      const bookmarks = bookmarkFiles.sanitizeBookmarkList(payload && payload.bookmarks);
      const chosen = await chooseSaveFile(win, {
        title: isJson ? 'Экспорт закладок в JSON' : 'Экспорт закладок в HTML',
        defaultName: `Lume-закладки-${timestampForFile().slice(0, 10)}.${isJson ? 'json' : 'html'}`,
        filters: [isJson ? { name: 'JSON', extensions: ['json'] } : { name: 'HTML-файл закладок', extensions: ['html', 'htm'] }],
      });
      if (chosen.canceled) return { ok: false, canceled: true };
      let filePath = chosen.filePath;
      if (isJson && !/\.json$/i.test(filePath)) filePath += '.json';
      if (!isJson && !/\.html?$/i.test(filePath)) filePath += '.html';
      const content = bookmarkFiles.serializeBookmarkFile(bookmarks, format);
      await fs.promises.writeFile(filePath, content, 'utf8');
      return { ok: true, path: filePath, count: bookmarks.length, format };
    } catch (error) {
      return { ok: false, error: `Не удалось экспортировать закладки: ${(error && error.message) || error}` };
    }
  });

  // Импорт истории из других браузеров: CSV/JSON с полями url, title, visitedAt.
  ipcMain.handle('history:import', async (event, existing) => {
    const denied = privateDenied(event, 'История недоступна в приватном окне');
    if (denied) return { ok: false, error: denied.error };
    const win = targetWindow(event.sender);
    try {
      const chosen = await chooseOpenFile(win, {
        title: 'Импорт истории',
        filters: [
          { name: 'История (CSV, JSON)', extensions: ['csv', 'json', 'txt'] },
          { name: 'Все файлы', extensions: ['*'] },
        ],
      });
      if (chosen.canceled) return { ok: false, canceled: true };
      const filePath = chosen.filePaths[0];
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile() || stat.size > 25 * 1024 * 1024) return { ok: false, error: 'Файл истории пуст или больше 25 МБ' };
      const content = await fs.promises.readFile(filePath, 'utf8');
      const parsed = importers.parseHistoryFile(content);
      if (parsed.error) return { ok: false, error: parsed.error };
      const merged = importers.mergeHistory(Array.isArray(existing) ? existing : [], parsed.entries);
      return { ok: true, history: merged.history, added: merged.added, skipped: parsed.skipped + merged.skipped, total: parsed.entries.length, format: /\.[a-z]+$/i.test(filePath) ? path.extname(filePath).slice(1).toLowerCase() : '', path: filePath };
    } catch (error) {
      return { ok: false, error: `Не удалось импортировать историю: ${(error && error.message) || error}` };
    }
  });

  // Импорт паролей из CSV Chrome / Edge / Яндекс Браузера / Firefox.
  ipcMain.handle('passwords:import', async (event) => {
    const denied = privateDenied(event, 'Пароли недоступны в приватном окне');
    if (denied) return { ok: false, error: denied.error };
    const win = targetWindow(event.sender);
    try {
      const chosen = await chooseOpenFile(win, {
        title: 'Импорт паролей',
        filters: [
          { name: 'Пароли (CSV)', extensions: ['csv', 'txt'] },
          { name: 'Все файлы', extensions: ['*'] },
        ],
      });
      if (chosen.canceled) return { ok: false, canceled: true };
      const filePath = chosen.filePaths[0];
      const stat = await fs.promises.stat(filePath);
      if (!stat.isFile() || stat.size > 25 * 1024 * 1024) return { ok: false, error: 'Файл паролей пуст или больше 25 МБ' };
      const content = await fs.promises.readFile(filePath, 'utf8');
      const parsed = importers.parsePasswordFile(content);
      if (parsed.error) return { ok: false, error: parsed.error };
      if (!parsed.entries.length) return { ok: false, error: 'В файле не найдено ни одного пароля (нужны колонки url, username, password)' };
      return { ok: true, entries: parsed.entries, skipped: parsed.skipped, total: parsed.entries.length, path: filePath };
    } catch (error) {
      return { ok: false, error: `Не удалось импортировать пароли: ${(error && error.message) || error}` };
    }
  });

  // Открытие локальных файлов (Ctrl+O): диалог выбора и file://-адреса для вкладок.
  ipcMain.handle('files:open-dialog', async (event) => {
    const win = targetWindow(event.sender);
    try {
      const chosen = await chooseOpenFiles(win, {
        title: 'Открыть файл',
        filters: [
          { name: 'Веб-страницы (HTML, MHTML)', extensions: ['html', 'htm', 'xhtml', 'mht', 'mhtml'] },
          { name: 'Все файлы', extensions: ['*'] },
        ],
      });
      if (chosen.canceled) return { ok: false, canceled: true };
      const urls = [];
      for (const filePath of chosen.filePaths.slice(0, 12)) {
        try {
          const url = pathToFileURL(path.resolve(filePath)).href;
          if (!urls.includes(url)) urls.push(url);
        } catch { /* ignore */ }
      }
      return { ok: true, urls };
    } catch (error) {
      return { ok: false, error: `Не удалось открыть файл: ${(error && error.message) || error}` };
    }
  });

  ipcMain.handle('page:screenshot', async (event, payload) => {
    const { win, guest } = guestForSender(event.sender, payload && payload.webContentsId);
    if (!guest) return { ok: false, error: 'Активная страница не найдена' };
    return takePageScreenshot(win, guest, payload && payload.mode === 'full' ? 'full' : 'visible');
  });

  ipcMain.handle('page:save', async (event, payload) => {
    const { win, guest } = guestForSender(event.sender, payload && payload.webContentsId);
    if (!guest) return { ok: false, error: 'Активная страница не найдена' };
    return savePageArchive(win, guest);
  });

  ipcMain.handle('app:info', () => {
    const totalMemGB = Math.round((os.totalmem() / (1024 ** 3)) * 10) / 10;
    const cpuCount = os.cpus().length;
    return {
      name: APP_NAME,
      version: app.getVersion(),
      electron: process.versions.electron,
      chrome: process.versions.chrome,
      node: process.versions.node,
      v8: process.versions.v8,
      platform: process.platform,
      cpuCount,
      totalMemGB,
      // Свежая установка на слабом ПК сразу включает «Лёгкий режим».
      lowEnd: cpuCount <= 2 || totalMemGB < 4.5,
      userData: app.getPath('userData'),
      downloads: downloadsDir(),
      defaultDownloads: defaultDownloadsDir(),
      packaged: app.isPackaged,
      isWindows: process.platform === 'win32',
      launchedWith: {
        autostart: process.argv.includes('--autostart'),
        updated: process.argv.includes('--updated'),
        urls: [...startupLaunchUrls],
      },
    };
  });

  ipcMain.on('app:open-data-folder', () => {
    shell.openPath(app.getPath('userData'));
  });

  ipcMain.handle('app:open-external', async (_event, url) => {
    if (!/^https?:\/\//i.test(String(url || ''))) return { ok: false };
    try { await shell.openExternal(url); return { ok: true }; } catch { return { ok: false }; }
  });

  ipcMain.handle('extensions:list', () => ({ ok: true, extensions: extensionState() }));
  // Встроенный помощник Яндекс Музыки: настройка живёт в lume-state.json (settings.music.helper),
  // главный процесс держит её актуальной для webRequest и сообщает веб-вкладкам.
  ipcMain.handle('music-helper:info', () => ({ ok: true, enabled: isMusicHelperEnabled() }));
  ipcMain.on('music-helper:configure', (_event, payload) => applyMusicHelperConfig(payload));
  ipcMain.handle('extensions:pick', () => pickExtensionFolder());
  ipcMain.handle('extensions:add', (_event, dir) => addExtension(dir));
  ipcMain.handle('extensions:set-enabled', (_event, dir, enabled) => setExtensionEnabled(dir, !!enabled));
  ipcMain.handle('extensions:remove', (_event, dir) => removeExtensionRecord(dir));
  ipcMain.handle('extensions:reload', (_event, dir) => reloadExtensionRecord(dir));
  ipcMain.handle('extensions:open-page', (_event, dir, kind) => openExtensionWindow(dir, kind === 'popup' ? 'popup' : 'options'));
  ipcMain.handle('extensions:show-folder', (_event, dir) => showExtensionFolder(dir));
  ipcMain.handle('extensions:install-store', (_event, input) => installStoreExtension(input));
  ipcMain.handle('radio:mini-state', (event) => {
    const win = radioWindowFor(event);
    return { mini: !!(win && win.__lumeRadioMini) };
  });
  ipcMain.on('radio:set-mini', (event, flag) => {
    const win = radioWindowFor(event);
    if (win) setRadioMini(win, flag);
  });

  ipcMain.handle('permissions:list', () => ({ ok: true, grants: permissionGrantsList() }));
  ipcMain.handle('permissions:forget', (_event, key) => {
    forgetPermission(key);
    return { ok: true, grants: permissionGrantsList() };
  });
  ipcMain.handle('permissions:reset', () => {
    resetPermissions();
    return { ok: true, grants: [] };
  });

  ipcMain.on('adblock:configure', (_event, payload) => applyAdblockConfig(payload));
  ipcMain.handle('adblock:info', () => adblock.getFilterInfo());

  ipcMain.handle('suggest:query', (event, payload) => {
    // В приватном окне интернет-подсказки отключены: наружу не уходит даже запрос.
    if (isPrivateSender(event.sender)) {
      return { ok: true, engine: '', query: '', suggestions: [], private: true };
    }
    const engine = payload && typeof payload.engine === 'string' ? payload.engine : '';
    const query = payload && typeof payload.query === 'string' ? payload.query : '';
    return getSuggester().query(engine, query);
  });

  ipcMain.handle('vault:status', (event) => vaultDenied(event) || getVaultStore().status());
  ipcMain.handle('vault:setup', async (event, password) => vaultDenied(event) || getVaultStore().setup(password));
  ipcMain.handle('vault:unlock', async (event, password) => vaultDenied(event) || getVaultStore().unlock(password));
  ipcMain.handle('vault:list', (event) => vaultDenied(event) || getVaultStore().list());
  ipcMain.handle('vault:lock', (event) => {
    const denied = vaultDenied(event);
    if (denied) return denied;
    const locked = getVaultStore().lock();
    if (locked) {
      clearVaultClipboard();
      sendToRenderer('vault:locked', {});
    }
    return { ok: true };
  });
  ipcMain.handle('vault:save', async (event, entries) => vaultDenied(event) || getVaultStore().save(entries));
  ipcMain.handle('vault:change-password', async (event, currentPassword, newPassword) => vaultDenied(event) || getVaultStore().changePassword(currentPassword, newPassword));
  ipcMain.handle('vault:destroy', (event, confirm) => {
    const denied = vaultDenied(event);
    if (denied) return denied;
    if (confirm !== true) return { ok: false, error: 'Удаление хранилища не подтверждено.' };
    const result = getVaultStore().destroy();
    if (result.ok) clearVaultClipboard();
    return result;
  });
  ipcMain.handle('vault:copy', (event, text) => {
    const denied = vaultDenied(event);
    if (denied) return denied;
    const result = copyVaultText(text);
    if (result.ok && vaultStore) vaultStore.touch();
    return result;
  });
  ipcMain.handle('vault:totp', (event, secret) => {
    const denied = vaultDenied(event);
    if (denied) return denied;
    const store = getVaultStore();
    if (!store.isUnlocked()) return { ok: false, locked: true, error: 'Хранилище заблокировано.' };
    store.touch();
    const result = generateTotp(secret);
    if (!result) return { ok: false, error: 'Неверный секрет 2FA: нужен ключ base32.' };
    return { ok: true, ...result };
  });
  ipcMain.on('lume:webview-identity', (event) => {
    event.returnValue = { googleAuthIdentity: getGoogleAuthIdentity() };
  });

  ipcMain.on('vault:touch', (event) => {
    if (isPrivateSender(event.sender)) return;
    if (vaultStore) vaultStore.touch();
  });

  ipcMain.handle('byedpi:status', () => getByedpiManager().getStatus());
  ipcMain.handle('byedpi:start', () => startBypass('byedpi'));
  ipcMain.handle('byedpi:stop', () => stopBypass('byedpi'));
  ipcMain.handle('tor:status', () => getTorManager().getStatus());
  ipcMain.handle('tor:start', () => startBypass('tor'));
  ipcMain.handle('tor:stop', () => stopBypass('tor'));
  ipcMain.handle('vpn:status', () => getVpnManager().getStatus());
  ipcMain.handle('vpn:start', (_event, profile) => startVpn(profile));
  ipcMain.handle('vpn:stop', () => stopVpn());
  ipcMain.handle('vpn:parse-link', (_event, link) => {
    try { return { ok: true, profile: parseProfileLink(link) }; }
    catch (error) { return { ok: false, error: (error && error.message) || 'Не удалось разобрать ссылку' }; }
  });
  ipcMain.handle('vpn:parse-subscription', (_event, text) => {
    try {
      const { profiles, errors, skipped } = parseSubscriptionText(text);
      return { ok: true, profiles, errors: errors || [], skipped: skipped || 0 };
    } catch (error) { return { ok: false, error: (error && error.message) || 'Не удалось разобрать подписку', profiles: [] }; }
  });
  // Подписка скачивается здесь, в главном процессе: у окна Lume строгий CSP
  // (connect-src 'self'), поэтому обычный fetch() из renderer на внешний домен
  // подписки всегда блокируется молча. net.fetch здесь идёт в обход CSP страницы.
  ipcMain.handle('vpn:fetch-subscription', async (_event, url) => {
    const raw = String(url || '').trim();
    if (!/^https?:\/\//i.test(raw)) return { ok: false, error: 'Ожидалась ссылка подписки (http/https)' };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await net.fetch(raw, { method: 'GET', redirect: 'follow', signal: controller.signal });
      if (!res.ok) return { ok: false, error: `Не удалось загрузить подписку (HTTP ${res.status})` };
      const text = await res.text();
      if (text.length > 5 * 1024 * 1024) return { ok: false, error: 'Подписка слишком большая' };
      return { ok: true, text };
    } catch (error) {
      const message = error && error.name === 'AbortError'
        ? 'Подписка не ответила вовремя — проверьте подключение'
        : (error && error.message) || 'Не удалось загрузить подписку';
      return { ok: false, error: message };
    } finally {
      clearTimeout(timer);
    }
  });

  // Встроенный переводчик: текст переводится в главном процессе (без CORS).
  ipcMain.handle('translate:text', async (_event, payload) => {
    try {
      const src = payload && typeof payload === 'object' ? payload : {};
      const to = typeof src.to === 'string' && translatorLib.LANG_LABELS[src.to] ? src.to : 'ru';
      const from = typeof src.from === 'string' && src.from ? src.from : 'auto';
      if (Array.isArray(src.texts)) {
        const texts = src.texts.slice(0, 1500).map((t) => String(t == null ? '' : t).slice(0, 20000));
        const out = await getTranslator().translateTexts(texts, { from, to });
        return { ok: true, translations: out.translations, detected: out.detected || '' };
      }
      const text = String(src.text == null ? '' : src.text).slice(0, 60000);
      const out = await getTranslator().translate(text, { from, to });
      return { ok: true, translations: [out.text], detected: out.detected || '' };
    } catch (error) {
      return { ok: false, error: (error && error.message) || 'Не удалось перевести текст' };
    }
  });

  ipcMain.handle('autostart:status', () => getAutostartManager().getStatus());
  ipcMain.handle('autostart:set', (event, enabled) => {
    const denied = privateDenied(event, 'Автозапуск недоступен в приватном окне');
    if (denied) return denied;
    const result = getAutostartManager().setEnabled(!!enabled);
    broadcastToRenderers('autostart:changed', result.status);
    return result;
  });

  ipcMain.handle('default-browser:status', () => getDefaultBrowserManager().getStatus());
  ipcMain.handle('default-browser:make-default', async (event) => {
    const denied = privateDenied(event, 'Настройка браузера по умолчанию недоступна в приватном окне');
    if (denied) return denied;
    const result = await getDefaultBrowserManager().makeDefault();
    broadcastToRenderers('default-browser:changed', (result && result.status) || getDefaultBrowserManager().getStatus());
    return result;
  });

  ipcMain.handle('updater:status', () => getUpdater().getStatus());
  ipcMain.handle('updater:check', async (event) => {
    const denied = privateDenied(event, 'Обновления недоступны в приватном окне');
    if (denied) return denied;
    return getUpdater().check();
  });
  ipcMain.handle('updater:download', async (event) => {
    const denied = privateDenied(event, 'Обновления недоступны в приватном окне');
    if (denied) return denied;
    return getUpdater().download();
  });
  ipcMain.handle('updater:cancel', (event) => {
    const denied = privateDenied(event, 'Обновления недоступны в приватном окне');
    if (denied) return denied;
    return getUpdater().cancelDownload();
  });
  ipcMain.handle('updater:install', async (event) => {
    const denied = privateDenied(event, 'Обновления недоступны в приватном окне');
    if (denied) return denied;
    const result = await getUpdater().install();
    if (result && result.ok) {
      // Установщик уже запущен отдельным процессом; закрываем Lume, чтобы он
      // заменил файлы и сам открыл обновлённый браузер с флагом --updated.
      setTimeout(() => { try { app.quit(); } catch { /* ignore */ } }, 450);
      result.quitting = true;
    }
    return result;
  });

  ipcMain.on('ui:context-menu-command', (event, action) => {
    if (!['undo', 'redo', 'cut', 'copy', 'paste', 'delete', 'selectAll'].includes(action)) return;
    const sender = event.sender;
    if (!sender || sender.isDestroyed()) return;
    const win = BrowserWindow.fromWebContents(sender);
    if (!win || win.isDestroyed() || (win !== mainWindow && win !== privateWindow)) return;
    try { sender[action](); } catch { /* команда недоступна для текущего поля */ }
  });
}

/* ------------------------------------------------------------------ */
/*  Запуск                                                             */
/* ------------------------------------------------------------------ */

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    const win = mainWindow && !mainWindow.isDestroyed()
      ? mainWindow
      : (privateWindow && !privateWindow.isDestroyed() ? privateWindow : null);
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    // Ссылка из другого приложения (Lume — браузер по умолчанию) открывается вкладкой.
    for (const url of extractLaunchUrls(argv)) sendToRenderer('webview:new-tab', { url }, win);
  });

  app.whenReady().then(async () => {
    // Настройки помощника музыки и очистки истории при выходе читаем из lume-state.json до старта сессий.
    restoreRuntimeSettingsFromStore();
    cleanupLegacySealedHelper();
    setupSession();
    syncBuiltinExtensions();
    // Дополнения загружаем до создания окна, чтобы их скрипты работали на первых же страницах.
    await loadEnabledExtensions().catch((error) => console.warn('[Lume] Ошибка загрузки дополнений:', error.message || error));
    registerIpc();
    createWindow();
    // Тумблеры обхода (ByeDPI / Tor) сохраняются между запусками: включаем сохранённые.
    autoStartSavedBypass();
    // Регистрируем Lume в списке браузеров Windows (HKCU), чтобы его можно было выбрать по умолчанию.
    if (app.isPackaged && process.platform === 'win32') {
      try { getDefaultBrowserManager().ensureRegistered(); } catch { /* ignore */ }
    }
    // Подчищаем прерванные загрузки и копию установщика от прошлого обновления.
    try { getUpdater().cleanupStale(); } catch { /* ignore */ }
    // Сразу после обновления установщик может быть ещё запущен и держать собственный файл
    // в %TEMP% (его удаление молча не удаётся), поэтому повторяем уборку через 15 секунд.
    const staleCleanupTimer = setTimeout(() => { try { getUpdater().cleanupStale(); } catch { /* ignore */ } }, 15000);
    if (staleCleanupTimer.unref) staleCleanupTimer.unref();
    // Фоновая проверка обновлений: не задерживает старт и молчит, если канал не настроен.
    if (app.isPackaged && process.env.LUME_UPDATE_AUTOCHECK !== '0') {
      const autoCheckTimer = setTimeout(() => {
        if (!mainWindow || mainWindow.isDestroyed()) return;
        const config = readUpdaterConfigSafe();
        if (config.feedUrl) getUpdater().check().catch(() => {});
      }, 9000);
      if (autoCheckTimer.unref) autoCheckTimer.unref();
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });

  app.on('before-quit', () => {
    // «Очищать историю при выходе»: чистим её в lume-state.json, пока окно ещё живо.
    try { clearHistoryOnExitNow(); } catch { /* ignore */ }
    if (byedpiManager) { try { byedpiManager.shutdownSync(); } catch { /* ignore */ } }
    if (torManager) { try { torManager.shutdownSync(); } catch { /* ignore */ } }
    if (vpnManager) { try { vpnManager.shutdownSync(); } catch { /* ignore */ } }
    if (vaultStore && vaultStore.lock()) clearVaultClipboard();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}
