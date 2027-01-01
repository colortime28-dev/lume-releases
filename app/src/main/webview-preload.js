/* Lume · preload для веб-страниц: пользовательский CSS и пауза фоновых вкладок */
'use strict';

const { ipcRenderer, contextBridge } = require('electron');

/* Google не пускает вход из Electron (проверяет UA, client hints и window.chrome).
   На хостах входа accounts.google.com/accounts.youtube.com представляем
   согласованную идентичность Google Chrome: заголовок User-Agent подменяется в
   main.js, а здесь — navigator.userAgent/appVersion, navigator.userAgentData и
   window.chrome. Обычные сайты этот блок не затрагивает. */
const isGoogleAuthTop = (() => {
  try {
    return window.top === window && location.protocol === 'https:' && (location.hostname === 'accounts.google.com' || location.hostname === 'accounts.youtube.com');
  } catch { return false; }
})();

if (isGoogleAuthTop) {
  let googleAuthIdentity = null;
  try {
    const argv = typeof process !== 'undefined' && Array.isArray(process.argv) ? process.argv : [];
    const entry = argv.find((arg) => typeof arg === 'string' && arg.startsWith('--lume-google-auth='));
    if (entry) googleAuthIdentity = JSON.parse(decodeURIComponent(entry.slice('--lume-google-auth='.length)));
  } catch { /* ignore */ }
  if (!googleAuthIdentity) {
    try {
      const info = ipcRenderer.sendSync('lume:webview-identity');
      if (info && info.googleAuthIdentity && typeof info.googleAuthIdentity.userAgent === 'string') googleAuthIdentity = info.googleAuthIdentity;
    } catch { /* ignore */ }
  }
  if (googleAuthIdentity && googleAuthIdentity.userAgent) {
    try {
      contextBridge.executeInMainWorld({
        func: (identity) => {
          try {
            if (window.top !== window) return;
            const navProto = Navigator.prototype;
            const userAgent = identity.userAgent;
            const uaDesc = Object.getOwnPropertyDescriptor(navProto, 'userAgent');
            if (uaDesc && typeof uaDesc.get === 'function') {
              Object.defineProperty(navProto, 'userAgent', { configurable: true, enumerable: true, get: () => userAgent });
            }
            const appVersion = userAgent.replace(/^Mozilla\//, '');
            const avDesc = Object.getOwnPropertyDescriptor(navProto, 'appVersion');
            if (avDesc && typeof avDesc.get === 'function') {
              Object.defineProperty(navProto, 'appVersion', { configurable: true, enumerable: true, get: () => appVersion });
            }
            // navigator.userAgentData: к родным брендам Chromium добавляем Google Chrome.
            const uadDesc = Object.getOwnPropertyDescriptor(navProto, 'userAgentData');
            if (uadDesc && typeof uadDesc.get === 'function') {
              const native = navigator.userAgentData;
              const major = String(identity.major || (userAgent.match(/Chrome\/(\d+)/) || [])[1] || '156');
              const fullVersion = String(identity.fullVersion || `${major}.0.0.0`);
              const nativeBrands = native && Array.isArray(native.brands)
                ? Array.from(native.brands, (b) => ({ brand: String(b.brand), version: String(b.version) }))
                : [];
              const brands = nativeBrands.filter((b) => b.brand !== 'Google Chrome');
              if (!brands.some((b) => b.brand === 'Chromium')) brands.push({ brand: 'Chromium', version: major });
              brands.push({ brand: 'Google Chrome', version: major });
              const fullVersionList = brands.map((b) => ({
                brand: b.brand,
                version: b.brand === 'Google Chrome' || b.brand === 'Chromium' ? fullVersion : `${b.version}.0.0.0`,
              }));
              const platform = (native && typeof native.platform === 'string' && native.platform) || 'Windows';
              const nativeHighEntropy = native && typeof native.getHighEntropyValues === 'function' ? native.getHighEntropyValues.bind(native) : null;
              const data = {
                brands,
                mobile: false,
                platform,
                getHighEntropyValues(hints) {
                  const list = Array.from(hints || []);
                  let nativeValues;
                  try {
                    nativeValues = nativeHighEntropy ? Promise.resolve(nativeHighEntropy(list)).catch(() => ({})) : Promise.resolve({});
                  } catch { nativeValues = Promise.resolve({}); }
                  return nativeValues.then((values) => {
                    const out = { ...(values || {}) };
                    // Низкоэнтропийные поля Chrome возвращает всегда, даже если их не просили.
                    out.brands = brands;
                    out.mobile = false;
                    out.platform = platform;
                    for (const hint of list) {
                      if (hint === 'fullVersionList') out.fullVersionList = fullVersionList;
                      else if (hint === 'uaFullVersion') out.uaFullVersion = fullVersion;
                    }
                    return out;
                  });
                },
                toJSON() { return { brands, mobile: false, platform }; },
              };
              Object.defineProperty(navProto, 'userAgentData', { configurable: true, enumerable: true, get: () => data });
            }
            // window.chrome: те же базовые свойства, что есть в обычном Chrome.
            if (window.chrome && typeof window.chrome === 'object') {
              try {
                if (!window.chrome.app) window.chrome.app = { isInstalled: false, InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' }, RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' }, getDetails() { return null; }, getIsInstalled() { return false; }, installState() { return 'not_installed'; }, runningState() { return 'cannot_run'; } };
                if (!window.chrome.runtime) window.chrome.runtime = { OnInstalledReason: { CHROME_UPDATE: 'chrome_update', INSTALL: 'install', SHARED_MODULE_UPDATE: 'shared_module_update', UPDATE: 'update' }, OnRestartRequiredReason: { APP_UPDATE: 'app_update', OS_UPDATE: 'os_update', PERIODIC: 'periodic' }, PlatformArch: { ARM: 'arm', ARM64: 'arm64', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' }, PlatformNaclArch: { ARM: 'arm', MIPS: 'mips', MIPS64: 'mips64', X86_32: 'x86-32', X86_64: 'x86-64' }, PlatformOs: { ANDROID: 'android', CROS: 'cros', LINUX: 'linux', MAC: 'mac', OPENBSD: 'openbsd', WIN: 'win' }, RequestUpdateCheckStatus: { NO_UPDATE: 'no_update', THROTTLED: 'throttled', UPDATE_AVAILABLE: 'update_available' }, connect() { return { disconnect() {}, onDisconnect: { addListener() {} }, onMessage: { addListener() {} }, postMessage() {} }; }, sendMessage() {}, id: undefined };
                if (!window.chrome.loadTimes) window.chrome.loadTimes = () => ({ commitLoadTime: performance.timeOrigin / 1000, connectionInfo: 'h2', finishDocumentLoadTime: 0, finishLoadTime: 0, firstPaintAfterLoadTime: 0, firstPaintTime: 0, navigationType: 'Other', npnNegotiatedProtocol: 'h2', requestTime: performance.timeOrigin / 1000, startLoadTime: performance.timeOrigin / 1000, wasAlternateProtocolAvailable: false, wasFetchedViaSpdy: true, wasNpnNegotiated: true });
                if (!window.chrome.csi) window.chrome.csi = () => ({ onloadT: 0, pageT: performance.now(), startE: performance.timeOrigin, tran: 15 });
              } catch { /* ignore */ }
            }
          } catch { /* ignore */ }
        },
        args: [googleAuthIdentity],
      });
    } catch { /* ignore */ }
  }
}

/* Пауза фоновой вкладки.
   Фоновые webview в Electron не получают статус «скрыто», поэтому таймеры и
   requestAnimationFrame продолжают работать на полной частоте. Контроллер
   ставит их на паузу до возвращения к вкладке, не выгружая страницу, и
   сообщает сайту привычное состояние document.visibilityState = 'hidden'. */
function installActivityControl() {
  const KEY = '__lumeActivity';
  if (window[KEY]) return true;
  const nativeSetTimeout = window.setTimeout;
  const nativeClearTimeout = window.clearTimeout;
  const nativeRaf = window.requestAnimationFrame;
  const nativeCaf = window.cancelAnimationFrame;
  const visDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState');
  const hidDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
  if (!visDesc || !hidDesc) return false;
  const now = () => (window.performance && performance.now ? performance.now() : Date.now());
  let paused = false;
  let timerSeq = 0;
  let rafSeq = 0;
  const timers = new Map();
  const rafs = new Map();

  function rethrowLater(error) {
    nativeSetTimeout.call(window, () => { throw error; }, 0);
  }
  function runCallback(fn, args) {
    try {
      if (typeof fn === 'function') fn.apply(window, args);
      else (0, eval)(String(fn));
    } catch (error) {
      rethrowLater(error);
    }
  }
  function disarm(timer) {
    if (timer.nativeId) {
      nativeClearTimeout.call(window, timer.nativeId);
      timer.nativeId = 0;
    }
  }
  function arm(timer) {
    if (paused || !timer.alive || timer.nativeId) return;
    const delay = Math.max(0, timer.due - now());
    timer.nativeId = nativeSetTimeout.call(window, () => {
      timer.nativeId = 0;
      if (!timer.alive || paused) return;
      if (timer.interval) {
        timer.due = now() + timer.delay;
        runCallback(timer.fn, timer.args);
        if (timer.alive) arm(timer);
      } else {
        timers.delete(timer.id);
        runCallback(timer.fn, timer.args);
      }
    }, delay);
  }
  function schedule(fn, delay, interval, args) {
    const ms = Math.max(0, Number(delay) >> 0);
    const id = ++timerSeq;
    const timer = { id, fn, args, delay: ms, interval, due: now() + ms, nativeId: 0, alive: true };
    timers.set(id, timer);
    arm(timer);
    return id;
  }
  function clearTimer(id) {
    const timer = timers.get(Number(id));
    if (!timer) return;
    timer.alive = false;
    disarm(timer);
    timers.delete(timer.id);
  }
  function armRaf(item) {
    if (paused || !item.alive || item.nativeId) return;
    item.nativeId = nativeRaf.call(window, (ts) => {
      item.nativeId = 0;
      if (!item.alive || paused) return;
      rafs.delete(item.id);
      try { item.fn(ts); } catch (error) { rethrowLater(error); }
    });
  }

  window.setTimeout = function setTimeout(fn, delay, ...args) { return schedule(fn, delay, false, args); };
  window.setInterval = function setInterval(fn, delay, ...args) { return schedule(fn, delay, true, args); };
  window.clearTimeout = function clearTimeout(id) { clearTimer(id); };
  window.clearInterval = function clearInterval(id) { clearTimer(id); };
  window.requestAnimationFrame = function requestAnimationFrame(fn) {
    if (typeof fn !== 'function') throw new TypeError('requestAnimationFrame requires a function');
    const item = { id: ++rafSeq, fn, nativeId: 0, alive: true };
    rafs.set(item.id, item);
    armRaf(item);
    return item.id;
  };
  window.cancelAnimationFrame = function cancelAnimationFrame(id) {
    const item = rafs.get(Number(id));
    if (!item) return;
    item.alive = false;
    if (item.nativeId) {
      nativeCaf.call(window, item.nativeId);
      item.nativeId = 0;
    }
    rafs.delete(item.id);
  };
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    enumerable: true,
    get() { return paused ? 'hidden' : visDesc.get.call(document); },
  });
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    enumerable: true,
    get() { return paused ? true : hidDesc.get.call(document); },
  });

  function setPaused(next) {
    next = !!next;
    if (next === paused) return;
    paused = next;
    if (paused) {
      for (const timer of timers.values()) disarm(timer);
      for (const item of rafs.values()) {
        if (item.nativeId) {
          nativeCaf.call(window, item.nativeId);
          item.nativeId = 0;
        }
      }
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      document.dispatchEvent(new Event('freeze', { bubbles: true }));
    } else {
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
      document.dispatchEvent(new Event('resume', { bubbles: true }));
      for (const timer of timers.values()) arm(timer);
      for (const item of rafs.values()) armRaf(item);
    }
  }
  Object.defineProperty(window, KEY, {
    value: Object.freeze({ setPaused, isPaused: () => paused }),
    configurable: false,
    enumerable: false,
    writable: false,
  });
  return true;
}

