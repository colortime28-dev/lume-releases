/* Lume · браузер по умолчанию в Windows.
   Регистрирует Lume как кандидата в «Параметры → Приложения → Приложения по умолчанию»:
   HKCU\Software\Clients\StartMenuInternet\Lume\Capabilities со связями http/https,
   запись в HKCU\Software\RegisteredApplications и ProgID LumeURL в HKCU\Software\Classes.
   Windows 10/11 не разрешает программе молча сменить браузер по умолчанию, поэтому
   после регистрации открываются системные параметры, где пользователь выбирает Lume.
   Модуль не зависит от Electron и умеет работать с тестовой веткой реестра. */
'use strict';

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');

const APP_NAME = 'Lume';
const PROG_ID = 'LumeURL';
const APP_DESCRIPTION = 'Lume — маленький красивый браузер';

const BROWSER_NAMES = [
  [/^LumeURL$/i, 'Lume'],
  [/^MSEdgeHTM|^MSEdgeDHTML/i, 'Microsoft Edge'],
  [/^ChromeHTML/i, 'Google Chrome'],
  [/^FirefoxURL/i, 'Mozilla Firefox'],
  [/^OperaStable|^OperaHTML/i, 'Opera'],
  [/^BraveHTML/i, 'Brave'],
  [/^VivaldiHTM/i, 'Vivaldi'],
  [/^Yandex/i, 'Яндекс Браузер'],
  [/^ChromiumHTM/i, 'Chromium'],
  [/^TorHTML/i, 'Tor Browser'],
  [/^Waterfox/i, 'Waterfox'],
  [/^LibreWolf/i, 'LibreWolf'],
];

function browserNameForProgId(progId) {
  const id = String(progId || '').trim();
  if (!id) return 'не определён';
  for (const [pattern, name] of BROWSER_NAMES) {
    if (pattern.test(id)) return name;
  }
  return id;
}

function runReg(args) {
  return execFileSync('reg.exe', args, { windowsHide: true, encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] });
}

/* reg.exe печатает значения столбцами через 4 пробела:
       (Default)    REG_SZ    "C:\lume\Lume.exe" "%1"
       ProgId    REG_SZ    MSEdgeHTM
   Возвращает данные значения или null, если значения нет. */
function parseRegValue(output, wantedName) {
  const wanted = String(wantedName || '').toLowerCase();
  const lines = String(output || '').split(/\r?\n/);
  for (const line of lines) {
    const match = /^\s+(.+?)\s{2,}(REG_[A-Z0-9_]+)(?:\s{2,}(.*))?\s*$/.exec(line);
    if (!match) continue;
    const rawName = match[1].trim();
    // На русской Windows значение по умолчанию называется «(по умолчанию)», на английской — «(Default)».
    const name = /^\(.*\)$/.test(rawName) ? '' : rawName;
    if (name.toLowerCase() !== wanted) continue;
    return match[3] !== undefined ? match[3].trim() : '';
  }
  return null;
}

function regAdd(run, key, name, value) {
  const args = ['add', key];
  if (name === null || name === undefined) args.push('/ve');
  else args.push('/v', String(name));
  args.push('/t', 'REG_SZ', '/d', String(value), '/f');
  run(args);
}

function regQuery(run, key, name) {
  try {
    const args = ['query', key];
    if (name === null || name === undefined) args.push('/ve');
    else args.push('/v', String(name));
    return parseRegValue(run(args), name === null || name === undefined ? '' : name);
  } catch {
    return null;
  }
}

/* Достаёт ссылки http/https из аргументов командной строки: так Windows запускает
   браузер по умолчанию («Lume.exe "https://…"»), в том числе вторым экземпляром. */
function extractLaunchUrls(argv) {
  const out = [];
  const list = Array.isArray(argv) ? argv.slice(1) : [];
  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const value = raw.trim().replace(/^"+|"+$/g, '');
    if (!value || value.startsWith('-')) continue;
    if (!/^https?:\/\//i.test(value)) continue;
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      if (!out.includes(url.href)) out.push(url.href);
    } catch { /* не ссылка */ }
  }
  return out.slice(0, 12);
}

