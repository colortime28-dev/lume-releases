/* Lume · VPN-профили (VLESS/VMess/Trojan/Shadowsocks) через sing-box — только
   для сессий Lume. Аналогично byedpi.js/tor.js: локальный sing-box.exe поднимает
   mixed-inbound (SOCKS5+HTTP) на 127.0.0.1:<случайный порт> с исходящим туннелем
   в выбранный сервер; Lume направляет в него ТОЛЬКО свои сессии (persist:lume,
   lume-private) через session.setProxy. Остальные программы не затрагиваются,
   права администратора и TUN-драйвер не нужны.
   В отличие от ByeDPI/Tor (точечный обход по списку доменов), включённый VPN-
   профиль — это полный туннель: весь трафик Lume идёт через выбранный сервер,
   как в обычных VPN-клиентах (Happ, v2rayN и т.п.).
   Модуль не зависит от Electron: spawn, порт и применение прокси передаются
   параметрами, поэтому проверяется без сети и бинарника. */
'use strict';

const nodeFs = require('node:fs');
const nodePath = require('node:path');
const nodeNet = require('node:net');
const { spawn: nodeSpawn } = require('node:child_process');
const { createPortAllocator } = require('./byedpi');

/* ------------------------------------------------------------------ */
/*  Разбор ссылок-профилей: vless://, vmess://, trojan://, ss://        */
/* ------------------------------------------------------------------ */

function b64Decode(str) {
  let s = String(str || '').replace(/-/g, '+').replace(/_/g, '/').trim();
  while (s.length % 4) s += '=';
  return Buffer.from(s, 'base64').toString('utf8');
}

function b64DecodeMaybe(str) {
  try { return b64Decode(str); } catch { return ''; }
}

function parseQuery(search) {
  const out = {};
  const usp = new URLSearchParams(search || '');
  for (const [k, v] of usp.entries()) out[k] = v;
  return out;
}

// vless://uuid@host:port?encryption=none&security=tls&sni=...&type=ws&path=...#name
function parseVless(link) {
  const u = new URL(link);
  const q = parseQuery(u.search);
  const uuid = decodeURIComponent(u.username || '');
  if (!uuid) throw new Error('В ссылке VLESS нет UUID');
  const out = {
    type: 'vless',
    name: decodeURIComponent(u.hash ? u.hash.slice(1) : '') || u.hostname,
    server: u.hostname,
    server_port: Number(u.port) || 443,
    uuid,
    flow: q.flow || '',
    tls: buildTlsBlock(q),
    transport: buildTransportBlock(q),
  };
  return out;
}

// trojan://password@host:port?security=tls&sni=...#name
function parseTrojan(link) {
  const u = new URL(link);
  const q = parseQuery(u.search);
  const password = decodeURIComponent(u.username || '');
  if (!password) throw new Error('В ссылке Trojan нет пароля');
  return {
    type: 'trojan',
    name: decodeURIComponent(u.hash ? u.hash.slice(1) : '') || u.hostname,
    server: u.hostname,
    server_port: Number(u.port) || 443,
    password,
    tls: buildTlsBlock(q, { defaultEnabled: true }),
    transport: buildTransportBlock(q),
  };
}

// ss://base64(method:password)@host:port#name  или  ss://base64(method:password@host:port)#name
function parseShadowsocks(link) {
  const raw = link.slice('ss://'.length);
  const hashIdx = raw.indexOf('#');
  const name = hashIdx >= 0 ? decodeURIComponent(raw.slice(hashIdx + 1)) : '';
  const body = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
  const atIdx = body.lastIndexOf('@');
  let method, password, hostPort;
  if (atIdx >= 0) {
    const userInfo = body.slice(0, atIdx);
    hostPort = body.slice(atIdx + 1);
    const decoded = /^[A-Za-z0-9+/_-]+=*$/.test(userInfo) && !userInfo.includes(':') ? b64DecodeMaybe(userInfo) : userInfo;
    const colonIdx = decoded.indexOf(':');
    if (colonIdx < 0) throw new Error('Не удалось разобрать метод и пароль Shadowsocks');
    method = decoded.slice(0, colonIdx);
    password = decoded.slice(colonIdx + 1);
  } else {
    const decoded = b64Decode(body);
    const atIdx2 = decoded.lastIndexOf('@');
    if (atIdx2 < 0) throw new Error('Не удалось разобрать ссылку Shadowsocks');
    const userInfo = decoded.slice(0, atIdx2);
    hostPort = decoded.slice(atIdx2 + 1);
    const colonIdx = userInfo.indexOf(':');
    if (colonIdx < 0) throw new Error('Не удалось разобрать метод и пароль Shadowsocks');
    method = userInfo.slice(0, colonIdx);
    password = userInfo.slice(colonIdx + 1);
  }
  const portIdx = hostPort.lastIndexOf(':');
  if (portIdx < 0) throw new Error('В ссылке Shadowsocks нет порта');
  const server = hostPort.slice(0, portIdx).replace(/^\[|\]$/g, '');
  const server_port = Number(hostPort.slice(portIdx + 1));
  return { type: 'shadowsocks', name: name || server, server, server_port, method, password };
}