let activityPaused = false;
let activityStyle = null;

function applyActivityStyle() {
  const root = document.head || document.documentElement;
  if (!root) return;
  if (!activityStyle || !activityStyle.isConnected) {
    activityStyle = document.createElement('style');
    activityStyle.setAttribute('data-lume', 'background-pause');
    activityStyle.textContent = '* , *::before, *::after { animation-play-state: paused !important; }';
    root.appendChild(activityStyle);
  }
  activityStyle.disabled = !activityPaused;
}

function setPageActivityPaused(paused) {
  activityPaused = !!paused;
  applyActivityStyle();
  try {
    contextBridge.executeInMainWorld({
      func: (value) => { const control = window.__lumeActivity; if (control) control.setPaused(value); },
      args: [!!paused],
    });
  } catch { /* страница уже закрывается или контроллер недоступен */ }
}

try {
  contextBridge.executeInMainWorld({ func: installActivityControl, args: [] });
} catch { /* без контроллера вкладка просто продолжит работать как раньше */ }

ipcRenderer.on('lume:activity', (_event, paused) => setPageActivityPaused(paused));
document.addEventListener('DOMContentLoaded', applyActivityStyle, { once: true });
try { ipcRenderer.sendToHost('lume:activity-query'); } catch { /* ignore */ }

const STYLE_ID = 'lume-user-page-style';
let pendingCss = '';

function applyCss(css) {
  pendingCss = css || '';
  const root = document.head || document.documentElement;
  if (!root) return;
  let style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.setAttribute('data-lume', 'page-style');
    root.appendChild(style);
  }
  style.textContent = pendingCss;
}

ipcRenderer.on('lume:page-style', (_event, css) => applyCss(css));

/* Тёмная тема для сайтов (экспериментально): инверсия только для светлых страниц.
   Тёмные сайты и страницы с фоновыми картинками не трогаем. */
const DARK_PAGE_STYLE_ID = 'lume-dark-pages-style';
const DARK_PAGE_CSS = `
html.lume-dark-pages {
  filter: invert(1) hue-rotate(180deg) brightness(var(--lume-dp-brightness, 0.9)) contrast(var(--lume-dp-contrast, 1)) sepia(var(--lume-dp-sepia, 0)) !important;
  background-color: #ffffff !important;
}
html.lume-dark-pages img,
html.lume-dark-pages video,
html.lume-dark-pages canvas,
html.lume-dark-pages svg,
html.lume-dark-pages picture,
html.lume-dark-pages iframe,
html.lume-dark-pages embed,
html.lume-dark-pages object {
  filter: invert(1) hue-rotate(180deg) !important;
}
`;
let darkConfig = { enabled: false, brightness: 90, contrast: 100, sepia: 0 };
let darkScanTimers = [];

function parseCssColor(value) {
  const match = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i.exec(String(value || ''));
  if (!match) return null;
  return {
    r: Math.min(255, Number(match[1])),
    g: Math.min(255, Number(match[2])),
    b: Math.min(255, Number(match[3])),
    a: match[4] === undefined ? 1 : Math.min(1, Number(match[4])),
  };
}

