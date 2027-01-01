/* Lume · Tor с встроенными мостами Snowflake — только для сессий Lume.
   Локальный tor.exe (0.4.9.17) + pluggable transport lyrebird.exe (Snowflake)
   из состава Tor Expert Bundle 16.0.3. Tor слушает SOCKS5 только на
   127.0.0.1:<случайный порт>; Lume направляет в него только свои сессии
   (persist:lume и lume-private). Права администратора, драйверы и системный
   прокси не нужны. Tor используется как транспорт для доступа к сайтам,
   заблокированным по IP (например, Telegram), и не делает Lume анонимным.

   Мосты Snowflake взяты без изменений из pluggable_transports/pt_config.json
   Tor Browser 16.0.3 (секция "snowflake") — это доменно-фронтированные
   брокеры через CDN77. На сети Ростелекома (Ярославль, декабрь 2026)
   встроенные obfs4-мосты не проходят, meek_lite подключается к мосту, но не
   строит цепь, а Snowflake стабильно поднимает сеть Tor за 15–40 с.
   Модуль не зависит от Electron: spawn, часы и применение прокси передаются
   параметрами, поэтому проверяется без сети и бинарников. */
'use strict';

const nodeFs = require('node:fs');
const nodePath = require('node:path');
const { spawn: nodeSpawn } = require('node:child_process');
const { createPortAllocator, BYPASS_HOST_LIST } = require('./byedpi');

// Встроенные мосты Snowflake из Tor Browser 16.0.3 (pt_config.json → bridges.snowflake).
const SNOWFLAKE_BRIDGES = [
  'snowflake 192.0.2.3:80 2B280B23E1107BB62ABFC40DDCC8824814F80A72 fingerprint=2B280B23E1107BB62ABFC40DDCC8824814F80A72 url=https://1098762253.rsc.cdn77.org/ fronts=app.datapacket.com,www.datapacket.com ice=stun:stun.epygi.com:3478,stun:stun.uls.co.za:3478,stun:stun.voipgate.com:3478,stun:stun.mixvoip.com:3478,stun:stun.telnyx.com:3478,stun:stun.hot-chilli.net:3478,stun:stun.fitauto.ru:3478,stun:stun.m-online.net:3478 utls-imitate=hellorandomizedalpn',
  'snowflake 192.0.2.4:80 8838024498816A039FCBBAB14E6F40A0843051FA fingerprint=8838024498816A039FCBBAB14E6F40A0843051FA url=https://1098762253.rsc.cdn77.org/ fronts=app.datapacket.com,www.datapacket.com ice=stun:stun.epygi.com:3478,stun:stun.uls.co.za:3478,stun:stun.voipgate.com:3478,stun:stun.mixvoip.com:3478,stun:stun.telnyx.com:3478,stun:stun.hot-chilli.net:3478,stun:stun.fitauto.ru:3478,stun:stun.m-online.net:3478 utls-imitate=hellorandomizedalpn',
];
const LYREBIRD_REL = 'pluggable_transports\\lyrebird.exe';
const DEFAULT_DATA_DIR_NAME = 'tor';

// Домены Telegram и связанных сервисов: только они направляются в Tor, остальные
// сайты идут напрямую (через Tor медленно, а для остальных он не нужен).
const TELEGRAM_HOSTS = [
  'telegram.org', 'telegram.me', 't.me', 'telegra.ph', 'telesco.pe',
  'telegram-cdn.org', 'cdn-telegram.org', 'telegram.dog', 'tdesktop.com',
  'graph.org', 'tg.dev', 'fragment.com',
];