// vmess://base64(json) — формат v2rayN
function parseVmess(link) {
  const json = b64Decode(link.slice('vmess://'.length));
  const data = JSON.parse(json);
  const net = String(data.net || 'tcp');
  const tlsEnabled = String(data.tls || '') === 'tls';
  const out = {
    type: 'vmess',
    name: data.ps || data.add,
    server: data.add,
    server_port: Number(data.port) || 443,
    uuid: data.id,
    security: data.scy || 'auto',
    alter_id: Number(data.aid) || 0,
    tls: tlsEnabled ? { enabled: true, server_name: data.sni || data.host || data.add, insecure: false } : { enabled: false },
    transport: net === 'ws'
      ? { type: 'ws', path: data.path || '/', headers: data.host ? { Host: data.host } : undefined }
      : net === 'grpc'
        ? { type: 'grpc', service_name: data.path || '' }
        : undefined,
  };
  return out;
}

// hysteria2://auth@host:port?sni=...&obfs=salamander&obfs-password=...#name
// (встречается также схема hysteria2:// — это то же самое).
function parseHysteria2(link) {
  const u = new URL(link);
  const q = parseQuery(u.search);
  // Пароль — это вся часть до @ (обычно UUID; может быть «user:pass»).
  const auth = decodeURIComponent(u.username || '') + (u.password ? ':' + decodeURIComponent(u.password) : '');
  if (!auth) throw new Error('В ссылке Hysteria2 нет пароля');
  const out = {
    type: 'hysteria2',
    name: decodeURIComponent(u.hash ? u.hash.slice(1) : '') || u.hostname,
    server: u.hostname,
    server_port: Number(u.port) || 443,
    password: auth,
    tls: {
      enabled: true,
      server_name: q.sni || u.hostname,
      insecure: q.insecure === '1' || q.allowInsecure === '1',
    },
    obfs: q.obfs === 'salamander' && q['obfs-password']
      ? { type: 'salamander', password: q['obfs-password'] }
      : undefined,
  };
  return out;
}

function buildTlsBlock(q, { defaultEnabled = false } = {}) {
  const security = String(q.security || (defaultEnabled ? 'tls' : '')).toLowerCase();
  if (security !== 'tls' && security !== 'reality') return { enabled: false };
  const block = {
    enabled: true,
    server_name: q.sni || q.host || '',
    insecure: q.allowInsecure === '1' || q.insecure === '1',
  };
  if (q.fp) block.utls = { enabled: true, fingerprint: q.fp };
  if (security === 'reality' && q.pbk) {
    block.reality = { enabled: true, public_key: q.pbk, short_id: q.sid || '' };
  }
  if (q.alpn) block.alpn = String(q.alpn).split(',').map((s) => s.trim()).filter(Boolean);
  return block;
}

function buildTransportBlock(q) {
  const type = String(q.type || 'tcp').toLowerCase();
  if (type === 'tcp' || type === '') return undefined;
  if (type === 'ws') {
    const headers = q.host ? { Host: q.host } : undefined;
    return { type: 'ws', path: q.path || '/', headers };
  }
  if (type === 'grpc') return { type: 'grpc', service_name: q.serviceName || q.path || '' };
  if (type === 'http' || type === 'h2') return { type: 'http', host: q.host ? [q.host] : undefined, path: q.path || '/' };
  if (type === 'httpupgrade') return { type: 'httpupgrade', path: q.path || '/', host: q.host || '' };
  // xhttp/splithttp (Xray-транспорт, mode=packet-up/stream-up). sing-box его не
  // умеет, поэтому такие профили запускаются движком Xray-core (engine='xray').
  if (type === 'xhttp' || type === 'splithttp') {
    return { type: 'xhttp', path: q.path || '/', host: q.host || '', mode: q.mode || 'auto', extra: q.extra || '' };
  }
  return undefined;
}