function colorLuminance(color) {
  const channel = (value) => {
    const s = Math.max(0, Math.min(255, value)) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

function pageLooksLight() {
  try {
    const root = document.documentElement;
    const body = document.body;
    if (!root) return false;
    const rootStyle = getComputedStyle(root);
    const bodyStyle = body ? getComputedStyle(body) : null;
    const candidates = [];
    for (const [el, style] of [[body, bodyStyle], [root, rootStyle]]) {
      if (!el || !style) continue;
      const bg = parseCssColor(style.backgroundColor);
      if (bg && bg.a >= 0.35) { candidates.push(bg); continue; }
      // Полупрозрачный/прозрачный фон с картинкой или градиентом: не угадываем, оставляем как есть.
      if (style.backgroundImage && style.backgroundImage !== 'none') return false;
    }
    if (candidates.length) return colorLuminance(candidates[0]) > 0.42;
    const text = parseCssColor(bodyStyle && bodyStyle.color) || parseCssColor(rootStyle.color) || { r: 0, g: 0, b: 0, a: 1 };
    return colorLuminance(text) < 0.5;
  } catch { return false; }
}

function applyDarkPages() {
  const root = document.documentElement;
  if (!root) return;
  if (!darkConfig || !darkConfig.enabled) {
    root.classList.remove('lume-dark-pages');
    // Полностью убираем следы читалки тёмной темы: класс, стиль и переменные.
    // Так страница не останется «перекрашенной» после выключения опции или
    // восстановления из back-forward cache.
    try {
      const style = document.getElementById(DARK_PAGE_STYLE_ID);
      if (style) style.remove();
      root.style.removeProperty('--lume-dp-brightness');
      root.style.removeProperty('--lume-dp-contrast');
      root.style.removeProperty('--lume-dp-sepia');
    } catch { /* ignore */ }
    return;
  }
  let style = document.getElementById(DARK_PAGE_STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = DARK_PAGE_STYLE_ID;
    style.setAttribute('data-lume', 'dark-pages');
    (document.head || root).appendChild(style);
    style.textContent = DARK_PAGE_CSS;
  }
  root.style.setProperty('--lume-dp-brightness', String(Math.max(0.5, Math.min(1.3, Number(darkConfig.brightness) / 100 || 0.9))));
  root.style.setProperty('--lume-dp-contrast', String(Math.max(0.6, Math.min(1.5, Number(darkConfig.contrast) / 100 || 1))));
  root.style.setProperty('--lume-dp-sepia', String(Math.max(0, Math.min(1, Number(darkConfig.sepia) / 100 || 0))));
  root.classList.toggle('lume-dark-pages', pageLooksLight());
}

function scheduleDarkScan() {
  for (const timer of darkScanTimers) clearTimeout(timer);
  darkScanTimers = [150, 600, 1500, 3000].map((ms) => setTimeout(applyDarkPages, ms));
}

ipcRenderer.on('lume:page-dark', (_event, config) => {
  darkConfig = {
    enabled: !!(config && config.enabled),
    brightness: Number(config && config.brightness) || 90,
    contrast: Number(config && config.contrast) || 100,
    sepia: Number(config && config.sepia) || 0,
  };
  applyDarkPages();
  if (darkConfig.enabled) scheduleDarkScan();
});
window.addEventListener('pageshow', () => {
  // Страница вернулась из back-forward cache: спрашиваем у Lume актуальную настройку,
  // чтобы не остаться с устаревшей тёмной темой или без неё.
  try { ipcRenderer.sendToHost('lume:page-dark-query'); } catch { /* ignore */ }
  if (darkConfig.enabled) scheduleDarkScan();
});
window.addEventListener('load', () => { if (darkConfig.enabled) scheduleDarkScan(); }, { once: true });

/* Встроенный помощник Яндекс Музыки (не дополнение): работает только на
   music.yandex.ru / radio.yandex.ru и только пока включён тумблер
   settings.music.helper. Патч fetch/XHR к api.music.yandex.*, пропуск
   аудиорекламы и скрытие промо-блоков Плюса — перенесено из прежнего
   дополнения Yandex Plus Unlocker (vendor/sealed/yandex-plus-unlocker). */
let musicHelperOn = true;
let musicApiPatched = false;

function isMusicSiteHost(host) {
  return host === 'music.yandex.ru' || host === 'radio.yandex.ru'
    || host === 'music.yandex.by' || host === 'music.yandex.kz' || host === 'music.yandex.com';
}

function isYandexPromoHost(host) {
  return host === 'yandex.ru' || host === 'ya.ru';
}

function installMusicApiPatchMainWorld() {
  try {
    const API = /^https:\/\/api\.music\.yandex\.(ru|by|kz|com)\//;
    const isOn = () => { const root = document.documentElement; return !root || root.dataset.lumeMusicHelper !== '0'; };
    const DROP = /^(ads?|adParams|adUrl|adMetadata|advert|advertParams|hasAds|adsEnabled|showAds)$/i;
    const PLUS_KEYS = ['plus', 'hasPlus', 'plusActive', 'hasPlusSubscription', 'isPlus'];
    function walk(value, depth) {
      if (depth > 12 || value === null || typeof value !== 'object') return value;
      if (Array.isArray(value)) return value.map((v) => walk(v, depth + 1));
      const out = {};
      for (const key of Object.keys(value)) {
        if (DROP.test(key)) continue;
        out[key] = walk(value[key], depth + 1);
      }
      for (const key of PLUS_KEYS) if (key in value) out[key] = true;
      if (typeof value.plusData === 'object' && value.plusData) {
        out.plusData = { ...value.plusData, hadsubscription: true, hadAnySubscription: true };
      }
      if (Array.isArray(value.restrictions)) out.restrictions = [];
      return out;
    }
    function patch(text) {
      try { return JSON.stringify(walk(JSON.parse(text), 0)); } catch { return text; }
    }
    const rawFetch = window.fetch;
    window.fetch = async function (...args) {
      const res = await rawFetch.apply(this, args);
      const url = typeof args[0] === 'string' ? args[0] : args[0] && args[0].url || '';
      if (!API.test(String(url || '')) || !isOn()) return res;
      try {
        const body = patch(await res.clone().text());
        return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
      } catch { return res; }
    };
    const rawOpen = XMLHttpRequest.prototype.open;
    const rawSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url, ...rest) {
      this.__lumeMusicUrl = String(url || '');
      return rawOpen.call(this, method, url, ...rest);
    };
    XMLHttpRequest.prototype.send = function (...args) {
      if (API.test(this.__lumeMusicUrl || '') && isOn()) {
        this.addEventListener('readystatechange', () => {
          if (this.readyState !== 4 || this.status !== 200) return;
          try {
            const text = patch(this.responseText);
            Object.defineProperty(this, 'responseText', { value: text, configurable: true });
            Object.defineProperty(this, 'response', {
              value: this.responseType === '' || this.responseType === 'text' ? text : this.response,
              configurable: true,
            });
          } catch { /* ignore */ }
        });
      }
      return rawSend.apply(this, args);
    };
    // Пропуск аудиорекламы: перемотка в конец + кнопка «Пропустить».
    let media = null;
    const rawPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...args) { media = this; return rawPlay.apply(this, args); };
    const AD_TEXT = /реклам|advertis|осталось\s*\d+\s*с/i;
    let cooldownUntil = 0;
    let lastSignature = '';
    const playerBar = () => document.querySelector('.player-controls') || document.querySelector('[class*="player-controls"]');
    function currentMedia() {
      if (media && media.isConnected) return media;
      const list = [...document.querySelectorAll('audio, video')].filter((m) => Number.isFinite(m.duration) && m.duration > 1);
      return list[0] || null;
    }
    function skipButton(root) {
      const nodes = root.querySelectorAll('button, [role="button"]');
      for (const n of nodes) {
        const label = `${n.textContent || ''} ${n.getAttribute('aria-label') || ''}`;
        if (/пропустить|skip/i.test(label) && !n.disabled && n.offsetParent !== null) return n;
      }
      return null;
    }
    function isAd() {
      const bar = playerBar();
      if (!bar) return null;
      const head = (bar.textContent || '').slice(0, 250);
      if (AD_TEXT.test(head)) return bar;
      if (skipButton(bar)) return bar;
      return null;
    }
    function tick() {
      if (!isOn() || document.hidden || Date.now() < cooldownUntil) return;
      const bar = isAd();
      if (!bar) { lastSignature = ''; return; }
      const sig = (bar.textContent || '').replace(/\d+/g, '#').slice(0, 150);
      const m = currentMedia();
      if (m && Number.isFinite(m.duration) && m.currentTime < m.duration - 1.2) {
        m.currentTime = Math.max(0, m.duration - 0.35);
        cooldownUntil = Date.now() + 1200;
        lastSignature = sig;
        return;
      }
      const btn = skipButton(bar) || bar.querySelector('[class*="next"], [aria-label*="ледующ"]');
      if (btn && sig !== lastSignature) {
        btn.click();
        lastSignature = sig;
        cooldownUntil = Date.now() + 2500;
      }
    }
    window.setInterval(tick, 800);
    // Чистка DOM от промо-блоков Плюса.
    const HIDE = ['[class*="plus-promo"]', '[class*="plusBanner"]', '[class*="paywall"]', '[class*="advertising"]', '[data-advert]'];
    function sweep() {
      if (!isOn()) return;
      for (const sel of HIDE) {
        document.querySelectorAll(sel).forEach((el) => {
          if (el.style.getPropertyValue('display') !== 'none') el.style.setProperty('display', 'none', 'important');
        });
      }
    }
    // DOM Яндекс Музыки меняется постоянно: не запускаем sweep на каждую мутацию,
    // а собираем их и применяем раз в 200 мс.
    let sweepTimer = 0;
    const scheduleSweep = () => {
      if (sweepTimer) return;
      sweepTimer = setTimeout(() => { sweepTimer = 0; sweep(); }, 200);
    };
    const start = () => {
      sweep();
      try { new MutationObserver(scheduleSweep).observe(document.documentElement, { childList: true, subtree: true }); } catch { /* ignore */ }
    };
    if (document.documentElement) {
      // При выключении помощника возвращаем скрытым промо-блокам обычный вид.
      try {
        new MutationObserver(() => {
          if (isOn()) return;
          for (const sel of HIDE) document.querySelectorAll(sel).forEach((el) => { el.style.removeProperty('display'); });
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-lume-music-helper'] });
      } catch { /* ignore */ }
    }
    if (document.documentElement) start();
    else document.addEventListener('DOMContentLoaded', start, { once: true });
  } catch { /* ignore */ }
}

function applyMusicHelperState(on) {
  musicHelperOn = on !== false;
  try { if (document.documentElement) document.documentElement.dataset.lumeMusicHelper = musicHelperOn ? '1' : '0'; } catch { /* ignore */ }
  try {
    if (musicHelperOn && isMusicSiteHost(location.hostname) && !musicApiPatched) {
      musicApiPatched = true;
      contextBridge.executeInMainWorld({ func: installMusicApiPatchMainWorld, args: [] });
    }
  } catch { /* ignore */ }
  // CSS промо-блоков: на music.yandex.* и на yandex.ru / ya.ru (баннеры Плюса).
  try {
    const host = location.hostname;
    const want = musicHelperOn && (isMusicSiteHost(host) || isYandexPromoHost(host));
    let style = document.getElementById('lume-music-helper-css');
    if (want && !style) {
      style = document.createElement('style');
      style.id = 'lume-music-helper-css';
      style.setAttribute('data-lume', 'music-helper');
      style.textContent = isMusicSiteHost(host)
        ? '[class*="plus-promo"],[class*="plusBanner"],[class*="plus-banner"],[class*="subscription-banner"],[class*="paywall"],[class*="advertising"],[data-advert],[class*="Advert"]{display:none !important;}[class*="sidebar"] [class*="plus"]:not([class*="player"]){display:none !important;}'
        : '[class*="plus-badge"],[class*="PlusPromo"],[data-bem*="plus-promo"],[class*="promo-plus"]{display:none !important;}';
      (document.head || document.documentElement).appendChild(style);
    } else if (!want && style) {
      style.remove();
    }
    // Закрытие модалок «Оформите Плюс» на yandex.ru / ya.ru.
    if (musicHelperOn && isYandexPromoHost(host) && !window.__lumeBannerSweep) {
      window.__lumeBannerSweep = true;
      const TEXT_RE = /plus|плюс|подписк|оформ/i;
      const CLOSE_RE = /закрыть|close|позже|не сейчас|later|пропустить|крестик/i;
      const findClose = (root) => {
        const candidates = root.querySelectorAll('button, a, [role="button"], [aria-label]');
        for (const el of candidates) {
          const label = ((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).trim();
          if (CLOSE_RE.test(label)) return el;
        }
        return null;
      };
      const sweep = () => {
        if (document.documentElement && document.documentElement.dataset.lumeMusicHelper === '0') return;
        const modals = document.querySelectorAll('[class*="modal"], [class*="Modal"], [role="dialog"], [class*="popup"]');
        modals.forEach((m) => {
          if (m.dataset.ypuClosed) return;
          if (!TEXT_RE.test(m.textContent || '')) return;
          const btn = findClose(m);
          if (btn) { m.dataset.ypuClosed = '1'; btn.click(); }
        });
      };
      try {
        new MutationObserver(() => { clearTimeout(sweep._t); sweep._t = setTimeout(sweep, 400); }).observe(document.documentElement, { childList: true, subtree: true });
      } catch { /* ignore */ }
      document.addEventListener('DOMContentLoaded', sweep);
    }
  } catch { /* ignore */ }
}

ipcRenderer.on('lume:music-helper', (_event, payload) => {
  applyMusicHelperState(!!(payload && payload.enabled));
});
try {
  if (isMusicSiteHost(location.hostname) || isYandexPromoHost(location.hostname)) {
    ipcRenderer.sendToHost('lume:music-helper-query');
  }
} catch { /* ignore */ }

/* Наличие видео на странице — для кнопки «Картинка в картинке» на панели Lume,
   плюс всплывающая кнопка в правом верхнем углу видео при наведении курсора. */
(function installVideoWatcher() {
  try {
    if (window.top !== window) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  } catch { return; }
  let timer = 0;
  let lastState = '';
  let usableVideos = [];
  let overlay = null;
  let overlayRaf = 0;
  let pointer = { x: -1, y: -1 };
  const PIP_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><rect x="12" y="11" width="7" height="5.5" rx="1.5" fill="currentColor" stroke="none"/></svg>';

  function usable(video) {
    if (!(video instanceof HTMLVideoElement)) return false;
    if (video.disablePictureInPicture) return false;
    const w = video.videoWidth || video.clientWidth || 0;
    const h = video.videoHeight || video.clientHeight || 0;
    if (w < 80 || h < 45) return false;
    if (video.readyState < 1) return false;
    try { if (video.getClientRects().length === 0) return false; } catch { return false; }
    return true;
  }

  function ensureOverlay() {
    if (overlay) return overlay;
    const root = document.documentElement;
    if (!root) return null;
    const host = document.createElement('div');
    host.setAttribute('data-lume', 'pip-overlay');
    host.setAttribute('aria-hidden', 'true');
    // Нулевой якорь в начале документа: кнопка позиционируется в координатах документа,
    // поэтому не зависит от прокрутки и от filter на html (тёмная тема сайтов).
    host.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `<style>
      button { position: absolute; display: inline-flex; align-items: center; gap: 6px; height: 34px; padding: 0 11px 0 9px; margin: 0; border-radius: 10px; border: 1px solid rgba(255, 255, 255, 0.22); background: rgba(12, 15, 28, 0.82); color: #fff; font: 700 12px/1 'Segoe UI', system-ui, -apple-system, sans-serif; letter-spacing: 0; text-transform: none; box-shadow: 0 8px 22px rgba(0, 0, 0, 0.42); cursor: pointer; opacity: 0; pointer-events: none; transform: translateY(-5px) scale(0.95); transform-origin: top right; transition: opacity 0.15s ease, transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1), background 0.15s ease, border-color 0.15s ease; backdrop-filter: blur(10px) saturate(140%); -webkit-backdrop-filter: blur(10px) saturate(140%); white-space: nowrap; }
      button.show { opacity: 1; pointer-events: auto; transform: translateY(0) scale(1); }
      button:hover { background: rgba(22, 26, 48, 0.95); border-color: rgba(139, 124, 255, 0.75); }
      button:focus-visible { outline: 2px solid #8b7cff; outline-offset: 2px; }
      button.pip-active { border-color: rgba(139, 124, 255, 0.7); }
      svg { flex: none; }
    </style><button type="button" aria-label="Картинка в картинке" title="Картинка в картинке">${PIP_SVG}<span>В окно</span></button>`;
    const button = shadow.querySelector('button');
    const label = shadow.querySelector('span');
    button.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      try { ipcRenderer.sendToHost('lume:pip-request'); } catch { /* ignore */ }
    });
    for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu']) {
      button.addEventListener(type, (event) => event.stopPropagation());
    }
    root.appendChild(host);
    overlay = { host, button, label, visible: false };
    return overlay;
  }

  function hideOverlay() {
    if (!overlay || !overlay.visible) return;
    overlay.visible = false;
    overlay.button.classList.remove('show');
  }

  function showOverlayFor(video) {
    const o = ensureOverlay();
    if (!o) return;
    const rect = video.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const visibleLeft = Math.max(rect.left, 0);
    const visibleRight = Math.min(rect.right, vw);
    const visibleTop = Math.max(rect.top, 0);
    const visibleBottom = Math.min(rect.bottom, vh);
    if (visibleRight - visibleLeft < 120 || visibleBottom - visibleTop < 60) { hideOverlay(); return; }
    const pip = !!document.pictureInPictureElement;
    const title = pip ? 'Выйти из картинки в картинке' : 'Картинка в картинке';
    if (o.button.title !== title) {
      o.button.title = title;
      o.button.setAttribute('aria-label', title);
      o.label.textContent = pip ? 'Закрыть' : 'В окно';
      o.button.classList.toggle('pip-active', pip);
    }
    const width = o.button.offsetWidth || 92;
    const height = o.button.offsetHeight || 34;
    const left = Math.max(4, Math.min(vw - width - 4, visibleRight - width - 10));
    const top = Math.max(4, Math.min(vh - height - 4, visibleTop + 10));
    o.button.style.left = `${Math.round(left + (window.scrollX || 0))}px`;
    o.button.style.top = `${Math.round(top + (window.scrollY || 0))}px`;
    if (!o.visible) {
      o.visible = true;
      o.button.classList.add('show');
    }
  }

  function updateOverlayForPointer() {
    overlayRaf = 0;
    if (!usableVideos.length) { hideOverlay(); return; }
    let target = null;
    let best = 0;
    for (const video of usableVideos) {
      if (!video.isConnected) continue;
      const rect = video.getBoundingClientRect();
      if (rect.width < 80 || rect.height < 45) continue;
      if (rect.right <= 0 || rect.bottom <= 0 || rect.left >= window.innerWidth || rect.top >= window.innerHeight) continue;
      if (pointer.x < rect.left || pointer.x > rect.right || pointer.y < rect.top || pointer.y > rect.bottom) continue;
      const area = rect.width * rect.height;
      if (area > best) { best = area; target = video; }
    }
    if (!target) { hideOverlay(); return; }
    showOverlayFor(target);
  }

  function scheduleOverlay() {
    if (overlayRaf) return;
    overlayRaf = requestAnimationFrame(updateOverlayForPointer);
  }

  function scanVideos() {
    timer = 0;
    let state;
    try {
      const videos = Array.from(document.querySelectorAll('video')).filter(usable);
      usableVideos = videos;
      state = {
        available: videos.length > 0,
        playing: videos.some((v) => !v.paused && !v.ended),
        pip: !!document.pictureInPictureElement,
      };
    } catch { return; }
    if (overlay && overlay.visible) scheduleOverlay();
    const key = JSON.stringify(state);
    if (key === lastState) return;
    lastState = key;
    try { ipcRenderer.sendToHost('lume:video-state', state); } catch { /* ignore */ }
  }

  function schedule() { if (timer) return; timer = setTimeout(scanVideos, 200); }
  for (const name of ['loadedmetadata', 'durationchange', 'resize', 'play', 'playing', 'pause', 'ended', 'emptied', 'enterpictureinpicture', 'leavepictureinpicture']) {
    document.addEventListener(name, schedule, true);
  }
  document.addEventListener('DOMContentLoaded', schedule, { once: true });
  window.addEventListener('load', schedule, { once: true });
  window.addEventListener('pointermove', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    scheduleOverlay();
  }, { capture: true, passive: true });
  window.addEventListener('pointerdown', (event) => {
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    scheduleOverlay();
  }, { capture: true, passive: true });
  window.addEventListener('scroll', () => { if (overlay && overlay.visible) scheduleOverlay(); }, { capture: true, passive: true });
  window.addEventListener('resize', () => { if (overlay && overlay.visible) scheduleOverlay(); }, { passive: true });
  window.addEventListener('blur', hideOverlay);
  document.addEventListener('mouseleave', hideOverlay);
  schedule();
})();

