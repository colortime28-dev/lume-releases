/* Lume · обход блокировок только для Lume: локальный SOCKS5-прокси ByeDPI (ciadpi).
   ciadpi слушает 127.0.0.1:<случайный порт> и выполняет DPI-обход только для
   соединений, которые приходят через него. Lume направляет в этот прокси только
   свои сессии (persist:lume и lume-private) через session.setProxy; остальные
   программы на компьютере обход не затрагивает. Права администратора и драйвер
   не нужны.
   Модуль не зависит от Electron: spawn, проверка порта и применение прокси
   передаются параметрами, поэтому его можно проверять без сети и бинарника. */
'use strict';

const nodeFs = require('node:fs');
const nodePath = require('node:path');
const nodeNet = require('node:net');
const { spawn: nodeSpawn } = require('node:child_process');

// Стратегия по умолчанию (ByeDPI/ByeByeDPI, декабрь 2026): многократный split + disorder
// (позиции 1, 3, 6, 9, 12, 15, 20, 30 со смещением SNI) + UDP-фейк, но только для доменов
// YouTube и сервисов Google Video (список в -H). Остальные сайты проходят через локальный
// прокси без изменения запросов. На Ростелекоме (Ярославль) прежняя стратегия
// '--disorder 3+s --mod-http=h,d --auto=torst --tlsrec 1+s' давала таймаут на YouTube
// (блокировка по SNI), а эта открывает youtube.com, youtu.be, i.ytimg.com, googlevideo.com
// и youtubei.googleapis.com за 0,3–1,3 с, не ломая google.com, ya.ru и другие сайты.
const BYPASS_HOSTS = 'youtube.com youtu.be ytimg.com ggpht.com googlevideo.com googleusercontent.com googleapis.com gstatic.com youtube-nocookie.com';
// Список доменов ByeDPI — нужен и PAC-скрипту (когда Tor и ByeDPI включены вместе).
const BYPASS_HOST_LIST = BYPASS_HOSTS.split(' ');
const DEFAULT_ARGS = [`-H:${BYPASS_HOSTS}`, '-d1', '-s1+s', '-s3+s', '-s6+s', '-s9+s', '-s12+s', '-s15+s', '-s20+s', '-s30+s', '-a1'];