// Разбирает одну ссылку-профиль в «сырой» объект профиля (внутренний формат),
// независимый от формата конфигурации sing-box — см. profileToOutbound().
function parseProfileLink(link) {
  const trimmed = String(link || '').trim();
  if (trimmed.startsWith('vless://')) return parseVless(trimmed);
  if (trimmed.startsWith('trojan://')) return parseTrojan(trimmed);
  if (trimmed.startsWith('ss://')) return parseShadowsocks(trimmed);
  if (trimmed.startsWith('vmess://')) return parseVmess(trimmed);
  if (trimmed.startsWith('hy2://') || trimmed.startsWith('hysteria2://')) return parseHysteria2(trimmed);
  throw new Error('Поддерживаются ссылки vless://, vmess://, trojan://, ss://, hy2://');
}

// Подписка — это текст (обычно base64) со списком ссылок-профилей по одной в строке.
function parseSubscriptionText(text) {
  const raw = String(text || '').trim();
  if (!raw) return { profiles: [], errors: [], skipped: 0 };
  let body = raw;
  // Подписки почти всегда целиком в base64; если после декодирования нет схем
  // профилей, используем исходный текст как есть (на случай обычного списка строк).
  const decoded = b64DecodeMaybe(raw.replace(/\s+/g, ''));
  if (/(vless|vmess|trojan|ss|hy2|hysteria2):\/\//.test(decoded)) body = decoded;
  const lines = body.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const profiles = [];
  const errors = [];
  let skipped = 0;
  for (const line of lines) {
    if (line.startsWith('#')) continue; // служебные строки подписки (например, happ://routing/...)
    if (!/^(vless|vmess|trojan|ss|hy2|hysteria2):\/\//.test(line)) {
      // Известная, но пока не поддерживаемая схема (ssr:// и т.п.) — считаем отдельно,
      // чтобы не выглядело так, будто подписка ничего не дала.
      if (/^[a-z0-9.+-]+:\/\//i.test(line)) skipped += 1;
      continue;
    }
    try { profiles.push(parseProfileLink(line)); } catch (error) { errors.push((error && error.message) || String(error)); }
  }
  return { profiles, errors, skipped };
}

/* ------------------------------------------------------------------ */
/*  Профиль → outbound-блок конфигурации sing-box                      */
/* ------------------------------------------------------------------ */

function profileToOutbound(profile, tag) {
  const base = { tag, server: profile.server, server_port: profile.server_port };
  if (profile.type === 'vless') {
    return { ...base, type: 'vless', uuid: profile.uuid, flow: profile.flow || undefined, tls: profile.tls, transport: profile.transport };
  }
  if (profile.type === 'vmess') {
    return { ...base, type: 'vmess', uuid: profile.uuid, security: profile.security, alter_id: profile.alter_id, tls: profile.tls, transport: profile.transport };
  }
  if (profile.type === 'trojan') {
    return { ...base, type: 'trojan', password: profile.password, tls: profile.tls, transport: profile.transport };
  }
  if (profile.type === 'shadowsocks') {
    return { ...base, type: 'shadowsocks', method: profile.method, password: profile.password };
  }
  if (profile.type === 'hysteria2') {
    return { ...base, type: 'hysteria2', password: profile.password, tls: profile.tls, obfs: profile.obfs };
  }
  throw new Error(`Неизвестный тип профиля: ${profile.type}`);
}

function buildSingboxConfig({ profile, inboundPort, logLevel = 'error' }) {
  if (profile && profile.transport && profile.transport.type === 'xhttp') {
    throw new Error('XHTTP-транспорт не поддерживается sing-box — нужен Xray-core');
  }
  return {
    log: { level: logLevel, timestamp: false },
    inbounds: [{
      type: 'mixed',
      tag: 'lume-in',
      listen: '127.0.0.1',
      listen_port: inboundPort,
      users: [],
    }],
    outbounds: [
      profileToOutbound(profile, 'lume-vpn'),
      { type: 'direct', tag: 'direct' },
    ],
    route: { final: 'lume-vpn', auto_detect_interface: true },
  };
}

/* ------------------------------------------------------------------ */
/*  Xray-core: второй движок для XHTTP-профилей (Xray-only транспорт)   */
/* ------------------------------------------------------------------ */

// Какой движок запускать для профиля: Xray-core — только для XHTTP
// (sing-box этот транспорт не поддерживает), всё остальное — sing-box.
function engineForProfile(profile) {
  return profile && profile.transport && profile.transport.type === 'xhttp' ? 'xray' : 'sing-box';
}

function buildXrayStreamSettings(profile) {
  const stream = {};
  const transport = profile.transport;
  if (transport && transport.type === 'xhttp') {
    stream.network = 'xhttp';
    const xhttp = { path: transport.path || '/', mode: transport.mode || 'auto' };
    if (transport.host) xhttp.host = transport.host;
    if (transport.extra) {
      try {
        const extra = JSON.parse(transport.extra);
        if (extra && typeof extra === 'object' && !Array.isArray(extra)) xhttp.extra = extra;
      } catch { /* некорректный extra — пропускаем */ }
    }
    stream.xhttpSettings = xhttp;
  } else if (transport && transport.type === 'ws') {
    stream.network = 'ws';
    stream.wsSettings = { path: transport.path || '/', headers: transport.headers || undefined };
  } else if (transport && transport.type === 'grpc') {
    stream.network = 'grpc';
    stream.grpcSettings = { serviceName: transport.service_name || '' };
  } else {
    stream.network = 'tcp';
  }
  const tls = profile.tls || {};
  if (tls.enabled) {
    if (tls.reality && tls.reality.enabled) {
      stream.security = 'reality';
      stream.realitySettings = {
        serverName: tls.server_name || profile.server,
        fingerprint: (tls.utls && tls.utls.fingerprint) || 'chrome',
        publicKey: tls.reality.public_key,
        shortId: tls.reality.short_id || '',
        spiderX: '',
      };
    } else {
      stream.security = 'tls';
      stream.tlsSettings = {
        serverName: tls.server_name || profile.server,
        allowInsecure: !!tls.insecure,
        fingerprint: (tls.utls && tls.utls.fingerprint) || undefined,
        alpn: tls.alpn || undefined,
      };
    }
  } else {
    stream.security = 'none';
  }
  return stream;
}

function buildXrayConfig({ profile, inboundPort }) {
  let protocol = profile.type;
  let settings;
  if (profile.type === 'vless') {
    // Xray 26.x: плоский формат settings вместо vnext.
    settings = {
      address: profile.server,
      port: profile.server_port,
      id: profile.uuid,
      encryption: 'none',
      flow: profile.flow || '',
    };
  } else if (profile.type === 'vmess') {
    settings = {
      address: profile.server,
      port: profile.server_port,
      id: profile.uuid,
      alterId: profile.alter_id || 0,
      security: profile.security || 'auto',
    };
  } else if (profile.type === 'trojan') {
    settings = { address: profile.server, port: profile.server_port, password: profile.password };
  } else {
    throw new Error(`Xray-core не поддерживает профиль типа ${profile.type}`);
  }
  return {
    log: { loglevel: 'warning' },
    inbounds: [{
      tag: 'lume-in',
      listen: '127.0.0.1',
      port: inboundPort,
      protocol: 'socks',
      settings: { auth: 'noauth', udp: true },
    }],
    outbounds: [
      { tag: 'lume-vpn', protocol, settings, streamSettings: buildXrayStreamSettings(profile) },
      { tag: 'direct', protocol: 'freedom' },
    ],
  };
}

/* ------------------------------------------------------------------ */
/*  Управление процессом sing-box (аналогично byedpi.js)                */
/* ------------------------------------------------------------------ */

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

function createVpnManager(options = {}) {
  const {
    exePath = '',
    xrayPath = '',
    platform = process.platform,
    spawnImpl = nodeSpawn,
    applyProxy = async () => {},
    allocatePort = createPortAllocator(),
    probePortImpl = (port) => probePort(port),
    fsImpl = nodeFs,
    pathImpl = nodePath,
    dataDir = '',
    now = () => Date.now(),
    delay = defaultDelay,
    readyTimeoutMs = 10000,
    stopTimeoutMs = 3000,
    onChanged = () => {},
  } = options;

  let state = 'off'; // off | starting | on | stopping | error
  let busy = false;
  let child = null;
  let port = 0;
  let startedAt = 0;
  let lastError = '';
  let activeProfileName = '';
  let exitWaiters = [];
  let notifyQueued = false;

  function emit() {
    if (notifyQueued) return;
    notifyQueued = true;
    setTimeout(() => { notifyQueued = false; try { onChanged(); } catch { /* ignore */ } }, 0);
  }

  function isAvailable(engine = 'sing-box') {
    if (platform !== 'win32') return false;
    const target = engine === 'xray' ? xrayPath : exePath;
    if (!target) return false;
    try { return fsImpl.existsSync(target); } catch { return false; }
  }

  function publicStatus() {
    const available = isAvailable('sing-box') || isAvailable('xray');
    let message = 'Выключен — трафик Lume идёт напрямую';
    if (platform !== 'win32') message = 'VPN-профили доступны только в Windows';
    else if (!available) message = 'Компонент VPN не найден в сборке (vpn/sing-box.exe, vpn/xray.exe)';
    else if (state === 'starting') message = 'Подключение…';
    else if (state === 'on') message = `Подключено: ${activeProfileName || 'профиль'} · 127.0.0.1:${port} (только Lume)`;
    else if (state === 'stopping') message = 'Отключение…';
    else if (state === 'error') message = lastError || 'VPN завершился с ошибкой';
    return {
      supported: platform === 'win32',
      available,
      state,
      enabled: state === 'on' || state === 'starting',
      busy,
      port: state === 'on' ? port : 0,
      pid: child && child.pid ? child.pid : 0,
      startedAt: state === 'on' ? startedAt : 0,
      profileName: activeProfileName,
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
          state = 'error';
          lastError = 'VPN-процесс неожиданно завершился';
          port = 0;
          Promise.resolve().then(() => applyProxy(false, 0)).catch(() => {}).then(() => emit());
        }
      });
      proc.once('error', () => { /* обрабатывается по отсутствию порта в start() */ });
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

  function writeConfig(profile, inboundPort) {
    try { fsImpl.mkdirSync(dataDir, { recursive: true }); } catch { /* ignore */ }
    const engine = engineForProfile(profile);
    const configPath = pathImpl.join(dataDir, engine === 'xray' ? 'config-xray.json' : 'config-singbox.json');
    const config = engine === 'xray'
      ? buildXrayConfig({ profile, inboundPort })
      : buildSingboxConfig({ profile, inboundPort });
    fsImpl.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
    return configPath;
  }

  async function start(profile) {
    if (!profile || !profile.server || !profile.server_port) {
      return { ok: false, error: 'Не выбран VPN-профиль', status: publicStatus() };
    }
    const engine = engineForProfile(profile);
    const exe = engine === 'xray' ? xrayPath : exePath;
    if (!isAvailable(engine)) {
      const error = engine === 'xray'
        ? 'Компонент Xray-core не найден в сборке (vpn/xray.exe) — XHTTP-серверы недоступны'
        : 'Компонент VPN не найден в сборке (vpn/sing-box.exe)';
      return { ok: false, error, status: publicStatus() };
    }
    if (busy) return { ok: false, error: 'Операция с VPN уже выполняется', status: publicStatus() };
    // Переключение на другой профиль — сначала аккуратно останавливаем текущий.
    if (state === 'on' || state === 'starting') await stop();
    busy = true;
    lastError = '';
    state = 'starting';
    emit();
    let proc = null;
    try {
      port = await allocatePort();
      const configPath = writeConfig(profile, port);
      proc = spawnImpl(exe, ['run', '-c', configPath], { windowsHide: true, stdio: 'ignore', cwd: dataDir });
      attachChild(proc);
      const deadline = now() + readyTimeoutMs;
      let ready = false;
      while (now() < deadline) {
        if (!child) break;
        if (await probePortImpl(port)) { ready = true; break; }
        await delay(150);
      }
      if (!ready || !child) {
        try { if (proc) proc.kill(); } catch { /* ignore */ }
        await waitForExit(1500);
        state = 'error';
        lastError = 'VPN не подключился (локальный порт не открылся — проверьте сервер и ссылку)';
        port = 0;
        busy = false;
        emit();
        return { ok: false, error: lastError, status: publicStatus() };
      }
      await applyProxy(true, port);
      activeProfileName = profile.name || profile.server;
      state = 'on';
      startedAt = now();
      busy = false;
      emit();
      return { ok: true, status: publicStatus() };
    } catch (error) {
      try { if (proc) proc.kill(); } catch { /* ignore */ }
      state = 'error';
      lastError = `Не удалось запустить VPN: ${(error && error.message) || error}`;
      port = 0;
      busy = false;
      emit();
      return { ok: false, error: lastError, status: publicStatus() };
    }
  }

  async function stop() {
    if (busy) return { ok: false, error: 'Операция с VPN уже выполняется', status: publicStatus() };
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
    activeProfileName = '';
    state = 'off';
    busy = false;
    emit();
    return { ok: true, status: publicStatus() };
  }

  function shutdownSync() {
    const proc = child;
    if (!proc) return;
    try { proc.kill(); } catch { /* ignore */ }
    try { require('node:child_process').execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore', timeout: 2000 }); } catch { /* уже завершён */ }
    child = null;
  }

  function _setState(next, extra = {}) {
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
  };
}

module.exports = {
  createVpnManager,
  parseProfileLink,
  parseSubscriptionText,
  buildSingboxConfig,
  buildXrayConfig,
  engineForProfile,
  profileToOutbound,
};