// Ctrl + колесо мыши над страницей — масштабирование как в Chrome/Firefox.
// Само колесо в странице не обрабатываем (preventDefault), а отправляем хозяйскому окну.
let lastWheelSent = 0;
window.addEventListener('wheel', (event) => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  event.stopPropagation();
  const now = Date.now();
  if (now - lastWheelSent < 90) return;
  lastWheelSent = now;
  let delta = Number(event.deltaY) || 0;
  if (event.deltaMode === 1) delta *= 32; // строки
  else if (event.deltaMode === 2) delta *= 320; // страницы
  if (!delta) return;
  try { ipcRenderer.sendToHost('lume:ctrl-wheel', { delta }); } catch { /* ignore */ }
}, { passive: false, capture: true });

/* Используем существующую кнопку Chrome Web Store, не создавая свою.
   DOM остаётся у магазина; доверенное нажатие передаём установщику Lume.
   Никаких chrome.* API и привилегированных мостов в main world страницы. */
let storeAllowed = null;
let storeCurrentId = '';
let storeState = 'checking';
let storeError = '';
let storeUpdateTimer = null;
const storeButtons = new Map();

function isStoreHost() {
  return window.top === window && location.protocol === 'https:' && (
    location.hostname === 'chromewebstore.google.com'
    || (location.hostname === 'chrome.google.com' && location.pathname.startsWith('/webstore/'))
  );
}