function createPortAllocator(netImpl = nodeNet) {
  return () => new Promise((resolve, reject) => {
    const srv = netImpl.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

function probePort(port, { host = '127.0.0.1', timeoutMs = 500, netImpl = nodeNet } = {}) {
  return new Promise((resolve) => {
    const socket = netImpl.connect({ host, port });
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      try { socket.destroy(); } catch { /* ignore */ }
      resolve(ok);
    };
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.setTimeout(timeoutMs, () => done(false));
  });
}

const defaultDelay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createByedpiManager(options = {}) {
  const {
    exePath = '',
    args = DEFAULT_ARGS,
    platform = process.platform,
    spawnImpl = nodeSpawn,
    applyProxy = async () => {},
    allocatePort = createPortAllocator(),
    probePortImpl = (port) => probePort(port),
    fsImpl = nodeFs,
    now = () => Date.now(),
    delay = defaultDelay,
    readyTimeoutMs = 8000,
    stopTimeoutMs = 3000,
    onChanged = () => {},
  } = options;

  let state = 'off'; // off | starting | on | stopping | error
  let busy = false;
  let child = null;
  let port = 0;
  let startedAt = 0;
  let lastError = '';
  let exitWaiters = [];
  let notifyQueued = false;

  function emit() {
    if (notifyQueued) return;
    notifyQueued = true;
    setTimeout(() => { notifyQueued = false; try { onChanged(); } catch { /* ignore */ } }, 0);
  }

  function isAvailable() {
    if (platform !== 'win32') return false;
    if (!exePath) return false;
    try { return fsImpl.existsSync(exePath); } catch { return false; }
  }

  function publicStatus() {
    const available = isAvailable();
    let message = 'Выключен — трафик Lume идёт напрямую';
    if (platform !== 'win32') message = 'Локальный обход доступен только в Windows';
    else if (!available) message = 'Компонент локального обхода не найден в сборке (byedpi/ciadpi.exe)';
    else if (state === 'starting') message = 'Запуск локального прокси…';
    else if (state === 'on') message = `Включён · локальный прокси 127.0.0.1:${port} (только Lume)`;
    else if (state === 'stopping') message = 'Остановка…';
    else if (state === 'error') message = lastError || 'Локальный прокси завершился с ошибкой';
    return {
      supported: platform === 'win32',
      available,
      state,
      enabled: state === 'on' || state === 'starting',
      busy,
      port: state === 'on' ? port : 0,
      pid: child && child.pid ? child.pid : 0,
      startedAt: state === 'on' ? startedAt : 0,
      message,
      error: state === 'error' ? message : '',
    };
  }

  function notifyExited() {
    const list = exitWaiters;
    exitWaiters = [];
    for (const resolve of list) { try { resolve(); } catch { /* ignore */ } }
  }

  function attachChild(proc) {
    child = proc;
    if (proc && typeof proc.once === 'function') {
      proc.once('exit', () => {
        if (child === proc) child = null;
        notifyExited();
        if (state === 'on') {
          // Прокси упал сам — возвращаем сессии Lume в прямой режим.
          state = 'error';
          lastError = 'Локальный прокси неожиданно завершился';
          port = 0;
          Promise.resolve().then(() => applyProxy(false, 0)).catch(() => {}).then(() => emit());
        }
      });
      proc.once('error', () => { /* ошибка запуска обрабатывается в start() по отсутствию порта */ });
    }
  }

  async function waitForExit(timeoutMs) {
    if (!child) return true;
    const proc = child;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      exitWaiters.push(() => { clearTimeout(timer); resolve(); });
      try { if (proc.exitCode !== null && proc.exitCode !== undefined) { clearTimeout(timer); resolve(); } } catch { /* ignore */ }
    });
    return !child;
  }

  async function start() {
    if (!isAvailable()) return { ok: false, error: publicStatus().message, status: publicStatus() };
    if (busy) return { ok: false, error: 'Операция с локальным обходом уже выполняется', status: publicStatus() };
    if (state === 'on') return { ok: true, status: publicStatus() };
    busy = true;
    lastError = '';
    state = 'starting';
    emit();
    let proc = null;
    try {
      port = await allocatePort();
      const fullArgs = ['-i', '127.0.0.1', '-p', String(port), ...args];
      proc = spawnImpl(exePath, fullArgs, { windowsHide: true, stdio: 'ignore' });
      attachChild(proc);
      const deadline = now() + readyTimeoutMs;
      let ready = false;
      while (now() < deadline) {
        if (!child) break;
        if (await probePortImpl(port)) { ready = true; break; }
        await delay(120);
      }
      if (!ready || !child) {
        try { if (proc) proc.kill(); } catch { /* ignore */ }
        await waitForExit(1500);
        state = 'error';
        lastError = 'Локальный прокси не запустился (порт не открылся)';
        port = 0;
        busy = false;
        emit();
        return { ok: false, error: lastError, status: publicStatus() };
      }
      await applyProxy(true, port);
      state = 'on';
      startedAt = now();
      busy = false;
      emit();
      return { ok: true, status: publicStatus() };
    } catch (error) {
      try { if (proc) proc.kill(); } catch { /* ignore */ }
      state = 'error';
      lastError = `Не удалось запустить локальный прокси: ${(error && error.message) || error}`;
      port = 0;
      busy = false;
      emit();
      return { ok: false, error: lastError, status: publicStatus() };
    }
  }

  async function stop() {
    if (busy) return { ok: false, error: 'Операция с локальным обходом уже выполняется', status: publicStatus() };
    if (state === 'off' && !child) return { ok: true, status: publicStatus() };
    busy = true;
    state = 'stopping';
    emit();
    const proc = child;
    try { if (proc) proc.kill(); } catch { /* ignore */ }
    const exited = await waitForExit(stopTimeoutMs);
    if (!exited && proc) {
      try { require('node:child_process').execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }); } catch { /* ignore */ }
      await waitForExit(1500);
    }
    try { await applyProxy(false, 0); } catch { /* ignore */ }
    child = null;
    port = 0;
    startedAt = 0;
    lastError = '';
    state = 'off';
    busy = false;
    emit();
    return { ok: true, status: publicStatus() };
  }

  // Синхронно при выходе из Lume: прокси не должен оставаться висеть после закрытия.
  function shutdownSync() {
    const proc = child;
    if (!proc) return;
    try { proc.kill(); } catch { /* ignore */ }
    try { require('node:child_process').execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 2000 }); } catch { /* уже завершён */ }
    child = null;
  }

  function _setState(next, extra = {}) {
    // Только для тестов: позволяет смоделировать состояние без реального процесса.
    state = next;
    if (extra.port !== undefined) port = extra.port;
    if (extra.error !== undefined) lastError = extra.error;
    if (extra.busy !== undefined) busy = !!extra.busy;
  }

  return {
    getStatus: publicStatus,
    start,
    stop,
    shutdownSync,
    isAvailable,
    _setState,
    _paths: { exePath, args, dataDir: options.dataDir || nodePath.dirname(exePath || '.') },
  };
}

module.exports = {
  DEFAULT_ARGS,
  BYPASS_HOSTS,
  BYPASS_HOST_LIST,
  createByedpiManager,
  createPortAllocator,
  probePort,
};