function createDefaultBrowserManager(options = {}) {
  const {
    platform = process.platform,
    packaged = true,
    execPath = process.execPath,
    registryBase = 'HKCU\\Software',
    settingsUrl = 'ms-settings:defaultapps',
    openSettings = null,
    noOpenSettings = false,
    runRegImpl = runReg,
    readDefaultProgId = null,
  } = options;

  const base = String(registryBase || 'HKCU\\Software').replace(/\\+$/, '');
  const clientsKey = `${base}\\Clients\\StartMenuInternet\\${APP_NAME}`;
  const capabilitiesKey = `${clientsKey}\\Capabilities`;
  const urlAssocKey = `${capabilitiesKey}\\URLAssociations`;
  const registeredKey = `${base}\\RegisteredApplications`;
  const classesKey = `${base}\\Classes`;
  const progIdKey = `${classesKey}\\${PROG_ID}`;
  const exe = String(execPath || '').replace(/^"+|"+$/g, '');
  const exeQuoted = `"${exe}"`;
  const openCommand = `${exeQuoted} "%1"`;
  const iconPath = `${exeQuoted},0`;
  const relativeCapabilities = capabilitiesKey.replace(/^HKCU\\/i, '');
  // Хеш пути к exe (ASCII) — по нему проверяем, что регистрация актуальна:
  // команду открытия читать обратно из reg.exe нельзя, его вывод в OEM-кодировке
  // портит не-ASCII пути (например, с кириллицей).
  const exeHash = crypto.createHash('sha256').update(exe.toLowerCase()).digest('hex');
  const supported = platform === 'win32' && !!exe;

  function userChoiceKey(protocol) {
    return `HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\${protocol}\\UserChoice`;
  }

  function readUserChoice(protocol) {
    return regQuery(runRegImpl, userChoiceKey(protocol), 'ProgId');
  }

  function currentProgId() {
    if (typeof readDefaultProgId === 'function') return String(readDefaultProgId() || '');
    return String(readUserChoice('http') || readUserChoice('https') || '');
  }

  function isRegistered() {
    if (!supported) return false;
    const registered = regQuery(runRegImpl, registeredKey, APP_NAME);
    if (!registered || registered.replace(/\\+$/, '').toLowerCase() !== relativeCapabilities.toLowerCase()) return false;
    const hash = regQuery(runRegImpl, capabilitiesKey, 'LumeExeHash');
    if (!hash || hash.trim().toLowerCase() !== exeHash) return false;
    return !!regQuery(runRegImpl, `${progIdKey}\\shell\\open\\command`, null);
  }

  function register() {
    if (!supported) throw new Error('Регистрация браузером доступна только в Windows');
    regAdd(runRegImpl, clientsKey, null, APP_NAME);
    regAdd(runRegImpl, clientsKey, 'DisplayName', APP_NAME);
    regAdd(runRegImpl, clientsKey, 'Icon', iconPath);
    regAdd(runRegImpl, `${clientsKey}\\DefaultIcon`, null, iconPath);
    regAdd(runRegImpl, `${clientsKey}\\shell\\open\\command`, null, exeQuoted);
    regAdd(runRegImpl, capabilitiesKey, 'ApplicationName', APP_NAME);
    regAdd(runRegImpl, capabilitiesKey, 'ApplicationDescription', APP_DESCRIPTION);
    regAdd(runRegImpl, capabilitiesKey, 'ApplicationIcon', iconPath);
    regAdd(runRegImpl, capabilitiesKey, 'LumeExeHash', exeHash);
    regAdd(runRegImpl, urlAssocKey, 'http', PROG_ID);
    regAdd(runRegImpl, urlAssocKey, 'https', PROG_ID);
    regAdd(runRegImpl, registeredKey, APP_NAME, relativeCapabilities);
    regAdd(runRegImpl, progIdKey, null, `${APP_NAME} URL`);
    regAdd(runRegImpl, progIdKey, 'URL Protocol', '');
    regAdd(runRegImpl, `${progIdKey}\\DefaultIcon`, null, iconPath);
    regAdd(runRegImpl, `${progIdKey}\\shell\\open\\command`, null, openCommand);
  }

  function getStatus() {
    const status = {
      supported,
      packaged: !!packaged,
      platform,
      exePath: exe,
      isDefault: false,
      currentName: 'не определён',
      currentProgId: '',
      registered: false,
      message: '',
    };
    if (!supported) {
      status.message = 'Браузер по умолчанию доступен только в Windows';
      return status;
    }
    let progId = '';
    try { progId = currentProgId(); } catch { progId = ''; }
    status.currentProgId = progId;
    status.isDefault = progId.toLowerCase() === PROG_ID.toLowerCase();
    status.currentName = status.isDefault ? APP_NAME : browserNameForProgId(progId);
    try { status.registered = isRegistered(); } catch { status.registered = false; }
    if (!packaged) {
      status.message = 'Браузер по умолчанию доступен в собранной версии Lume — из EXE или установщика';
      return status;
    }
    if (status.isDefault) {
      status.message = 'Lume — браузер по умолчанию в Windows';
    } else if (progId) {
      status.message = `Сейчас по умолчанию: ${status.currentName}. Нажмите «Сделать по умолчанию» — откроются параметры Windows, выберите там Lume.`;
    } else {
      status.message = 'Браузер по умолчанию не определён. Нажмите «Сделать по умолчанию» — откроются параметры Windows, выберите там Lume.';
    }
    return status;
  }

  // Регистрирует Lume при запуске собранной версии, чтобы он появился в списке браузеров
  // в параметрах Windows. Если запись уже актуальна, реестр не трогаем.
  function ensureRegistered() {
    if (!supported || !packaged) return false;
    try {
      if (isRegistered()) return true;
      register();
      return true;
    } catch {
      return false;
    }
  }

  async function makeDefault() {
    const before = getStatus();
    if (!before.supported) return { ok: false, error: before.message, status: before };
    if (!before.packaged) return { ok: false, error: before.message, status: before };
    if (before.isDefault) return { ok: true, already: true, opened: false, status: before };
    try {
      register();
    } catch (error) {
      return { ok: false, error: `Не удалось зарегистрировать Lume в Windows: ${(error && error.message) || error}`, status: getStatus() };
    }
    let opened = false;
    let warning = '';
    if (!noOpenSettings && typeof openSettings === 'function') {
      try {
        await openSettings(settingsUrl);
        opened = true;
      } catch (error) {
        warning = `Не удалось открыть параметры Windows: ${(error && error.message) || error}`;
      }
    }
    const status = getStatus();
    return warning ? { ok: true, opened: false, warning, status } : { ok: true, opened, status };
  }

  return { getStatus, register, ensureRegistered, makeDefault, isRegistered };
}

module.exports = {
  APP_NAME,
  PROG_ID,
  browserNameForProgId,
  extractLaunchUrls,
  parseRegValue,
  createDefaultBrowserManager,
};