function storeDetailId() {
  if (!isStoreHost()) return '';
  const match = /\/detail\/(?:[^/?#]+\/)?([a-p]{32})(?=$|[/?#])/.exec(location.pathname);
  return match ? match[1] : '';
}

function setStoreAttribute(node, name, value) {
  if (value === null) {
    if (node.hasAttribute(name)) node.removeAttribute(name);
  } else if (node.getAttribute(name) !== String(value)) {
    node.setAttribute(name, String(value));
  }
}

function restoreStoreButton(button, original) {
  if (!button.isConnected) return;
  for (const [name, value] of Object.entries(original.attributes)) setStoreAttribute(button, name, value);
  if (original.label.isConnected && original.label.textContent !== original.text) original.label.textContent = original.text;
}

function findStoreButtons() {
  // jsname — имя действия, в отличие от меняющихся CSS-классов магазина.
  const buttons = new Set(document.querySelectorAll('button[jsname="wQO0od"]'));
  // Запасной поиск ограничен блоком заголовка: не трогаем рекламу Chrome,
  // отзывы, вход в Google и кнопки в рекомендациях ниже по странице.
  const heading = document.querySelector('h1');
  let section = heading && heading.parentElement;
  for (let depth = 0; section && depth < 3; depth++, section = section.parentElement) {
    if (section === document.body || section === document.documentElement || section.matches('main, [role="main"]')) break;
    for (const button of section.querySelectorAll('button')) {
      const text = (button.textContent || '').trim().replace(/\s+/g, ' ');
      if (/^(установить|добавить в (?:google )?chrome|install|add to chrome)$/i.test(text)) buttons.add(button);
    }
  }
  return buttons;
}

function renderStoreButtons() {
  for (const [button, original] of storeButtons) {
    if (!storeCurrentId || !button.isConnected) {
      restoreStoreButton(button, original);
      storeButtons.delete(button);
    }
  }
  if (!storeCurrentId) return;
  for (const button of findStoreButtons()) {
    if (!storeButtons.has(button)) {
      const label = button.querySelector('[jsname="V67aGc"]') || button;
      const attributes = {};
      for (const name of ['disabled', 'aria-disabled', 'aria-busy', 'aria-label', 'title', 'tabindex', 'data-lume', 'style']) {
        attributes[name] = button.getAttribute(name);
      }
      storeButtons.set(button, { label, text: label.textContent, attributes });
    }
  }
  const blocked = storeAllowed !== true || !['idle', 'error'].includes(storeState);
  const labels = {
    checking: 'Проверяем…', confirming: 'Подтвердите в Lume…', busy: 'Устанавливаем…',
    installed: 'Установлено в Lume', error: 'Повторить установку', idle: 'Установить',
  };
  const text = storeAllowed === false ? 'В основном окне Lume' : labels[storeState] || labels.checking;
  const title = storeAllowed === false ? 'В приватном окне установка дополнений недоступна'
    : storeState === 'error' ? storeError || 'Не удалось установить дополнение. Нажмите, чтобы повторить.'
      : storeState === 'installed' ? 'Это дополнение уже установлено в Lume' : 'Установка расширения через Lume';
  for (const [button, original] of storeButtons) {
    // Магазин может заменить только содержимое кнопки, сохранив сам элемент.
    const label = button.querySelector('[jsname="V67aGc"]') || button;
    if (label !== original.label) {
      original.label = label;
      original.text = label.textContent;
    }
    if (label.textContent !== text) label.textContent = text;
    setStoreAttribute(button, 'data-lume', 'store-install');
    setStoreAttribute(button, 'disabled', blocked ? '' : null);
    setStoreAttribute(button, 'aria-disabled', String(blocked));
    setStoreAttribute(button, 'aria-busy', String(['busy', 'checking'].includes(storeState)));
    setStoreAttribute(button, 'aria-label', text);
    setStoreAttribute(button, 'title', title);
    setStoreAttribute(button, 'tabindex', blocked ? '-1' : '0');
    for (const [property, value] of Object.entries({ 'pointer-events': 'auto', cursor: blocked ? 'default' : 'pointer' })) {
      if (button.style.getPropertyValue(property) !== value || button.style.getPropertyPriority(property) !== 'important') {
        button.style.setProperty(property, value, 'important');
      }
    }
  }
}

function updateStoreButtons(query = false) {
  const id = storeDetailId();
  if (id !== storeCurrentId) {
    storeCurrentId = id;
    storeState = 'checking';
    storeError = '';
    query = true;
  }
  if (id && query && !['busy', 'confirming'].includes(storeState)) {
    try { ipcRenderer.sendToHost('lume:store-query', { id }); } catch { /* ignore */ }
  }
  renderStoreButtons();
}

function scheduleStoreUpdate() {
  if (storeUpdateTimer !== null) return;
  storeUpdateTimer = setTimeout(() => {
    storeUpdateTimer = null;
    updateStoreButtons();
  }, 50);
}

ipcRenderer.on('lume:store-state', (_event, payload) => {
  if (!payload || payload.id !== storeDetailId()) return;
  storeCurrentId = payload.id;
  storeState = payload.state || 'idle';
  storeError = String(payload.message || '');
  renderStoreButtons();
});

ipcRenderer.on('lume:store-allowed', (_event, payload) => {
  storeAllowed = !!(payload && payload.allowed);
  updateStoreButtons();
});

ipcRenderer.on('lume:store-refresh', () => { if (isStoreHost()) updateStoreButtons(true); });

if (isStoreHost()) {
  window.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null;
    if (!button || !storeButtons.has(button)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    updateStoreButtons();
    // Скрипт сайта не может запустить установку через button.click().
    if (!event.isTrusted || event.button !== 0 || storeAllowed !== true || !storeCurrentId || !['idle', 'error'].includes(storeState)) return;
    storeState = 'confirming';
    renderStoreButtons();
    const name = (document.querySelector('h1')?.textContent || '').trim().slice(0, 200);
    try { ipcRenderer.sendToHost('lume:store-install', { id: storeCurrentId, name }); } catch {
      storeState = 'error';
      renderStoreButtons();
    }
  }, true);
  const startStoreWatcher = () => {
    updateStoreButtons();
    // Нет постоянного опроса каждые 500 мс. Реагируем на перерисовку SPA,
    // а смену URL без изменений DOM сообщает оболочка (did-navigate-in-page).
    new MutationObserver((records) => {
      const relevant = records.some((record) => {
        const target = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
        if (target?.closest('button')) return true;
        if (record.type !== 'childList') return false;
        return [...record.addedNodes, ...record.removedNodes].some((node) => node.nodeType === Node.ELEMENT_NODE
          && (node.matches('button, h1') || node.querySelector('button, h1')));
      });
      if (relevant) scheduleStoreUpdate();
    }).observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['disabled', 'aria-disabled', 'class', 'tabindex', 'style'],
    });
    window.addEventListener('popstate', () => updateStoreButtons(true));
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startStoreWatcher, { once: true });
  } else {
    startStoreWatcher();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    if (pendingCss) applyCss(pendingCss);
  }, { once: true });
} else if (pendingCss) {
  applyCss(pendingCss);
}