// PAC-скрипт для сессий Lume: только действительно нужные сайты идут через
// локальные прокси, остальные — DIRECT (напрямую, без замедления):
//   - если включён VPN-профиль (vpnPort) — ВЕСЬ трафик Lume (кроме localhost)
//     идёт через него, это полный туннель, как в обычных VPN-клиентах;
//   - иначе точечный обход: домены Telegram и .onion → SOCKS5 Tor (torPort);
//     домены YouTube и Google Video → SOCKS5 ByeDPI (byedpiPort);
//     всё остальное → DIRECT.
// VPN-профиль и точечный обход (Tor/ByeDPI) не смешиваются: при включённом VPN
// его полный туннель приоритетнее, чтобы не создавать противоречивую маршрутизацию.
function buildBypassPac({ torPort = 0, byedpiPort = 0, vpnPort = 0 } = {}) {
  const tg = JSON.stringify(TELEGRAM_HOSTS);
  const yt = JSON.stringify(BYPASS_HOST_LIST);
  const tor = Number(torPort) || 0;
  const byedpi = Number(byedpiPort) || 0;
  const vpn = Number(vpnPort) || 0;
  const script = `function LumeInList(host, list) {
  for (var i = 0; i < list.length; i++) {
    var x = list[i];
    if (host === x || (host.length > x.length && host.slice(-(x.length + 1)) === '.' + x)) return true;
  }
  return false;
}
function FindProxyForURL(url, host) {
  var h = String(host || '').toLowerCase();
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]') return 'DIRECT';
  if (${vpn} > 0) return 'SOCKS5 127.0.0.1:${vpn}';
  var tg = ${tg};
  var yt = ${yt};
  if (${tor} > 0 && (LumeInList(h, tg) || (h.length > 6 && h.slice(-6) === '.onion'))) return 'SOCKS5 127.0.0.1:${tor}';
  if (${byedpi} > 0 && LumeInList(h, yt)) return 'SOCKS5 127.0.0.1:${byedpi}';
  return 'DIRECT';
}`;
  return 'data:application/x-ns-proxy-autoconfig;base64,' + Buffer.from(script, 'utf8').toString('base64');
}

// torrc без путей установки: tor.exe запускается с cwd = папка resources/tor,
// поэтому lyrebird.exe подключается относительным путём (без проблем с пробелами
// и не-ASCII символами в пути установки). SocksPort и DataDirectory передаются
// аргументами командной строки.
function buildTorrc({ bridges = SNOWFLAKE_BRIDGES } = {}) {
  const lines = [
    '# Lume · Tor только для сессий Lume (генерируется автоматически)',
    'AvoidDiskWrites 1',
    'Log notice stdout',
    'UseBridges 1',
    `ClientTransportPlugin snowflake exec ${LYREBIRD_REL}`,
    ...bridges.map((bridge) => `Bridge ${bridge}`),
    '',
  ];
  return lines.join('\n');
}

