/* Lume · автозапуск при входе в Windows.
   Использует штатный API Electron (setLoginItemSettings / getLoginItemSettings):
   запись создаётся в HKCU\Software\Microsoft\Windows\CurrentVersion\Run под
   именем AppUserModelId (com.lume.browser), поэтому её видно и можно отключить
   в «Параметры → Приложения → Автозагрузка». Никаких служб и задач планировщика. */
'use strict';

const AUTOSTART_ARG = '--autostart';
const APP_USER_MODEL_ID = 'com.lume.browser';

function normalizeLoginPath(value) {
  return String(value || '').trim().replace(/^"+|"+$/g, '').replace(/\//g, '\\').toLowerCase();
}

function normalizeLoginArg(value) {
  return String(value || '').trim().replace(/^"+|"+$/g, '');
}

function loginArgsFor({ packaged = true } = {}) {
  // В собранном приложении Lume.exe уже знает, где его ресурсы, — достаточно флага.
  // Из исходников автозапуск не поддерживается (см. createAutostartManager).
  return packaged ? [AUTOSTART_ARG] : [];
}

function sameLoginTarget(item, execPath, args) {
  if (!item || typeof item !== 'object') return false;
  if (normalizeLoginPath(item.path) !== normalizeLoginPath(execPath)) return false;
  const itemArgs = Array.isArray(item.args) ? item.args.map(normalizeLoginArg) : [];
  const wanted = Array.isArray(args) ? args.map(normalizeLoginArg) : [];
  return itemArgs.length === wanted.length && itemArgs.every((arg, index) => arg === wanted[index]);
}

function quoteIfNeeded(value) {
  const text = String(value || '');
  return /[\s"]/.test(text) ? `"${text.replace(/"/g, '\\"')}"` : text;
}

function createAutostartManager(options = {}) {
  const {
    app,
    platform = process.platform,
    execPath = process.execPath,
    packaged = true,
  } = options;

  const supported = platform === 'win32' && !!app;
  const path = String(execPath || '').replace(/^"+|"+$/g, '');
  const args = loginArgsFor({ packaged });
  const target = [path, ...args].map(quoteIfNeeded).join(' ');

  function baseStatus(overrides = {}) {
    return {
      supported: false,
      platform,
      packaged: !!packaged,
      enabled: false,
      blocked: false,
      registered: false,
      path,
      args: [...args],
      target,
      message: '',
      ...overrides,
    };
  }

  function getStatus() {
    if (!supported) {
      return baseStatus({ message: 'Автозапуск доступен только в Windows' });
    }
    if (!packaged) {
      return baseStatus({ message: 'Автозапуск доступен в собранной версии Lume — из EXE или установщика' });
    }
    let raw;
    try {
      raw = app.getLoginItemSettings({ path, args });
    } catch (error) {
      return baseStatus({ message: `Не удалось проверить автозапуск: ${(error && error.message) || error}` });
    }
    const items = raw && Array.isArray(raw.launchItems) ? raw.launchItems : [];
    // Электрон сравнивает openAtLogin с записью под именем AppUserModelId; launchItems
    // дополнительно показывают запись, даже если её выключили в «Автозагрузке» Windows.
    const mine = items.find((item) => sameLoginTarget(item, path, args));
    const registered = !!(raw && raw.openAtLogin) || !!mine;
    const willLaunch = mine ? mine.enabled !== false : !!(raw && raw.executableWillLaunchAtLogin);
    const enabled = registered && willLaunch;
    const blocked = registered && !willLaunch;
    let message = 'Автозапуск выключен';
    if (enabled) message = 'Lume запускается при входе в Windows';
    else if (blocked) message = 'Автозапуск отключён в параметрах Windows → Автозагрузка. Включите его здесь, чтобы вернуть';
    return baseStatus({ supported: true, enabled, blocked, registered, message });
  }

  function setEnabled(enabled) {
    const want = !!enabled;
    const before = getStatus();
    if (!before.supported) return { ok: false, error: before.message, status: before };
    if (before.enabled === want) return { ok: true, status: before };
    try {
      app.setLoginItemSettings({ openAtLogin: want, enabled: true, path, args });
    } catch (error) {
      const message = `Не удалось ${want ? 'включить' : 'выключить'} автозапуск: ${(error && error.message) || error}`;
      return { ok: false, error: message, status: getStatus() };
    }
    const status = getStatus();
    if (status.enabled !== want) {
      return {
        ok: false,
        error: want
          ? 'Windows не подтвердила автозапуск. Возможно, запись заблокирована политикой системы'
          : 'Windows не дала убрать Lume из автозагрузки',
        status,
      };
    }
    return { ok: true, status };
  }

  return { getStatus, setEnabled };
}

module.exports = {
  APP_USER_MODEL_ID,
  AUTOSTART_ARG,
  createAutostartManager,
  loginArgsFor,
  normalizeLoginPath,
  sameLoginTarget,
};