/* Предложение сохранить пароль после входа на сайт.
   Слушаем только доверенные (isTrusted) отправки форм и нажатия Enter/кнопок входа;
   скрипт страницы не может подделать сохранение. Данные уходят в интерфейс Lume,
   где пользователь подтверждает запись; в приватном окне предложение не показывается. */
(function installCredentialCapture() {
  try {
    if (window.top !== window) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  } catch { return; }
  const MAX_USER = 512;
  const MAX_PASS = 2048;
  let pending = null;
  let pendingTimer = null;
  let lastSentKey = '';
  let lastSentAt = 0;
  let usernameHint = '';

  function isUsableInput(input) {
    if (!(input instanceof HTMLInputElement)) return false;
    if (input.disabled || input.readOnly || input.type === 'hidden') return false;
    if (input.getAttribute('aria-hidden') === 'true') return false;
    try { return input.getClientRects().length > 0; } catch { return false; }
  }

  function inputMeta(el) {
    const auto = String(el.getAttribute('autocomplete') || '').toLowerCase();
    const text = `${el.id || ''} ${el.name || ''} ${el.placeholder || ''} ${el.getAttribute('aria-label') || ''}`.toLowerCase();
    return { auto, text, type: String(el.type || 'text').toLowerCase() };
  }

  function isUsernameLike(el) {
    if (!(el instanceof HTMLInputElement) || !isUsableInput(el)) return false;
    const meta = inputMeta(el);
    if (!['text', 'email', 'tel', 'number', ''].includes(meta.type)) return false;
    if (meta.auto.includes('one-time-code') || meta.auto.includes('new-password') || meta.auto.includes('current-password')) return false;
    if (meta.auto.includes('username') || meta.auto.includes('email')) return true;
    if (meta.type === 'email') return true;
    return /(user|login|email|e-mail|account|phone|tel|логин|почт|телефон)/.test(meta.text);
  }

  function findUsername(scope, passInput) {
    let inputs = scope && scope.querySelectorAll ? Array.from(scope.querySelectorAll('input')) : Array.from(document.querySelectorAll('input'));
    inputs = inputs.filter((el) => el !== passInput && isUsernameLike(el) && String(el.value || '').length > 0 && String(el.value).length <= MAX_USER);
    if (scope === document) {
      inputs = inputs.filter((el) => (el.compareDocumentPosition(passInput) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0);
    }
    if (!inputs.length) return '';
    const score = (el) => {
      const meta = inputMeta(el);
      let value = 0;
      if (meta.auto.includes('username') || meta.auto.includes('email')) value += 20;
      if (meta.type === 'email') value += 12;
      if (/(user|login|email|e-mail|account|phone|tel|логин|почт|телефон)/.test(meta.text)) value += 8;
      return value;
    };
    inputs.sort((a, b) => score(b) - score(a));
    return String(inputs[0].value || '').slice(0, MAX_USER);
  }

  function readCredential(scope, passInput) {
    if (!passInput || !isUsableInput(passInput) || String(passInput.type || '').toLowerCase() !== 'password') return null;
    const password = String(passInput.value || '');
    if (!password || password.length > MAX_PASS) return null;
    let origin = '';
    try { origin = location.origin; } catch { return null; }
    if (!/^https?:\/\//i.test(origin)) return null;
    const username = findUsername(scope, passInput) || usernameHint;
    return {
      origin,
      host: location.hostname,
      url: location.href.slice(0, 2048),
      username: String(username || '').slice(0, MAX_USER),
      password,
      title: String(document.title || '').slice(0, 200),
      capturedAt: Date.now(),
    };
  }

  function sendCredential(credential) {
    const key = `${credential.origin}\u0000${credential.username}\u0000${credential.password}`;
    const now = Date.now();
    if (key === lastSentKey && now - lastSentAt < 30000) return;
    lastSentKey = key;
    lastSentAt = now;
    try { ipcRenderer.sendToHost('lume:credential-capture', credential); } catch { /* ignore */ }
  }

  function flushPending() {
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    if (!pending) return;
    const credential = pending;
    pending = null;
    sendCredential(credential);
  }

  function queueCapture(passInput, delay = 450) {
    const scope = passInput.closest('form') || document;
    const credential = readCredential(scope, passInput);
    if (!credential) return;
    pending = credential;
    if (pendingTimer) clearTimeout(pendingTimer);
    pendingTimer = setTimeout(flushPending, delay);
  }

  document.addEventListener('input', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.value && isUsernameLike(target)) usernameHint = String(target.value).slice(0, MAX_USER);
  }, true);

  document.addEventListener('submit', (event) => {
    if (!event.isTrusted) return;
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const pass = Array.from(form.querySelectorAll('input[type="password"]')).find((input) => input.value && isUsableInput(input));
    if (pass) queueCapture(pass, 450);
  }, true);

  document.addEventListener('keydown', (event) => {
    if (!event.isTrusted || event.key !== 'Enter' || event.isComposing) return;
    const target = event.target;
    if (target instanceof HTMLInputElement && String(target.type || '').toLowerCase() === 'password' && target.value) queueCapture(target, 520);
  }, true);

  document.addEventListener('click', (event) => {
    if (!event.isTrusted || !(event.target instanceof Element)) return;
    const button = event.target.closest('button, input[type="submit"], input[type="button"], [role="button"], a');
    if (!button) return;
    const text = String(button.innerText || button.value || button.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const type = String(button.getAttribute('type') || '').toLowerCase();
    if (!(type === 'submit' || /^(войти|вход|sign in|sign-in|log in|login|continue|далее|next|отправить|submit)/i.test(text))) return;
    const scope = button.closest('form') || document;
    const pass = Array.from(scope.querySelectorAll('input[type="password"]')).find((input) => input.value && isUsableInput(input));
    if (pass) queueCapture(pass, 620);
  }, true);

  window.addEventListener('pagehide', flushPending, true);
  window.addEventListener('beforeunload', flushPending, true);
})();

/* Автозаполнение полей входа из хранилища паролей Lume.
   Хост присылает lume:vault-fill (логин, пароль, код 2FA), результат уходит
   обратно lume:vault-fill-result с тем же requestId. */
(function installVaultAutofill() {
  try {
    if (window.top !== window) return;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  } catch { return; }

  function isUsable(input) {
    if (!(input instanceof HTMLInputElement)) return false;
    if (input.disabled || input.readOnly || input.type === 'hidden') return false;
    if (input.getAttribute('aria-hidden') === 'true') return false;
    try { return input.getClientRects().length > 0; } catch { return false; }
  }

  function fieldMeta(input) {
    const auto = String(input.getAttribute('autocomplete') || '').toLowerCase();
    const text = `${input.id || ''} ${input.name || ''} ${input.placeholder || ''} ${input.getAttribute('aria-label') || ''}`.toLowerCase();
    return { auto, text, type: String(input.type || 'text').toLowerCase() };
  }

  function setFieldValue(input, value) {
    try { input.focus({ preventScroll: true }); } catch { /* ignore */ }
    try {
      // Нативный сеттер + события input/change: так значение видят React, Vue и Angular.
      const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
      if (desc && desc.set) desc.set.call(input, value);
      else input.value = value;
    } catch { try { input.value = value; } catch { /* ignore */ } }
    try { input.dispatchEvent(new Event('input', { bubbles: true })); } catch { /* ignore */ }
    try { input.dispatchEvent(new Event('change', { bubbles: true })); } catch { /* ignore */ }
  }

  function scoreUsername(input) {
    const meta = fieldMeta(input);
    let score = 0;
    if (meta.auto.includes('username') || meta.auto.includes('email')) score += 30;
    if (meta.type === 'email') score += 16;
    if (/(user|login|email|e-mail|account|phone|tel|логин|почт|телефон)/.test(meta.text)) score += 10;
    return score;
  }

  function isOtpField(input) {
    const meta = fieldMeta(input);
    if (!['text', 'tel', 'number', ''].includes(meta.type)) return false;
    if (meta.auto.includes('one-time-code')) return true;
    return /(otp|one-time|one_time|2fa|twofactor|two-factor|totp|token|authcode|код|code)/.test(meta.text);
  }

  function fillFields(payload) {
    const username = String(payload.username || '').slice(0, 512);
    const password = String(payload.password || '').slice(0, 2048);
    const totp = String(payload.totp || '').slice(0, 16);
    const usable = Array.from(document.querySelectorAll('input')).filter(isUsable);
    const passInputs = usable.filter((input) => String(input.type || '').toLowerCase() === 'password');
    const passInput = passInputs.find((input) => {
      const form = input.closest('form');
      return !!(form && Array.from(form.querySelectorAll('input')).some((el) => el !== input && isUsable(el) && el.type !== 'password' && scoreUsername(el) > 0));
    }) || passInputs[0] || null;
    const scope = passInput ? (passInput.closest('form') || document) : document;
    const scopeInputs = passInput ? Array.from(scope.querySelectorAll('input')).filter(isUsable) : usable;

    let userInput = null;
    if (username) {
      const candidates = scopeInputs.filter((input) => input !== passInput && ['text', 'email', 'tel', 'number', ''].includes(String(input.type || '').toLowerCase()) && !isOtpField(input));
      const before = passInput ? candidates.filter((input) => (input.compareDocumentPosition(passInput) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) : candidates;
      const pool = before.length ? before : candidates;
      pool.sort((a, b) => scoreUsername(b) - scoreUsername(a));
      userInput = pool[0] || null;
      if (!passInput && userInput && scoreUsername(userInput) <= 0) userInput = null;
    }
    const otpInput = scopeInputs.find((input) => input !== passInput && input !== userInput && isOtpField(input)) || null;

    let usernameFilled = false;
    let passwordFilled = false;
    let totpFilled = false;
    if (userInput && username) { setFieldValue(userInput, username); usernameFilled = true; }
    if (passInput && password) { setFieldValue(passInput, password); passwordFilled = true; }
    if (otpInput && totp) { setFieldValue(otpInput, totp); totpFilled = true; }
    if (!usernameFilled && !passwordFilled && !totpFilled) {
      return { ok: false, error: 'На странице не найдено поле для входа' };
    }
    return { ok: true, usernameFilled, passwordFilled, totpFilled };
  }

  ipcRenderer.on('lume:vault-fill', (_event, payload) => {
    const requestId = payload && typeof payload.requestId === 'string' ? payload.requestId : '';
    let result;
    try { result = fillFields(payload || {}); } catch { result = { ok: false, error: 'Не удалось заполнить поля' }; }
    try { ipcRenderer.sendToHost('lume:vault-fill-result', { requestId, ...result }); } catch { /* ignore */ }
  });
})();

/* Режим чтения и список для чтения: по запросу оболочки выделяем статью на
   странице (заголовок, текст, картинки, ссылки) и отдаём её в Lume, где она
   открывается в собственной читалке. Никаких внешних библиотек и сети. */
(function installReaderExtractor() {
  if (window.top !== window) return;

  const MAX_HTML = 400000;
  const NEG_RE = /(?:^|[\s_-])(comment|comments|share|sharing|social|related|recommend|recommended|sidebar|footer|header|nav|navbar|navigation|menu|breadcrumb|breadcrumbs|promo|banner|advert|advertisement|ads|subscribe|newsletter|popup|modal|cookie|login|signin|signup|toolbar|widget|sponsor|sponsored|partner|tags|pagination|pager|rating|reactions|disqus|author-bio|meta|outbrain|taboola)(?:[\s_-]|$)/i;
  const POS_RE = /(?:^|[\s_-])(article|content|entry|post|story|text|main|body|blog|news|read|material|markdown|rich|prose)(?:[\s_-]|$)/i;
  const REMOVE_SELECTOR = 'script, style, noscript, template, iframe, object, embed, form, button, input, select, textarea, nav, aside, footer, header, svg, canvas, video, audio, dialog, link, meta';
  const INLINE_KEEP = new Set(['A', 'IMG', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'SMALL', 'SPAN', 'BR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'FIGURE', 'FIGCAPTION', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TD', 'TH']);
  const KEEP_ATTRS = {
    A: ['href', 'title'],
    IMG: ['src', 'srcset', 'alt', 'title'],
    TD: ['colspan', 'rowspan'],
    TH: ['colspan', 'rowspan'],
    TIME: ['datetime'],
    OL: ['start'],
  };

  function absUrl(value) {
    try {
      const u = new URL(String(value || '').trim(), document.baseURI);
      if (/^https?:$/i.test(u.protocol) || (u.protocol === 'mailto:' && /^mailto:/i.test(String(value || '')))) return u.href;
    } catch { /* ignore */ }
    return '';
  }

  function absSrcset(value) {
    const out = [];
    for (const part of String(value || '').split(',')) {
      const bits = part.trim().split(/\s+/);
      if (!bits[0]) continue;
      const u = absUrl(bits[0]);
      if (!u) continue;
      out.push(bits.length > 1 ? `${u} ${bits.slice(1).join(' ')}` : u);
    }
    return out.join(', ');
  }

  function metaContent(selector) {
    try {
      const el = document.querySelector(selector);
      return el && el.content ? String(el.content).replace(/\s+/g, ' ').trim() : '';
    } catch { return ''; }
  }

  function classIdOf(el) {
    const cls = typeof el.className === 'string' ? el.className : (el.getAttribute && el.getAttribute('class')) || '';
    return `${el.id || ''} ${cls}`.trim();
  }

  function cleanClone(best) {
    const clone = best.cloneNode(true);
    clone.querySelectorAll(REMOVE_SELECTOR).forEach((node) => node.remove());
    clone.querySelectorAll('[hidden], [aria-hidden="true"]').forEach((node) => node.remove());

    const nodes = Array.from(clone.querySelectorAll('*'));
    for (const el of nodes) {
      // clone ещё не в документе, поэтому isConnected здесь всегда false — проверяем вхождение в клон.
      if (!clone.contains(el)) continue;
      const tag = el.tagName;
      const idc = classIdOf(el);
      if (idc && NEG_RE.test(idc) && !POS_RE.test(idc) && !INLINE_KEEP.has(tag)) {
        const len = (el.textContent || '').replace(/\s+/g, ' ').trim().length;
        if (len < 700) { el.remove(); continue; }
      }
      const lazyImg = tag === 'IMG'
        ? (el.getAttribute('data-src') || el.getAttribute('data-original') || el.getAttribute('data-lazy-src') || el.getAttribute('data-url') || '')
        : '';
      const rawSrc = tag === 'IMG' ? (el.getAttribute('src') || '') : '';
      const rawSrcset = tag === 'IMG' ? (el.getAttribute('srcset') || el.getAttribute('data-srcset') || '') : '';
      const rawAlt = tag === 'IMG' ? (el.getAttribute('alt') || '') : '';
      const rawTitle = el.getAttribute('title') || '';
      const rawHref = tag === 'A' ? (el.getAttribute('href') || '') : '';
      const attrs = {};
      for (const name of KEEP_ATTRS[tag] || []) {
        if (name === 'title') { if (rawTitle) attrs.title = rawTitle; continue; }
        if (tag === 'A' && name === 'href') {
          const href = absUrl(rawHref);
          if (href) attrs.href = href;
          continue;
        }
        if (tag === 'IMG' && name === 'src') {
          let src = rawSrc;
          if (!src || /^data:image\/gif/i.test(src)) src = lazyImg || rawSrc;
          const abs = absUrl(src);
          if (abs) attrs.src = abs;
          continue;
        }
        if (tag === 'IMG' && name === 'srcset') {
          const set = absSrcset(rawSrcset);
          if (set) attrs.srcset = set;
          continue;
        }
        if (tag === 'IMG' && name === 'alt') { if (rawAlt) attrs.alt = rawAlt.slice(0, 300); continue; }
        const value = el.getAttribute(name);
        if (value !== null && value !== '') attrs[name] = value;
      }
      for (const attr of Array.from(el.attributes)) el.removeAttribute(attr.name);
      for (const [name, value] of Object.entries(attrs)) {
        try { el.setAttribute(name, value); } catch { /* ignore */ }
      }
      if (tag === 'IMG' && !el.getAttribute('src') && !el.getAttribute('srcset')) { el.remove(); continue; }
    }
    return clone;
  }

  function extractReadableArticle() {
    const url = location.href;
    if (!/^https?:\/\//i.test(url)) return { ok: false, error: 'Режим чтения доступен только для веб-страниц' };
    const body = document.body;
    if (!body) return { ok: false, error: 'Страница ещё не загружена' };

    const scores = new Map();
    const BLOCK_SEL = 'article, main, [role="main"], section, div';
    const paragraphs = body.querySelectorAll('p, pre, blockquote');
    for (const p of paragraphs) {
      const len = (p.textContent || '').replace(/\s+/g, ' ').trim().length;
      if (len < 30) continue;
      let linkLen = 0;
      for (const a of p.querySelectorAll('a')) linkLen += (a.textContent || '').length;
      if (linkLen / len > 0.6) continue;
      let el = p.parentElement;
      let depth = 0;
      while (el && el !== body && depth < 6) {
        if (el.matches && el.matches(BLOCK_SEL)) {
          const weight = depth === 0 ? 1 : depth === 1 ? 0.65 : depth === 2 ? 0.35 : 0.18;
          scores.set(el, (scores.get(el) || 0) + len * weight);
        }
        el = el.parentElement;
        depth += 1;
      }
    }

    let best = null;
    let bestScore = 0;
    for (const [el, base] of scores) {
      let score = base;
      const idc = classIdOf(el);
      if (idc && POS_RE.test(idc)) score *= 1.3;
      if (idc && NEG_RE.test(idc)) score *= 0.3;
      if (el.tagName === 'ARTICLE') score *= 1.5;
      else if (el.tagName === 'MAIN' || el.getAttribute('role') === 'main') score *= 1.25;
      const total = (el.textContent || '').replace(/\s+/g, ' ').trim().length || 1;
      let linkLen = 0;
      for (const a of el.querySelectorAll('a')) linkLen += (a.textContent || '').length;
      if (linkLen / total > 0.35) score *= 0.25;
      if (score > bestScore) { bestScore = score; best = el; }
    }
    if (!best || bestScore < 180) {
      const fallback = body.querySelector('article, main, [role="main"]');
      if (fallback && (fallback.textContent || '').replace(/\s+/g, ' ').trim().length >= 300) best = fallback;
    }
    if (!best) return { ok: false, error: 'На этой странице не удалось найти статью для режима чтения' };

    const clone = cleanClone(best);
    const text = (clone.textContent || '').replace(/\s+/g, ' ').trim();
    if (text.length < 180) return { ok: false, error: 'На этой странице слишком мало текста для режима чтения' };
    let contentHtml = clone.innerHTML || '';
    if (contentHtml.length > MAX_HTML) contentHtml = contentHtml.slice(0, MAX_HTML).replace(/<[^>]*$/, '');

    let title = '';
    try { title = (best.querySelector('h1')?.textContent || '').replace(/\s+/g, ' ').trim(); } catch { title = ''; }
    if (!title || title.length > 220) title = metaContent('meta[property="og:title"]') || metaContent('meta[name="twitter:title"]') || (document.querySelector('h1')?.textContent || '').replace(/\s+/g, ' ').trim() || document.title || '';
    title = title.replace(/\s+/g, ' ').trim().slice(0, 300);

    let byline = metaContent('meta[name="author"]') || metaContent('meta[property="article:author"]');
    if (!byline) {
      let authorEl = null;
      try { authorEl = best.querySelector('[rel="author"], [class*="author" i], [class*="byline" i]'); } catch { authorEl = null; }
      if (authorEl) {
        const t = (authorEl.textContent || '').replace(/\s+/g, ' ').trim();
        if (t && t.length <= 90) byline = t;
      }
    }
    if (/^https?:\/\//i.test(byline)) byline = '';
    byline = byline.replace(/\s+/g, ' ').trim().slice(0, 100);

    const words = text.split(' ').filter(Boolean).length;
    const minutes = Math.max(1, Math.round(words / 180));
    const excerpt = text.length > 240 ? `${text.slice(0, 240).replace(/\s+\S*$/, '')}…` : text;

    return {
      ok: true,
      url,
      title,
      byline,
      site: location.hostname.replace(/^www\./i, ''),
      excerpt,
      contentHtml,
      wordCount: words,
      minutes,
    };
  }

  ipcRenderer.on('lume:reader', (_event, payload) => {
    const action = payload && payload.action;
    if (action !== 'extract') return;
    const purpose = payload && payload.purpose === 'save' ? 'save' : 'reader';
    let result;
    try { result = extractReadableArticle(); } catch { result = { ok: false, error: 'Не удалось разобрать страницу' }; }
    try { ipcRenderer.sendToHost('lume:reader-data', Object.assign({ purpose }, result)); } catch { /* ignore */ }
  });
})();

/* Встроенный переводчик: по запросу оболочки собираем текстовые узлы страницы и
   отдаём их в Lume (перевод идёт в главном процессе, без CORS), затем подменяем
   текст и умеем вернуть оригинал. Скрипты, стили, поля ввода и код не трогаем. */
(function installTranslator() {
  if (window.top !== window) return;

  const MAX_NODES = 1200;
  const MAX_CHARS = 60000;
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CODE', 'PRE', 'KBD', 'SAMP', 'VAR', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'EMBED', 'HEAD', 'TITLE', 'META', 'LINK', 'AUDIO', 'VIDEO']);

  const originalNodes = new Map(); // Text -> исходный nodeValue
  let collected = null; // { id, texts, byKey, nodes, chars }

  function collectTexts() {
    const byKey = new Map();
    const texts = [];
    let nodes = 0;
    let chars = 0;
    const body = document.body;
    if (!body) return { byKey, texts, nodes, chars };
    const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const value = node.nodeValue;
        if (!value) return NodeFilter.FILTER_REJECT;
        if (nodes >= MAX_NODES || chars >= MAX_CHARS) return NodeFilter.FILTER_REJECT;
        const key = value.replace(/\s+/g, ' ').trim();
        if (key.length < 2 || !/\p{L}/u.test(key)) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
        if (parent.isContentEditable) return NodeFilter.FILTER_REJECT;
        try {
          if (parent.closest('[translate="no"], .notranslate, [aria-hidden="true"]')) return NodeFilter.FILTER_REJECT;
        } catch { /* ignore */ }
        let style = null;
        try { style = window.getComputedStyle(parent); } catch { style = null; }
        if (style && (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse')) return NodeFilter.FILTER_REJECT;
        nodes += 1;
        chars += key.length;
        let list = byKey.get(key);
        if (!list) { list = []; byKey.set(key, list); texts.push(key); }
        list.push(node);
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walker.nextNode()) { /* acceptNode уже собрал узлы */ }
    return { byKey, texts, nodes, chars };
  }

  function restoreOriginals() {
    let restored = 0;
    for (const [node, value] of originalNodes) {
      try { if (node && node.isConnected) { node.nodeValue = value; restored += 1; } } catch { /* ignore */ }
    }
    originalNodes.clear();
    collected = null;
    return restored;
  }

  function applyTranslations(id, translations) {
    if (!collected || collected.id !== id) return { ok: false, error: 'Страница изменилась — запросите перевод заново' };
    if (!Array.isArray(translations)) return { ok: false, error: 'Нет перевода' };
    let translated = 0;
    let appliedNodes = 0;
    for (let i = 0; i < collected.texts.length; i += 1) {
      const key = collected.texts[i];
      const value = translations[i];
      if (typeof value !== 'string' || !value.trim() || value.trim() === key) continue;
      const list = collected.byKey.get(key) || [];
      let did = false;
      for (const node of list) {
        if (!node || !node.isConnected) continue;
        if (!originalNodes.has(node)) originalNodes.set(node, node.nodeValue);
        const orig = originalNodes.get(node) || '';
        const lead = (/^\s*/.exec(orig) || [''])[0];
        const tail = (/\s*$/.exec(orig) || [''])[0];
        node.nodeValue = lead + value.trim() + tail;
        did = true;
        appliedNodes += 1;
      }
      if (did) translated += 1;
    }
    return { ok: true, translated, nodes: appliedNodes };
  }

  ipcRenderer.on('lume:translate', (_event, payload) => {
    const p = payload && typeof payload === 'object' ? payload : {};
    const id = p.id;
    try {
      if (p.action === 'collect') {
        if (originalNodes.size) restoreOriginals();
        collected = collectTexts();
        collected.id = id;
        const lang = String((document.documentElement && document.documentElement.lang) || '').slice(0, 16).toLowerCase();
        try { ipcRenderer.sendToHost('lume:translate-page', { id, phase: 'collected', ok: true, lang, texts: collected.texts, nodes: collected.nodes, chars: collected.chars }); } catch { /* ignore */ }
        return;
      }
      if (p.action === 'apply') {
        const res = applyTranslations(id, p.translations);
        try { ipcRenderer.sendToHost('lume:translate-page', Object.assign({ id, phase: 'applied' }, res)); } catch { /* ignore */ }
        return;
      }
      if (p.action === 'restore') {
        const restored = restoreOriginals();
        try { ipcRenderer.sendToHost('lume:translate-page', { id, phase: 'restored', ok: true, restored }); } catch { /* ignore */ }
      }
    } catch (error) {
      try { ipcRenderer.sendToHost('lume:translate-page', { id, phase: 'error', ok: false, error: String((error && error.message) || error) }); } catch { /* ignore */ }
    }
  });
})();