const defaultDelay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function createTorManager(options = {}) {
  const {
    exePath = '',
    ptPath = '',
    dataDir = '',
    bridges = SNOWFLAKE_BRIDGES,
    platform = process.platform,
    spawnImpl = nodeSpawn,
    applyProxy = async () => {},
    allocatePort = createPortAllocator(),
    fsImpl = nodeFs,
    now = () => Date.now(),
    delay = defaultDelay,
    // Первое подключение с чистым DataDirectory через Snowflake бывает долгим (1,5–4 мин):
    // после успешного bootstrap кеш консенсуса ускоряет следующие запуски до 10–40 с.
    readyTimeoutMs = 300000,
    stopTimeoutMs = 3000,
    onChanged = () => {},
  } = options;

  let state = 'off'; // off | starting | on | stopping | error
  let busy = false;
  let child = null;
  let port = 0;
  let startedAt = 0;
  let progress = 0;
  let lastError = '';
  let lastLogError = '';
  let cancelRequested = false;
  let exitWaiters = [];
  let notifyQueued = false;

  function emit() {
    if (notifyQueued) return;
    notifyQueued = true;
    setTimeout(() => { notifyQueued = false; try { onChanged(); } catch { /* ignore */ } }, 0);
  }

  function isAvailable() {
    if (platform !== 'win32') return false;
    if (!exePath || !ptPath) return false;
    try {
      return !!(fsImpl.existsSync(exePath) && fsImpl.existsSync(ptPath));
    } catch { return false; }
  }

  function progressSuffix() {
    return progress > 0 && progress < 100 ? ` · ${progress}%` : '';
  }

  function publicStatus() {
    const available = isAvailable();
    let message = 'Выключен — трафик Lume идёт напрямую';
    if (platform !== 'win32') message = 'Tor с мостами доступен только в Windows';
    else if (!available) message = 'Компонент Tor не найден в сборке (tor/tor.exe, lyrebird.exe)';
    else if (state === 'starting') message = `Подключение к сети Tor…${progressSuffix()} (мосты Snowflake)`;
    else if (state === 'on') message = `Включён · 127.0.0.1:${port} · через Tor идут только Telegram и связанные домены · мосты Snowflake`;
    else if (state === 'stopping') message = 'Отключение Tor…';
    else if (state === 'error') message = lastError || 'Tor завершился с ошибкой';
    return {
      supported: platform === 'win32',
      available,
      state,
      enabled: state === 'on' || state === 'starting',
      busy,
      port: state === 'on' ? port : 0,
      pid: child && child.pid ? child.pid : 0,
      startedAt: state === 'on' ? startedAt : 0,
      progress,
      bridge: 'snowflake',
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
          // Tor завершился сам — возвращаем сессии Lume в прямой режим.
          state = 'error';
          lastError = 'Tor неожиданно завершился';
          port = 0;
          progress = 0;
          Promise.resolve().then(() => applyProxy(false, 0)).catch(() => {}).then(() => emit());
        }
      });
      proc.once('error', () => { /* ошибка запуска обрабатывается в start() */ });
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

  function parseOutput(text) {
    const chunk = String(text || '');
    // Прогресс bootstrap: берём максимальный процент из пришедших строк.
    const re = /Bootstrapped (\d+)%/g;
    let best = progress;
    let match;
    while ((match = re.exec(chunk))) {
      const value = Math.max(0, Math.min(100, Number(match[1])));
      if (value > best) best = value;
    }
    if (best > progress) { progress = best; emit(); }
    // Последняя ошибка Tor — для понятного сообщения, если сеть не поднялась.
    const lines = chunk.split(/\r?\n/);
    for (const line of lines) {
      const err = /\[err\]\s*(.+)$/.exec(line);
      if (err) lastLogError = err[1].trim().slice(0, 200);
    }
    return best >= 100;
  }

  async function start() {
    if (!isAvailable()) return { ok: false, error: publicStatus().message, status: publicStatus() };
    if (busy) return { ok: false, error: 'Операция с Tor уже выполняется', status: publicStatus() };
    if (state === 'on') return { ok: true, status: publicStatus() };
    busy = true;
    lastError = '';
    lastLogError = '';
    progress = 0;
    cancelRequested = false;
    state = 'starting';
    emit();
    let proc = null;
    let proxyApplied = false;
    try {
      port = await allocatePort();
      const dir = dataDir || nodePath.join(nodePath.dirname(exePath), DEFAULT_DATA_DIR_NAME);
      fsImpl.mkdirSync(dir, { recursive: true });
      const torrcPath = nodePath.join(dir, 'torrc');
      fsImpl.writeFileSync(torrcPath, buildTorrc({ bridges }), 'utf8');
      const args = ['-f', torrcPath, '--SocksPort', `127.0.0.1:${port}`, '--DataDirectory', dir];
      let ready = false;
      proc = spawnImpl(exePath, args, {
        cwd: nodePath.dirname(exePath),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      attachChild(proc);
      if (cancelRequested) {
        // Отмена пришла, пока создавался процесс.
        try { proc.kill(); } catch { /* ignore */ }
        await waitForExit(1500);
        state = 'off';
        lastError = '';
        port = 0;
        progress = 0;
        cancelRequested = false;
        busy = false;
        emit();
        return { ok: false, cancelled: true, error: 'Подключение к сети Tor отменено', status: publicStatus() };
      }
      const onData = (buffer) => {
        if (proc && child !== proc) return;
        if (parseOutput(buffer && typeof buffer.toString === 'function' ? buffer.toString('utf8') : buffer)) ready = true;
      };
      if (proc && proc.stdout && typeof proc.stdout.on === 'function') proc.stdout.on('data', onData);
      if (proc && proc.stderr && typeof proc.stderr.on === 'function') proc.stderr.on('data', onData);
      const deadline = now() + readyTimeoutMs;
      while (now() < deadline && !ready && child && !cancelRequested) {
        await delay(100);
      }
      if (!ready || !child) {
        const exited = !child || !proc;
        try { if (proc) proc.kill(); } catch { /* ignore */ }
        await waitForExit(1500);
        if (cancelRequested) {
          // Пользователь отменил подключение, пока шёл bootstrap.
          state = 'off';
          lastError = '';
          port = 0;
          progress = 0;
          cancelRequested = false;
          busy = false;
          emit();
          return { ok: false, cancelled: true, error: 'Подключение к сети Tor отменено', status: publicStatus() };
        }
        state = 'error';
        if (exited && progress === 0) {
          lastError = lastLogError
            ? `Не удалось запустить Tor: ${lastLogError}`
            : 'Не удалось запустить Tor: процесс завершился при подключении';
        } else {
          const seconds = Math.max(1, Math.round(readyTimeoutMs / 1000));
          lastError = progress > 0
            ? `Не удалось подключиться к сети Tor за ${seconds} с: мосты Snowflake не довели подключение (готовность ${progress}%). Попробуйте включить ещё раз.`
            : `Не удалось подключиться к сети Tor за ${seconds} с: мосты Snowflake не ответили. Попробуйте включить ещё раз.`;
        }
        port = 0;
        progress = 0;
        busy = false;
        emit();
        return { ok: false, error: lastError, status: publicStatus() };
      }
      await applyProxy(true, port);
      proxyApplied = true;
      if (!child) throw new Error('Tor завершился при подключении');
      state = 'on';
      startedAt = now();
      busy = false;
      emit();
      return { ok: true, status: publicStatus() };
    } catch (error) {
      try { if (proc) proc.kill(); } catch { /* ignore */ }
      await waitForExit(1500);
      if (proxyApplied) { try { await applyProxy(false, 0); } catch { /* ignore */ } }
      state = 'error';
      lastError = `Не удалось запустить Tor: ${(error && error.message) || error}`;
      port = 0;
      progress = 0;
      cancelRequested = false;
      busy = false;
      emit();
      return { ok: false, error: lastError, status: publicStatus() };
    }
  }

  async function stop() {
    if (busy) {
      // Подключение ещё идёт — не ошибка, а отмена: start() завершит цикл и погасит процесс.
      if (state === 'starting') {
        cancelRequested = true;
        return { ok: true, status: publicStatus() };
      }
      return { ok: false, error: 'Операция с Tor уже выполняется', status: publicStatus() };
    }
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
    progress = 0;
    lastError = '';
    lastLogError = '';
    cancelRequested = false;
    state = 'off';
    busy = false;
    emit();
    return { ok: true, status: publicStatus() };
  }

  // Синхронно при выходе из Lume: tor.exe и lyrebird.exe не должны оставаться висеть.
  function shutdownSync() {
    const proc = child;
    if (!proc) return;
    // Сначала всё дерево (tor.exe + lyrebird.exe), затем сам процесс — на случай, если taskkill не успел.
    try { require('node:child_process').execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 2500 }); } catch { /* уже завершён */ }
    try { proc.kill(); } catch { /* ignore */ }
    child = null;
  }

  function _setState(next, extra = {}) {
    // Только для тестов: позволяет смоделировать состояние без реального процесса.
    state = next;
    if (extra.port !== undefined) port = extra.port;
    if (extra.error !== undefined) lastError = extra.error;
    if (extra.busy !== undefined) busy = !!extra.busy;
    if (extra.progress !== undefined) progress = extra.progress;
  }

  return {
    getStatus: publicStatus,
    start,
    stop,
    shutdownSync,
    isAvailable,
    _setState,
    _paths: { exePath, ptPath, dataDir, bridges },
  };
}

module.exports = {
  SNOWFLAKE_BRIDGES,
  LYREBIRD_REL,
  TELEGRAM_HOSTS,
  buildTorrc,
  buildBypassPac,
  createTorManager,
};
