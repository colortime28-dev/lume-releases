/* ==========================================================================
   Lume · интерфейс браузера
   ========================================================================== */
(function () {
  'use strict';

  const CFG = window.LumeConfig;
  const { icon, logo } = window.LumeIcons;
  const api = window.lume;
  const IS_PRIVATE = !!api.isPrivate;
  const WEBVIEW_PARTITION = IS_PRIVATE ? 'lume-private' : 'persist:lume';
  const {
    clone, mergeDeep, FONTS, ENGINES, THEME_PRESETS, DEFAULT_THEME, DEFAULT_SETTINGS, STUDIO_TABS, STUDIO_SCHEMA,
    STUDIO_CUSTOM_FOLDERS, seasonalThemeId, MUSIC_PLAYERS, TRANSLATE_LANGS,
  } = CFG;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ------------------------------------------------------------------ */
  /*  DOM                                                                */
  /* ------------------------------------------------------------------ */

  const el = {
    topTabrow: $('#top-tabrow'), topTabs: $('#top-tabs'), topTabsShell: $('#top-tabs-shell'), topTabsLeft: $('#top-tabs-left'), topTabsRight: $('#top-tabs-right'),
    sidebarTabs: $('#sidebar-tabs'),
    topNewtab: $('#top-newtab'), sidebarNewtab: $('#sidebar-newtab'),
    sidebarCount: $('#sidebar-count'), sidebarCollapse: $('#sidebar-collapse'),
    sidebarStudio: $('#sidebar-studio'), sidebarDownloads: $('#sidebar-downloads'), sidebarDlDot: $('#sidebar-dl-dot'),
    sidebarMusic: $('#sidebar-music'),
    navBack: $('#nav-back'), navForward: $('#nav-forward'), navReload: $('#nav-reload'), reloadIcon: $('#reload-icon'), navHome: $('#nav-home'),
    omnibox: $('#omnibox'), siteIcon: $('#site-icon'), omniboxInput: $('#omnibox-input'), zoomBadge: $('#zoom-badge'),
    bookmarkBtn: $('#bookmark-btn'), omniboxPanel: $('#omnibox-panel'),
    btnDownloads: $('#btn-downloads'), dlDot: $('#dl-dot'), btnStudio: $('#btn-studio'), btnMusic: $('#btn-music'), btnExtensions: $('#btn-extensions'),
    btnPrivate: $('#btn-private'), btnAdblock: $('#btn-adblock'), btnVpn: $('#btn-vpn'), btnVault: $('#btn-vault'), btnPip: $('#btn-pip'), btnReader: $('#btn-reader'), btnTranslate: $('#btn-translate'), btnReading: $('#btn-reading'),
    btnSplit: $('#btn-split'), contentArea: $('#content-area'), splitPane: $('#split-pane'), splitView: $('#split-view'), splitEmpty: $('#split-empty'),
    splitInput: $('#split-input'), splitBack: $('#split-back'), splitForward: $('#split-forward'), splitReload: $('#split-reload'), splitClose: $('#split-close'),
    translateBar: $('#translate-bar'), translatePopup: $('#translate-popup'), vaultPanel: $('#vault-panel'),
    btnHistory: $('#btn-history'), sidebarHistory: $('#sidebar-history'), historyPanel: $('#history-panel'),
    readingPanel: $('#reading-panel'), sidebarReading: $('#sidebar-reading'), readerPage: $('#reader-page'),
    btnBookmarks: $('#btn-bookmarks'), sidebarBookmarks: $('#sidebar-bookmarks'),
    bookmarksBar: $('#bookmarks-bar'),
    winMin: $('#win-min'), winMax: $('#win-max'), winClose: $('#win-close'),
    startPage: $('#start-page'), views: $('#views'), errorPage: $('#error-page'), themeDecor: $('#theme-decor'),
    findBar: $('#find-bar'), findInput: $('#find-input'), findCount: $('#find-count'),
    findPrev: $('#find-prev'), findNext: $('#find-next'), findClose: $('#find-close'),
    downloadsPanel: $('#downloads-panel'), bookmarksPage: $('#bookmarks-page'), downloadsPage: $('#downloads-page'),
    studio: $('#studio'), musicPanel: $('#music-panel'),
    toasts: $('#toasts'), modalRoot: $('#modal-root'), bgFileInput: $('#bg-file-input'),
    credentialPrompt: $('#credential-prompt'),
    commandPalette: $('#command-palette'), paletteInput: $('#palette-input'), paletteResults: $('#palette-results'), paletteFoot: $('#palette-foot'),
    tabrowHintText: $('#tabrow-hint-text'),
  };
  let studioBody = null;

  /* ------------------------------------------------------------------ */
  /*  Состояние                                                          */
  /* ------------------------------------------------------------------ */

  const state = {
    settings: clone(DEFAULT_SETTINGS),
    customThemes: [],
    bookmarks: [],
    history: [],
    readingList: [],
    sessionSnapshots: [],
  };

  let tabs = [];
  let activeTabId = null;
  let tabSeq = 0;
  let closedTabs = [];
  let storeSession = null;
  let appInfo = null;

  let studioOpen = false;
  let studioSection = 'theme';
  let studioFolder = null; // открытая папка раздела «Своё»; null — список папок
  let studioBindings = [];
  let rowMeta = [];
  const extensionsState = { items: [], loaded: false, loading: false, store: { input: '', busy: false, error: '', message: '' } };
  const storePagePending = new WeakSet();
  const permissionsState = { items: [], loaded: false, loading: false };
  let adblockInfo = null;
  const autostartState = { status: null, busy: false, loaded: false };
  const defaultBrowserState = { status: null, busy: false, timer: null, ticks: 0 };
  const byedpiState = { status: null, busy: false, loaded: false, timer: null };
  const torState = { status: null, busy: false, cancelling: false, loaded: false, timer: null };
  const vpnState = { status: null, busy: false, loaded: false, timer: null, addBusy: false, addError: '' };
  const updaterState = { status: null, busy: false, notice: '', notifiedVersion: '' };
  const historyState = { open: false, query: '' };
  const readingListState = { open: false };
  let readerViewKey = '';
  let downloadsDirPath = '';
  let downloadsDefaultDir = '';
  let tabMenuEl = null;
  let editMenuEl = null;
  let appliedDecor = null;

  let linksEditing = false;
  let lastGreetingPeriod = null;
  let lastAutoGreetingPeriod = null;

  const omniboxState = { editing: false, mode: 'nav', initialUrl: '', items: [], activeIndex: 0, moved: false };
  const findState = { open: false, lastQuery: '', matches: 0, active: 0 };
  const paletteState = { open: false, mode: 'commands', query: '', items: [], active: 0 };

  // Интернет-подсказки: общий кеш для адресной строки и стартовой страницы.
  const NET_SUGGEST_DEBOUNCE = 130;
  const NET_SUGGEST_TTL = 10 * 60 * 1000;
  const NET_SUGGEST_FAIL_TTL = 20 * 1000;
  const NET_SUGGEST_MAX = 5;
  const NET_SUGGEST_MAX_CACHE = 80;
  const netSuggest = { cache: new Map(), inflight: new Map() };
  const omniboxNet = { timer: 0, pendingKey: '' };
  const startNet = { timer: 0, pendingKey: '' };
  const startSuggestState = { open: false, query: '', rawQuery: '', engine: '', items: [], activeIndex: 0, moved: false };

  // Перетаскивание вкладок: плавающая копия + плавное расступание (FLIP).
  let tabDrag = null;
  let tabDragSuppressClick = false;

  let downloads = [];
  let downloadsOpen = false;
  let downloadsRaf = 0;
  let downloadsPageOpen = false;
  const bookmarksState = { open: false, query: '', folder: 'all' };
  let isMaximized = false;
  let suspendTimer = null;
  let windowFocused = true;
  let musicPanelOpen = false;
  let vaultUI = null;
  let credentialPromptData = null;
  let credentialPromptTimer = null;
  let lastCredentialKey = '';
  let lastCredentialAt = 0;
  const vaultFillWaiters = new Map();

  let prevStartKey = null;
  let prevTabsKey = null;
  let prevBookmarksKey = null;
  let prevPageCssKey = null;
  let prevPageDarkKey = null;
  let prevMusicKey = null;
  let pageCssTimer = null;
  let pageDarkTimer = null;
  let tabScrollRaf = 0;
  let tabsResizeObserver = null;
  let lastRenderedActiveId = null;
  let tabsOverflowShown = false;

  let saveTimer = null;
  let modalOnClose = null;

  const applied = { opacity: null, alwaysOnTop: null };

  /* ------------------------------------------------------------------ */
  /*  Утилиты                                                            */
  /* ------------------------------------------------------------------ */

  const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch]);
  const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const uid = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function getByPath(obj, path) {
    return String(path).split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
  }
  function setByPath(obj, path, value) {
    const keys = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < keys.length - 1; i += 1) {
      if (!cur[keys[i]] || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
      cur = cur[keys[i]];
    }
    cur[keys[keys.length - 1]] = value;
  }

  const cloneValue = (value) => JSON.parse(JSON.stringify(value));

  function hexToRgb(hex) {
    let h = String(hex || '').trim().replace('#', '');
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 124, g: 108, b: 255 };
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  const rgbTriplet = (hex) => {
    const { r, g, b } = hexToRgb(hex);
    return `${r}, ${g}, ${b}`;
  };
  const rgba = (hex, alpha) => {
    const { r, g, b } = hexToRgb(hex);
    return `rgba(${r}, ${g}, ${b}, ${Number(alpha).toFixed(3)})`;
  };
  const toHex = (r, g, b) => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;
  const normalizeHex = (value, { allowShort = true } = {}) => {
    let h = String(value || '').trim().replace(/^#/, '');
    if (/^[0-9a-f]{6}$/i.test(h)) return `#${h.toLowerCase()}`;
    if (allowShort && /^[0-9a-f]{3}$/i.test(h)) return `#${h.split('').map((c) => c + c).join('').toLowerCase()}`;
    return null;
  };
  const mixHex = (a, b, t = 0.5) => {
    const A = hexToRgb(a);
    const B = hexToRgb(b);
    return toHex(A.r + (B.r - A.r) * t, A.g + (B.g - A.g) * t, A.b + (B.b - A.b) * t);
  };
  function relLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const lin = (v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  }
  const themeMode = (theme) => (relLuminance(theme.text) > 0.35 ? 'dark' : 'light');
  const pickOnAccent = (hex) => (relLuminance(hex) > 0.42 ? '#101321' : '#ffffff');

  function hslToHex(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const sat = clamp(s, 0, 100) / 100;
    const light = clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = light - c / 2;
    let r = 0; let g = 0; let b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    return toHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  function hashHue(text) {
    let h = 0;
    for (const ch of String(text || '')) h = (h * 31 + ch.codePointAt(0)) % 360;
    return h;
  }

  function isFileUrl(url) {
    return /^file:\/\//i.test(String(url || ''));
  }

  // Открыть в Lume можно http(s), исходный код, локальный файл (file://) и пустую страницу.
  function isOpenableUrl(url) {
    const value = String(url || '');
    return /^https?:\/\//i.test(value) || isViewSourceUrl(value) || isFileUrl(value) || value === 'about:blank';
  }

  // «C:\папка\file.html» и «\\server\share\file.html» → file:///C:/… / file://server/share/…
  function fileUrlFromLocalPath(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    const norm = text.replace(/\\/g, '/');
    if (/^\/\/[^/]+\/[^/]+/.test(norm)) {
      return `file://${norm.split('/').map((seg, i) => (i < 2 ? seg : encodeURIComponent(seg))).join('/')}`;
    }
    const parts = norm.split('/');
    const enc = parts.map((seg, i) => (i === 0 && /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg))).join('/');
    return `file:///${enc}`;
  }

  function hostOf(url) {
    try {
      const u = new URL(url);
      if (u.protocol === 'file:') {
        const parts = decodeURIComponent(u.pathname).split(/[\\/]/).filter(Boolean);
        return parts[parts.length - 1] || 'Локальный файл';
      }
      return u.hostname.replace(/^www\./i, '') || u.host || String(url);
    } catch {
      return String(url || '');
    }
  }

  function displayUrl(url) {
    const s = state.settings;
    if (!url) return '';
    if (isFileUrl(url)) {
      try { return decodeURIComponent(new URL(url).pathname).replace(/^\/([a-zA-Z]:)/, '$1'); } catch { return String(url); }
    }
    if (!s.layout.prettyUrls) return url;
    if (isViewSourceUrl(url)) return `view-source:${displayUrl(String(url).replace(/^view-source:/i, ''))}`;
    try {
      const u = new URL(url);
      const path = u.pathname === '/' ? '' : u.pathname;
      let pretty = `${u.host.replace(/^www\./i, '')}${path}${u.search}${u.hash}`;
      try { pretty = decodeURI(pretty); } catch { /* оставляем как есть */ }
      return pretty;
    } catch {
      return url;
    }
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n < 1024) return `${n} Б`;
    const units = ['КБ', 'МБ', 'ГБ', 'ТБ'];
    let value = n / 1024;
    let i = 0;
    while (value >= 1024 && i < units.length - 1) { value /= 1024; i += 1; }
    const rounded = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: value >= 100 ? 0 : 1 }).format(value);
    return `${rounded} ${units[i]}`;
  }

  function firstGrapheme(text) {
    const str = String(text || '').trim();
    if (!str) return '';
    try {
      if (window.Intl && Intl.Segmenter) {
        const seg = new Intl.Segmenter('ru', { granularity: 'grapheme' });
        const first = seg.segment(str)[Symbol.iterator]().next();
        if (!first.done) return first.value.segment;
      }
    } catch { /* ignore */ }
    return Array.from(str)[0] || '';
  }

  function debounce(fn, ms) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), ms);
    };
  }

  /* ------------------------------------------------------------------ */
  /*  Поиск и адреса                                                     */
  /* ------------------------------------------------------------------ */

  function normalizeInput(raw) {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (/^(lume:\/\/newtab|lume:\/\/start|about:newtab|about:home)$/i.test(text)) return { type: 'newtab' };
    // Путь к локальному файлу Windows: «C:\папка\index.html», «C:/папка/index.html», «\\server\share\index.html».
    // Проверяем до regex схемы: «C:\» иначе выглядит как схема «c:» и уходит в поиск.
    if (/^[a-zA-Z]:[\\/]/.test(text) || /^\\\\[^\\]+\\[^\\]+/.test(text)) {
      const fileUrl = fileUrlFromLocalPath(text);
      if (fileUrl) return { type: 'url', url: fileUrl };
    }
    const scheme = /^([a-z][a-z0-9+.-]*):(\/\/)?/i.exec(text);
    if (scheme) {
      const name = scheme[1].toLowerCase();
      if (name === 'http' || name === 'https') {
        try { return { type: 'url', url: new URL(text).href }; } catch { return { type: 'search', query: text }; }
      }
      if (name === 'file') {
        // Локальный файл: file:///C:/… или просто file:///путь.
        try {
          const u = new URL(text);
          if (u.protocol === 'file:') return { type: 'url', url: u.href };
        } catch { /* ниже — как поиск */ }
        return { type: 'blocked', scheme: name };
      }
      if (scheme[2] || text.includes('://')) {
        // Адреса со схемой, но не http(s): chrome-extension://, lume-ext://, javascript: и т.п.
        return { type: 'blocked', scheme: name };
      }
      return { type: 'search', query: text };
    }
    if (/^localhost(:\d+)?([\/?#].*)?$/i.test(text)
      || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?([\/?#].*)?$/.test(text)
      || /^\[[0-9a-f:]+\](:\d+)?([\/?#].*)?$/i.test(text)) {
      try { return { type: 'url', url: new URL(`http://${text}`).href }; } catch { /* fallthrough */ }
    }
    if (!/\s/.test(text) && !text.includes('@')) {
      const hostPart = text.split(/[\/?#]/)[0];
      if (hostPart.includes('.')) {
        try {
          const u = new URL(`https://${text}`);
          const labels = u.hostname.split('.');
          if (labels.length >= 2 && labels.every((l) => l.length > 0) && labels[labels.length - 1].length >= 2) {
            return { type: 'url', url: u.href };
          }
        } catch { /* это поисковый запрос */ }
      }
    }
    return { type: 'search', query: text };
  }

  function searchUrl(query) {
    const s = state.settings.search;
    const q = encodeURIComponent(String(query ?? ''));
    if (s.engine === 'custom') {
      let tpl = String(s.customUrl || '').trim();
      if (!tpl) tpl = ENGINES.google.url;
      else if (!/%s/.test(tpl)) tpl += (tpl.includes('?') ? '&' : '?') + 'q=%s';
      if (!/^https?:\/\//i.test(tpl)) tpl = `https://${tpl}`;
      try { return new URL(tpl.replace(/%s/g, q)).href; } catch { return ENGINES.google.url.replace('%s', q); }
    }
    const base = (ENGINES[s.engine] && ENGINES[s.engine].url) || ENGINES.google.url;
    return base.replace('%s', q);
  }

  function engineInfo() {
    const s = state.settings.search;
    if (s.engine === 'custom') {
      const name = (s.customName || '').trim() || 'Поиск';
      const glyph = Array.from(name)[0] || '?';
      return { name, glyph: glyph.toUpperCase(), color: '', placeholder: `Поиск: ${name} или адрес сайта` };
    }
    const e = ENGINES[s.engine] || ENGINES.google;
    return { name: e.name, glyph: e.glyph, color: e.color, placeholder: `Поиск: ${e.name} или адрес сайта` };
  }

  /* ------------------------------------------------------------------ */
  /*  Применение настроек                                                */
  /* ------------------------------------------------------------------ */

  function buildPageCss() {
    const s = state.settings;
    const t = s.theme;
    let css = '';
    if (s.behavior.customScrollbar) {
      css += `
::-webkit-scrollbar { width: 11px; height: 11px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: ${rgba(t.accent, 0.42)}; border-radius: 999px; border: 3px solid transparent; background-clip: content-box; }
::-webkit-scrollbar-thumb:hover { background: ${rgba(t.accent, 0.72)}; border: 3px solid transparent; background-clip: content-box; }
::selection { background: ${rgba(t.accent, 0.3)}; }
`;
    }
    if (s.behavior.smoothScroll) {
      css += '\nhtml { scroll-behavior: smooth; }\n@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }\n';
    }
    if (s.advanced.pageCss && s.advanced.pageCss.trim()) css += `\n${s.advanced.pageCss}\n`;
    return css;
  }

  function broadcastPageCss() {
    const css = buildPageCss();
    for (const tab of tabs) {
      if (tab.webview && tab.ready) {
        try { tab.webview.send('lume:page-style', css); } catch { /* вкладка уже закрывается */ }
      }
    }
  }

  function pageDarkConfig() {
    const dp = (state.settings.experimental && state.settings.experimental.darkPages) || {};
    return {
      enabled: !!dp.enabled,
      brightness: clamp(Number(dp.brightness) || 90, 50, 130),
      contrast: clamp(Number(dp.contrast) || 100, 60, 150),
      sepia: clamp(Number(dp.sepia) || 0, 0, 100),
    };
  }

  function broadcastPageDark() {
    const cfg = pageDarkConfig();
    for (const tab of tabs) {
      if (tab.webview && tab.ready) {
        try { tab.webview.send('lume:page-dark', cfg); } catch { /* вкладка уже закрывается */ }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Тематические украшения тем: Новый год, Зимняя сказка, Хэллоуин     */
  /* ------------------------------------------------------------------ */

  const THEME_DECOR_IDS = ['newyear', 'winter', 'halloween'];

  function decorNewYearHtml() {
    const colors = ['#f7c948', '#ef4444', '#34d399', '#38bdf8', '#f7c948', '#f472b6', '#ef4444'];
    // Гирлянда из четырёх провисающих участков под панелью инструментов.
    const xs = [8, 29, 50, 71, 92];
    let wire = '';
    let bulbs = '';
    let k = 0;
    for (let i = 0; i < xs.length - 1; i++) {
      const a = xs[i];
      const b = xs[i + 1];
      const mx = (a + b) / 2;
      wire += `M${a} 5 Q${mx} 46 ${b} 5 `;
      for (let j = 0; j < 4; j++) {
        const t = (j + 0.5) / 4;
        const x = (1 - t) * (1 - t) * a + 2 * (1 - t) * t * mx + t * t * b;
        const y = 5 + 82 * t * (1 - t) + 6;
        const color = colors[k % colors.length];
        bulbs += `<span class="ny-bulb decor-anim" style="left:${x.toFixed(2)}%;top:${y.toFixed(1)}px;--bulb:${color};--dur:${(2.2 + (k % 5) * 0.34).toFixed(2)}s;animation-delay:-${(k * 0.37).toFixed(2)}s"></span>`;
        k += 1;
      }
    }
    // Ёлочные шары на нитях по краям — свисают из-под панелей.
    const drops = [
      [4.5, 132, 34, '#f7c948', '#fff3c4', 3.4], [9.5, 184, 24, '#ef4444', '#ffd2d2', 4.1], [14.5, 154, 18, '#34d399', '#d1fae5', 3.8],
      [95.5, 144, 32, '#ef4444', '#ffd2d2', 3.6], [90.5, 196, 22, '#f7c948', '#fff3c4', 4.3], [85.5, 158, 17, '#38bdf8', '#e0f2fe', 3.9],
    ].map(([left, top, size, color, light, dur], i) => `<span class="ny-drop decor-anim" style="left:${left}%;--h:${top}px;--dur:${dur}s;animation-delay:-${(i * 0.9).toFixed(1)}s"><span class="ny-bauble" style="--size:${size}px;--ball:${color};--ball-light:${light}"></span></span>`).join('');
    // Золотые искры, медленно падающие сверху.
    const sparks = [
      [6, 13, 22, -4], [15, 10, 26, -17], [24, 12, 24, -9], [33, 9, 28, -21], [41, 11, 30, -13],
      [52, 10, 25, -5], [60, 13, 23, -19], [69, 9, 29, -11], [78, 12, 27, -23], [86, 10, 24, -7],
      [93, 14, 22, -15], [47, 8, 31, -25], [20, 8, 28, -2], [74, 8, 30, -18],
    ].map(([left, size, dur, delay], i) => `<span class="ny-spark decor-anim" style="left:${left}%;font-size:${size}px;--dur:${dur}s;animation-delay:${delay}s;--drift:${((i * 29) % 41) - 20}px">✦</span>`).join('');
    return `<div class="decor-newyear"><div class="ny-garland"><svg viewBox="0 0 100 50" preserveAspectRatio="none" aria-hidden="true"><path d="${wire}" fill="none" stroke="rgba(247,201,72,.5)" stroke-width="1.3" vector-effect="non-scaling-stroke"/></svg>${bulbs}</div>${drops}${sparks}</div>`;
  }

  function decorWinterHtml() {
    let dots = '';
    for (let i = 0; i < 30; i++) {
      const left = (i * 37 + 11) % 100;
      const size = 3 + ((i * 7) % 5);
      const dur = 10 + ((i * 5) % 11);
      const delay = -((i * 13) % 17) - 1;
      const drift = -26 + ((i * 19) % 53);
      const opacity = 0.45 + ((i * 11) % 40) / 100;
      dots += `<span class="snow-dot decor-anim" style="left:${left}%;width:${size}px;height:${size}px;opacity:${opacity.toFixed(2)};--drift:${drift}px;--dur:${dur}s;animation-delay:${delay}s"></span>`;
    }
    const flakes = [[6, 17, 18, -3, 9, 32], [17, 13, 21, -9, 11, 12], [31, 19, 23, -14, 8, 7], [47, 14, 16, -5, 10, 37], [62, 16, 22, -11, 9, 16], [77, 18, 24, -17, 12, 19], [89, 13, 19, -7, 9, 42], [94, 16, 22, -13, 10, 9], [54, 11, 20, -2, 8, 45], [23, 14, 21, -15, 9, 21]];
    const stars = flakes.map(([left, size, dur, delay, spin, spinDelay], i) => `<span class="snow-star decor-anim" style="left:${left}%;--size:${size}px;--dur:${dur}s;animation-delay:${delay}s;--drift:${((i * 23) % 31) - 15}px"><span class="snow-star-glyph decor-anim" style="--spin:${spin}s;animation-delay:-${spinDelay}s">❄</span></span>`).join('');
    return `<div class="decor-winter">${dots}${stars}</div>`;
  }

  function decorHalloweenHtml() {
    // Паутина в правом нижнем углу.
    const cx = 200;
    const cy = 200;
    const angles = [180, 195, 210, 225, 240, 255, 270];
    const rad = (deg) => (deg * Math.PI) / 180;
    let web = '';
    for (const a of angles) web += `<line x1="${cx}" y1="${cy}" x2="${(cx + 196 * Math.cos(rad(a))).toFixed(1)}" y2="${(cy + 196 * Math.sin(rad(a))).toFixed(1)}"/>`;
    for (const r of [38, 72, 106, 140, 174]) {
      for (let i = 0; i < angles.length - 1; i++) {
        const a1 = angles[i];
        const a2 = angles[i + 1];
        const x1 = cx + r * Math.cos(rad(a1));
        const y1 = cy + r * Math.sin(rad(a1));
        const x2 = cx + r * Math.cos(rad(a2));
        const y2 = cy + r * Math.sin(rad(a2));
        const am = (a1 + a2) / 2;
        const xm = cx + r * 0.93 * Math.cos(rad(am));
        const ym = cy + r * 0.93 * Math.sin(rad(am));
        web += `<path d="M${x1.toFixed(1)} ${y1.toFixed(1)} Q${xm.toFixed(1)} ${ym.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`;
      }
    }
    const webSvg = `<svg class="hw-web" viewBox="0 0 200 200" aria-hidden="true">${web}</svg>`;
    // Тыква-фонарь в левом нижнем углу.
    const pumpkin = `<svg class="hw-pumpkin decor-anim" viewBox="0 0 180 150" aria-hidden="true">
      <defs>
        <radialGradient id="hwPumpA" cx="45%" cy="35%" r="75%"><stop offset="0%" stop-color="#ffb347"/><stop offset="55%" stop-color="#ff7a1a"/><stop offset="100%" stop-color="#b23c08"/></radialGradient>
        <radialGradient id="hwPumpB" cx="50%" cy="36%" r="75%"><stop offset="0%" stop-color="#ffc45c"/><stop offset="58%" stop-color="#ff8a1f"/><stop offset="100%" stop-color="#c2410c"/></radialGradient>
        <linearGradient id="hwStem" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#65a30d"/><stop offset="100%" stop-color="#365314"/></linearGradient>
      </defs>
      <ellipse cx="54" cy="92" rx="38" ry="46" fill="url(#hwPumpA)"/>
      <ellipse cx="126" cy="92" rx="38" ry="46" fill="url(#hwPumpA)"/>
      <ellipse cx="90" cy="90" rx="46" ry="54" fill="url(#hwPumpB)"/>
      <path d="M82 44 C80 30 88 18 102 12 C98 24 98 36 104 46 Z" fill="url(#hwStem)"/>
      <path d="M62 82 L80 74 L75 96 Z" fill="#2a1035"/>
      <path d="M118 82 L100 74 L105 96 Z" fill="#2a1035"/>
      <path d="M86 98 L94 98 L90 106 Z" fill="#2a1035"/>
      <path d="M58 112 C66 106 72 114 78 110 C84 106 88 115 94 110 C100 106 106 114 114 110 C118 109 122 111 124 113 C120 126 108 130 98 127 C94 133 86 133 82 127 C72 130 62 125 58 112 Z" fill="#2a1035"/>
    </svg>`;
    const batPath = 'M32 10 C30 6 26 4 23 6 L21 11 C18 9 14 8 10 10 C7 11 4 13 1 17 C5 16 9 17 11 20 C8 20 6 22 5 25 C9 23 13 23 16 25 C14 27 14 29 15 31 C18 28 22 27 26 27 C28 28 31 29 32 31 C33 29 36 28 38 27 C42 27 46 28 49 31 C50 29 50 27 48 25 C51 23 55 23 59 25 C58 22 56 20 53 20 C55 17 59 16 63 17 C60 13 57 11 54 10 C50 8 46 9 43 11 L41 6 C38 4 34 6 32 10 Z';
    const bats = [[31, 52, 34, -26.8, -4], [72, 46, 42, -8.8, 3], [45, 38, 40, -10.3, -5], [64, 48, 46, -33.4, 2], [20, 34, 52, -33.5, 5]]
      .map(([top, size, dur, delay, dy]) => `<span class="hw-bat decor-anim" style="top:${top}%;--size:${size}px;--dur:${dur}s;animation-delay:${delay}s;--dy:${dy}vh"><svg viewBox="0 0 64 32" aria-hidden="true"><path d="${batPath}"/></svg></span>`).join('');
    let embers = '';
    for (let i = 0; i < 9; i++) {
      const left = 8 + ((i * 17) % 84);
      const dur = 7 + ((i * 3) % 7);
      const delay = -((i * 5) % 11);
      const drift = -22 + ((i * 13) % 45);
      embers += `<span class="hw-ember decor-anim" style="left:${left}%;--dur:${dur}s;animation-delay:${delay}s;--drift:${drift}px"></span>`;
    }
    return `<div class="decor-halloween">${webSvg}${pumpkin}${bats}${embers}</div>`;
  }

  function renderThemeDecor(decor) {
    if (!el.themeDecor) return;
    let html = '';
    if (decor === 'newyear') html = decorNewYearHtml();
    else if (decor === 'winter') html = decorWinterHtml();
    else if (decor === 'halloween') html = decorHalloweenHtml();
    if (el.themeDecor.dataset.kind !== decor) {
      el.themeDecor.dataset.kind = decor;
      el.themeDecor.innerHTML = html;
    }
  }

  // Украшение можно выбрать независимо от палитры: 'auto' берёт праздник по календарю.
  function resolveThemeDecor(theme) {
    const raw = theme && theme.decor;
    if (raw === 'auto') return seasonalThemeId();
    return THEME_DECOR_IDS.includes(raw) ? raw : '';
  }

  // Сезонная тема: при запуске (или при включении тумблера) сама включает
  // праздничный пресет по календарю, если выбранная дата попадает в сезон.
  function applySeasonalTheme({ silent = true } = {}) {
    if (!state.settings.theme.seasonal) return false;
    const id = seasonalThemeId();
    if (!id) return false;
    const preset = THEME_PRESETS.find((p) => p.id === id);
    if (!preset) return false;
    if (state.settings.themeId === id && !state.settings.customThemeId) return false;
    Object.assign(state.settings.theme, clone(preset.theme));
    state.settings.theme.decor = preset.theme.decor || '';
    state.settings.themeId = id;
    state.settings.customThemeId = null;
    if (!silent) toast(`Сезонная тема «${preset.name}» включена`, 'success', 'sparkles');
    return true;
  }

  function applySettings({ initial = false } = {}) {
    const s = state.settings;
    const t = s.theme;
    const mode = themeMode(t);
    const lite = !!(s.performance && s.performance.lite);
    const effGlow = lite ? false : t.glow;
    const effNoise = lite ? false : t.noise;
    const effAnimations = lite ? false : t.animations;
    const effOrbAnimation = effAnimations && !!t.orbAnimation;
    const root = document.documentElement;
    const set = (key, value) => root.style.setProperty(key, value);

    document.body.dataset.tabPosition = s.layout.tabPosition;
    document.body.dataset.tabStyle = s.layout.tabStyle;
    document.body.dataset.density = t.density;
    document.body.dataset.themeMode = mode;
    document.body.dataset.omniboxStyle = s.layout.omniboxStyle;
    document.body.dataset.closeMode = s.layout.closeMode;
    document.body.dataset.tabsCollapsed = String(!!s.layout.sidebarCollapsed);
    document.body.dataset.animations = String(!!effAnimations);
    document.body.dataset.orbAnim = String(effOrbAnimation);
    const decor = resolveThemeDecor(t);
    document.body.dataset.decor = decor;
    if (decor !== appliedDecor) {
      appliedDecor = decor;
      renderThemeDecor(decor);
    }
    document.body.classList.toggle('lite-mode', lite);
    document.body.classList.toggle('compact-toolbar', !!s.layout.compactToolbar);
    document.body.classList.toggle('no-studio-label', !s.layout.showStudioLabel);
    root.style.colorScheme = mode;

    set('--accent', t.accent);
    set('--accent-2', t.accent2);
    set('--on-accent', t.onAccent);
    set('--accent-rgb', rgbTriplet(t.accent));
    set('--accent-2-rgb', rgbTriplet(t.accent2));
    set('--accent-mix-rgb', rgbTriplet(mixHex(t.accent, t.accent2, 0.5)));
    set('--accent-soft', rgba(t.accent, mode === 'dark' ? 0.14 : 0.11));
    set('--accent-soft-strong', rgba(t.accent, mode === 'dark' ? 0.26 : 0.2));

    set('--bg', t.windowBg);
    set('--bg-2', t.backgroundType === 'solid' ? t.windowBg : t.windowBg2);
    set('--bg-angle', `${Number(t.bgAngle) || 0}deg`);
    const hasImage = t.backgroundType === 'image' && !!t.bgImage;
    set('--bg-image', hasImage ? `url("${String(t.bgImage).replace(/"/g, '%22')}")` : 'none');
    set('--bg-image-opacity', hasImage ? '1' : '0');
    set('--bg-dim', hasImage ? String(clamp(Number(t.bgDim) || 0, 0, 100) / 100) : '0');
    set('--bg-blur', hasImage ? `${clamp(Number(t.bgBlur) || 0, 0, 60)}px` : '0px');

    set('--text', t.text);
    set('--muted', t.muted);
    set('--muted-rgb', rgbTriplet(t.muted));

    set('--surface-rgb', rgbTriplet(t.surface));
    set('--surface-opacity', String(t.surfaceOpacity));
    const panelAlpha = lite ? clamp(t.surfaceOpacity + 0.25, 0.88, 0.98) : clamp(t.surfaceOpacity + 0.17, 0.2, 0.98);
    const studioAlpha = lite ? clamp(t.surfaceOpacity + 0.27, 0.94, 0.995) : clamp(t.surfaceOpacity + 0.23, 0.58, 0.985);
    const softAlpha = lite ? clamp(t.surfaceOpacity * 0.8 + 0.08, 0.5, 0.92) : clamp(t.surfaceOpacity * 0.6, 0.12, 0.85);
    set('--panel-bg', rgba(t.surface, panelAlpha));
    set('--studio-bg', rgba(t.surface, studioAlpha));
    set('--menu-bg', rgba(mixHex(t.surface, mode === 'dark' ? t.windowBg : '#ffffff', mode === 'dark' ? 0.24 : 0), lite ? 0.995 : 0.985));
    set('--panel-bg-soft', rgba(t.surface, softAlpha));
    set('--panel-border-soft', rgba(t.border, clamp(t.borderOpacity + (mode === 'dark' ? 0.07 : 0.16), 0, 1)));
    set('--group-bg', mode === 'dark' ? 'rgba(255, 255, 255, 0.035)' : 'rgba(255, 255, 255, 0.42)');
    set('--code-bg', mode === 'dark' ? 'rgba(0, 0, 0, 0.28)' : 'rgba(15, 23, 42, 0.045)');
    set('--option-bg', mode === 'dark' ? mixHex(t.surface, '#000000', 0.2) : '#ffffff');
    set('--field-bg', mode === 'dark' ? 'rgba(0, 0, 0, 0.22)' : 'rgba(255, 255, 255, 0.52)');
    set('--field-bg-focus', mode === 'dark' ? 'rgba(0, 0, 0, 0.34)' : 'rgba(255, 255, 255, 0.8)');
    set('--hover-bg', mode === 'dark' ? 'rgba(255, 255, 255, 0.07)' : 'rgba(15, 23, 42, 0.055)');
    set('--track-bg', mode === 'dark' ? 'rgba(255, 255, 255, 0.14)' : 'rgba(15, 23, 42, 0.12)');

    set('--border-color', rgba(t.border, t.borderOpacity));
    set('--border-w', `${t.borderWidth}px`);
    set('--tab-active-bg', rgba(t.activeTabBg, t.activeTabOpacity));
    set('--tab-active-text', t.activeTabText);
    set('--tab-shadow', `0 6px 16px rgba(0, 0, 0, ${mode === 'dark' ? 0.18 : 0.08})`);

    set('--radius', `${t.radius}px`);
    set('--radius-sm', `${Math.max(4, Math.round(t.radius * 0.64))}px`);
    set('--radius-md', `${Math.max(6, Math.round(t.radius * 0.88))}px`);
    set('--radius-xs', `${Math.max(4, Math.round(t.radius * 0.42))}px`);
    set('--radius-lg', `${t.radius + 8}px`);
    set('--btn-radius', `${t.buttonRadius}px`);
    set('--blur', `${lite ? 0 : t.blur}px`);

    const shadow = lite ? (Number(t.shadow) || 0) * 0.35 : (Number(t.shadow) || 0);
    const panelShade = mode === 'dark' ? 0.22 + shadow * 0.0026 : 0.07 + shadow * 0.0017;
    set('--shadow-panel', `0 ${16 + Math.round(shadow * 0.24)}px ${38 + Math.round(shadow * 0.56)}px rgba(0, 0, 0, ${panelShade.toFixed(3)})`);
    set('--shadow-soft', `0 8px 24px rgba(0, 0, 0, ${(panelShade * 0.6).toFixed(3)})`);
    set('--float-shadow', mode === 'dark' ? '0.28' : '0.12');

    set('--font-ui', (FONTS[t.fontUi] || FONTS.manrope).stack);
    set('--font-display', (FONTS[t.fontDisplay] || FONTS.unbounded).stack);
    set('--fs', `${t.fontSize}px`);
    set('--letter-spacing', `${t.letterSpacing}em`);
    set('--tab-transform', t.uppercaseTabs ? 'uppercase' : 'none');
    set('--icon-stroke', String(t.iconStroke));

    set('--tab-w', `${s.layout.tabWidth}px`);
    set('--sidebar-w', `${s.layout.sidebarWidth}px`);
    const densityMap = {
      compact: { tabs: '38px', toolbar: '44px' },
      comfortable: { tabs: '42px', toolbar: '50px' },
      spacious: { tabs: '46px', toolbar: '56px' },
    };
    const dens = densityMap[t.density] || densityMap.comfortable;
    set('--tabs-h', dens.tabs);
    set('--toolbar-h', dens.toolbar);

    const ob = s.layout.omniboxStyle;
    set('--omnibox-radius', ob === 'pill' ? '999px' : ob === 'rounded' ? `${Math.max(8, Math.round(t.radius * 0.72))}px` : '6px');
    set('--start-search-radius', ob === 'pill' ? '999px' : ob === 'rounded' ? `${Math.max(10, Math.round(t.radius * 0.9))}px` : `${Math.max(10, Math.round(t.radius * 0.55))}px`);

    const hasOrbs = t.backgroundType === 'aurora' && effGlow;
    set('--orb-opacity', hasOrbs ? String(clamp((t.glowStrength / 100) * (mode === 'dark' ? 0.68 : 0.62), 0, 1)) : '0');
    set('--noise-opacity', effNoise ? (mode === 'dark' ? '0.06' : '0.035') : '0');
    set('--vignette', lite ? '0' : mode === 'dark' ? '0.34' : '0.05');

    // Пользовательский CSS интерфейса
    let customStyle = document.getElementById('lume-custom-css');
    if (!customStyle) {
      customStyle = document.createElement('style');
      customStyle.id = 'lume-custom-css';
      document.head.appendChild(customStyle);
    }
    if (customStyle.textContent !== s.advanced.customCss) customStyle.textContent = s.advanced.customCss;

    // Окно
    if (applied.opacity !== t.opacity) {
      applied.opacity = t.opacity;
      api.window.setOpacity(t.opacity);
    }
    if (applied.alwaysOnTop !== s.layout.alwaysOnTop) {
      applied.alwaysOnTop = s.layout.alwaysOnTop;
      api.window.setAlwaysOnTop(!!s.layout.alwaysOnTop);
    }

    // Встроенный блокировщик рекламы: передаём настройки в главный процесс
    syncAdblockConfig();
    // Встроенный помощник Яндекс Музыки: состояние тумблера в главный процесс
    syncMusicHelperConfig();

    // Статичные элементы
    syncStaticUI();
    if (!s.layout.showDownloads && downloadsOpen) toggleDownloads(false);

    // Стартовая страница зависит от start/search
    const startKey = JSON.stringify({ start: s.start, search: s.search, editing: linksEditing });
    if (startKey !== prevStartKey) {
      prevStartKey = startKey;
      renderStartPage();
    }

    // Вкладки зависят от пары настроек
    const tabsKey = JSON.stringify({ fav: s.layout.showTabFavicons, title: s.start.tabTitle });
    if (tabsKey !== prevTabsKey) {
      prevTabsKey = tabsKey;
      renderTabs();
    }

    // CSS для сайтов
    const cssKey = [s.behavior.customScrollbar, s.behavior.smoothScroll, s.advanced.pageCss, t.accent, t.accent2].join('|');
    if (cssKey !== prevPageCssKey) {
      const first = prevPageCssKey === null;
      prevPageCssKey = cssKey;
      clearTimeout(pageCssTimer);
      if (first || initial) broadcastPageCss();
      else pageCssTimer = setTimeout(broadcastPageCss, 180);
    }

    // Экспериментальная тёмная тема для сайтов
    const darkKey = JSON.stringify(pageDarkConfig());
    if (darkKey !== prevPageDarkKey) {
      const first = prevPageDarkKey === null;
      prevPageDarkKey = darkKey;
      clearTimeout(pageDarkTimer);
      if (first || initial) broadcastPageDark();
      else pageDarkTimer = setTimeout(broadcastPageDark, 140);
    }

    syncOmniboxFromTab();
    syncStudioBindings();
    syncBackgroundTabActivity();
    if (!initial) {
      scrollActiveTabIntoView();
      scheduleTabScrollUpdate();
    }
  }

  function syncStaticUI() {
    const s = state.settings;
    const L = s.layout;
    el.navHome.hidden = !L.showHome;
    el.bookmarkBtn.hidden = !L.showBookmarkButton;
    el.btnDownloads.hidden = !L.showDownloads;
    el.sidebarDownloads.hidden = !L.showDownloads;
    el.btnMusic.hidden = !L.showMusicButton;
    if (el.btnPrivate) el.btnPrivate.hidden = IS_PRIVATE;
    if (el.btnExtensions) el.btnExtensions.hidden = IS_PRIVATE;
    if (el.btnVault) el.btnVault.hidden = IS_PRIVATE;
    if (el.btnAdblock) el.btnAdblock.hidden = IS_PRIVATE;
    if (el.btnVpn) el.btnVpn.hidden = IS_PRIVATE;
    updateAdblockButton();
    syncSidebarCollapseButton();
    syncMusicUI();

    el.bookmarksBar.hidden = !L.showBookmarksBar;
    if (L.showBookmarksBar) {
      const key = JSON.stringify(state.bookmarks);
      if (key !== prevBookmarksKey) {
        prevBookmarksKey = key;
        renderBookmarksBar();
      }
    }
  }

  function syncSidebarCollapseButton() {
    const { tabPosition, sidebarCollapsed } = state.settings.layout;
    let dir = 'chevron-left';
    if (tabPosition === 'right') dir = sidebarCollapsed ? 'chevron-left' : 'chevron-right';
    else dir = sidebarCollapsed ? 'chevron-right' : 'chevron-left';
    el.sidebarCollapse.innerHTML = icon(dir, 17);
    el.sidebarCollapse.title = sidebarCollapsed ? 'Развернуть панель вкладок' : 'Свернуть панель вкладок';
  }

  /* ------------------------------------------------------------------ */
  /*  Сохранение состояния                                               */
  /* ------------------------------------------------------------------ */

  function serializeStore() {
    const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.id === activeTabId));
    return {
      version: 3,
      settings: state.settings,
      customThemes: state.customThemes,
      bookmarks: state.bookmarks,
      history: state.history,
      readingList: state.readingList,
      sessionSnapshots: state.sessionSnapshots,
      downloads: downloadsForStore(),
      session: {
        tabs: tabs.map((tab) => ({
          url: tab.url || null,
          zoom: tab.zoom,
          title: tab.url ? tab.title || '' : '',
          titleOverride: tab.titleOverride || '',
          favicon: isSafeFavicon(tab.favicon) ? tab.favicon : '',
          pinned: !!tab.pinned,
          muted: !!tab.muted,
        })),
        activeIndex,
        savedAt: Date.now(),
      },
    };
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    saveTimer = null;
    // Приватное окно ничего не пишет на диск: ни настроек, ни истории, ни сессии.
    if (IS_PRIVATE) return;
    try { await api.store.save(serializeStore()); } catch (error) { console.warn('[Lume] Не удалось сохранить состояние', error); }
  }

  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (IS_PRIVATE) return;
    saveTimer = setTimeout(saveNow, 380);
  }

  function normalizePerformance(value) {
    const src = value && typeof value === 'object' ? value : {};
    return {
      lite: !!src.lite,
      pauseBackground: src.pauseBackground !== false,
      suspendInactive: src.suspendInactive !== false,
      suspendAfterMin: clamp(Math.round(Number(src.suspendAfterMin) || 5), 1, 30),
      maxLiveTabs: clamp(Math.round(Number(src.maxLiveTabs) || 4), 2, 8),
    };
  }

  function sanitizeMusicCustom(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const name = String(entry.name || '').trim().slice(0, 36);
      const parsed = normalizeInput(entry.url);
      if (!name || !parsed || parsed.type !== 'url') continue;
      let id = typeof entry.id === 'string' && /^mc-[\w-]+$/.test(entry.id) ? entry.id : uid('mc');
      while (seen.has(id)) id = uid('mc');
      seen.add(id);
      out.push({ id, name, url: parsed.url, emoji: firstGrapheme(String(entry.emoji || '').trim()) || '🎵' });
      if (out.length >= 16) break;
    }
    return out;
  }

  function normalizeMusicSettings(value) {
    const src = value && typeof value === 'object' ? value : {};
    const srcPlayers = src.players && typeof src.players === 'object' ? src.players : {};
    const players = {};
    for (const player of MUSIC_PLAYERS) {
      const fallback = !!(DEFAULT_SETTINGS.music && DEFAULT_SETTINGS.music.players && DEFAULT_SETTINGS.music.players[player.id]);
      players[player.id] = srcPlayers[player.id] === undefined ? fallback : !!srcPlayers[player.id];
    }
    return {
      showInSidebar: src.showInSidebar !== false,
      helper: src.helper !== false,
      players,
      custom: sanitizeMusicCustom(src.custom),
    };
  }

  function normalizeReaderSettings(value) {
    const src = value && typeof value === 'object' ? value : {};
    const theme = ['light', 'sepia', 'dark'].includes(src.theme) ? src.theme : 'sepia';
    const fontSize = clamp(Math.round(Number(src.fontSize) || 19), 16, 26);
    return { theme, fontSize };
  }

  function normalizeTranslateSettings(value) {
    const src = value && typeof value === 'object' ? value : {};
    const targetLang = TRANSLATE_LANGS.some((lang) => lang.id === src.targetLang) ? src.targetLang : 'ru';
    return { targetLang, showButton: src.showButton !== false };
  }

  function translatePrefs() {
    return normalizeTranslateSettings(state.settings.translate);
  }

  function translateLangName(id) {
    const code = String(id || '').toLowerCase();
    const found = TRANSLATE_LANGS.find((lang) => lang.id.toLowerCase() === code || lang.id.toLowerCase().split('-')[0] === code.split('-')[0]);
    return found ? found.label : String(id || '');
  }

  function readingMinutesLabel(minutes) {
    const n = Math.max(1, Math.round(Number(minutes) || 1));
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word = mod10 === 1 && mod100 !== 11 ? 'минута' : (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'минуты' : 'минут');
    return `${n} ${word}`;
  }

  function sanitizeReadingList(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const url = typeof entry.url === 'string' ? entry.url.trim() : '';
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({
        id: typeof entry.id === 'string' && /^rl-[\w-]+$/.test(entry.id) ? entry.id : uid('rl'),
        url,
        title: String(entry.title || hostOf(url)).replace(/\s+/g, ' ').trim().slice(0, 300) || hostOf(url),
        excerpt: String(entry.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 400),
        site: String(entry.site || hostOf(url)).trim().slice(0, 120) || hostOf(url),
        favicon: isSafeFavicon(entry.favicon) ? entry.favicon : '',
        minutes: clamp(Math.round(Number(entry.minutes) || 0), 0, 600),
        addedAt: Number(entry.addedAt) || Date.now(),
      });
      if (out.length >= 200) break;
    }
    return out;
  }

  // Снимок сессии: именованный набор вкладок, который можно сохранить и открыть позже,
  // не трогая текущие открытые вкладки.
  function sanitizeSessionSnapshots(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object') continue;
      const entryTabs = Array.isArray(entry.tabs) ? entry.tabs : [];
      const cleanTabs = entryTabs
        .map((t) => ({
          url: typeof t && t.url === 'string' ? t.url.trim() : (t && typeof t.url === 'string' ? t.url.trim() : ''),
          title: String((t && t.title) || '').slice(0, 300),
          pinned: !!(t && t.pinned),
        }))
        .filter((t) => /^https?:\/\//i.test(t.url))
        .slice(0, 300);
      if (!cleanTabs.length) continue;
      out.push({
        id: typeof entry.id === 'string' && /^snap-[\w-]+$/.test(entry.id) ? entry.id : uid('snap'),
        name: String(entry.name || '').trim().slice(0, 120) || 'Без названия',
        tabs: cleanTabs,
        createdAt: Number(entry.createdAt) || Date.now(),
      });
      if (out.length >= 100) break;
    }
    return out;
  }

  function saveSessionSnapshot(name) {
    const cleanName = String(name || '').trim().slice(0, 120) || `Снимок от ${new Date().toLocaleString('ru-RU')}`;
    const snapTabs = tabs.filter((t) => t.url).map((t) => ({ url: t.url, title: tabTitle(t), pinned: !!t.pinned }));
    if (!snapTabs.length) {
      toast('Нет открытых вкладок для сохранения', 'info', 'layers');
      return;
    }
    state.sessionSnapshots = [{ id: uid('snap'), name: cleanName, tabs: snapTabs, createdAt: Date.now() }, ...state.sessionSnapshots].slice(0, 100);
    scheduleSave();
    toast(`Снимок «${cleanName}» сохранён (${snapTabs.length} вкл.)`, 'success', 'layers');
  }

  function openSessionSnapshotModal() {
    const body = `<form id="session-snapshot-form" novalidate>
      <div class="field">
        <label class="field-label" for="session-snapshot-input">Название снимка</label>
        <input class="field-input" id="session-snapshot-input" maxlength="120" placeholder="Напр. «Работа», «Исследование»" autocomplete="off" spellcheck="false" autofocus data-select-on-focus="true">
        <div class="field-hint">Сохранится список из ${tabs.filter((t) => t.url).length} открытых вкладок.</div>
      </div>
    </form>`;
    const actions = `<button type="button" class="btn" data-modal-close>Отмена</button>
      <button type="submit" form="session-snapshot-form" class="btn primary">${icon('check', 16)}<span>Сохранить</span></button>`;
    showModal(modalShell({ iconName: 'layers', title: 'Сохранить снимок сессии', sub: 'Откроете позже весь набор вкладок заново.', body, actions }), (modal) => {
      const form = $('#session-snapshot-form', modal);
      const input = $('#session-snapshot-input', modal);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        saveSessionSnapshot(input.value);
        closeModal();
      });
    });
  }

  function restoreSessionSnapshot(id, { inNewWindow = false } = {}) {
    const snap = state.sessionSnapshots.find((s) => s.id === id);
    if (!snap) return;
    for (const t of snap.tabs) newTab({ url: t.url, pinned: !!t.pinned, focusWeb: false });
    toast(`Снимок «${snap.name}» восстановлен (${snap.tabs.length} вкл.)`, 'success', 'layers');
  }

  function deleteSessionSnapshot(id) {
    const snap = state.sessionSnapshots.find((s) => s.id === id);
    if (!snap) return;
    state.sessionSnapshots = state.sessionSnapshots.filter((s) => s.id !== id);
    scheduleSave();
    toast(`Снимок «${snap.name}» удалён`, 'info', 'x');
  }

  function openSessionSnapshotsListModal() {
    if (!state.sessionSnapshots.length) {
      toast('Нет сохранённых снимков сессии', 'info', 'layers');
      return;
    }
    const rows = state.sessionSnapshots.map((s) => `
      <div class="snapshot-row" data-snap-id="${esc(s.id)}">
        <div class="snapshot-row-main">
          <span class="snapshot-row-name">${esc(s.name)}</span>
          <span class="snapshot-row-meta">${s.tabs.length} вкл. · ${new Date(s.createdAt).toLocaleString('ru-RU')}</span>
        </div>
        <div class="snapshot-row-actions">
          <button type="button" class="btn ghost small" data-snap-action="open" title="Открыть снимок">${icon('external', 14)}<span>Открыть</span></button>
          <button type="button" class="btn ghost small danger" data-snap-action="delete" title="Удалить снимок">${icon('trash', 14)}</button>
        </div>
      </div>`).join('');
    const body = `<div class="snapshot-list">${rows}</div>`;
    const actions = `<button type="button" class="btn" data-modal-close>Закрыть</button>`;
    showModal(modalShell({ iconName: 'layers', title: 'Снимки сессии', sub: 'Выберите снимок, чтобы открыть его вкладки.', body, actions }), (modal) => {
      modal.addEventListener('click', (event) => {
        const actionEl = event.target.closest('[data-snap-action]');
        if (!actionEl) return;
        const row = actionEl.closest('.snapshot-row');
        const id = row && row.dataset.snapId;
        if (!id) return;
        const action = actionEl.dataset.snapAction;
        if (action === 'open') { restoreSessionSnapshot(id); closeModal(); }
        else if (action === 'delete') {
          deleteSessionSnapshot(id);
          row.remove();
          if (!state.sessionSnapshots.length) closeModal();
        }
      });
    });
  }

  function applyLoadedStore(saved) {
    const src = saved && typeof saved === 'object' ? saved : {};
    const incoming = src.settings && typeof src.settings === 'object' ? src.settings : {};
    const settings = mergeDeep(DEFAULT_SETTINGS, incoming);
    settings.theme = mergeDeep(DEFAULT_THEME, incoming.theme || {});
    settings.layout = mergeDeep(DEFAULT_SETTINGS.layout, incoming.layout || {});
    settings.start = mergeDeep(DEFAULT_SETTINGS.start, incoming.start || {});
    settings.search = mergeDeep(DEFAULT_SETTINGS.search, incoming.search || {});
    settings.behavior = mergeDeep(DEFAULT_SETTINGS.behavior, incoming.behavior || {});
    // Раньше «Открыть новую вкладку» было значением по умолчанию и попало в старые профили.
    // Если пользователь ещё не выбирал режим запуска явно, включаем восстановление вкладок.
    const startupChosen = !!(incoming.behavior && incoming.behavior.startupChosen === true);
    const storeVersion = Number(src.version) || 0;
    if (!startupChosen && (storeVersion < 3 || settings.behavior.startup !== 'restore')) {
      settings.behavior.startup = 'restore';
    }
    if (settings.behavior.startup !== 'restore' && settings.behavior.startup !== 'newtab') settings.behavior.startup = 'restore';
    settings.behavior.startupChosen = startupChosen;
    const incomingDownloadsDir = incoming.downloads && typeof incoming.downloads.dir === 'string' ? incoming.downloads.dir.trim() : '';
    settings.downloads = { dir: incomingDownloadsDir };
    const incomingPrivacy = incoming.privacy && typeof incoming.privacy === 'object' ? incoming.privacy : {};
    settings.privacy = {
      blockAds: !!incomingPrivacy.blockAds,
      adblockAllowlist: Array.isArray(incomingPrivacy.adblockAllowlist)
        ? Array.from(new Set(incomingPrivacy.adblockAllowlist
          .map((h) => String(h || '').trim().toLowerCase().replace(/^\*\./, '').replace(/:\d+$/, ''))
          .filter((h) => /^[a-z0-9.-]+$/.test(h)))).slice(0, 200)
        : [],
      clearHistoryOnExit: incomingPrivacy.clearHistoryOnExit === true,
    };
    const incomingBypass = incoming.bypass && typeof incoming.bypass === 'object' ? incoming.bypass : {};
    settings.bypass = {
      byedpi: incomingBypass.byedpi === true,
      tor: incomingBypass.tor === true,
      vpn: incomingBypass.vpn === true,
    };
    const incomingVpn = incoming.vpn && typeof incoming.vpn === 'object' ? incoming.vpn : {};
    settings.vpn = {
      profiles: Array.isArray(incomingVpn.profiles)
        ? incomingVpn.profiles.filter((p) => p && typeof p === 'object' && typeof p.id === 'string' && p.server && p.server_port).slice(0, 200)
        : [],
      activeProfileId: typeof incomingVpn.activeProfileId === 'string' ? incomingVpn.activeProfileId : '',
      subscriptions: Array.isArray(incomingVpn.subscriptions)
        ? incomingVpn.subscriptions
          .filter((s) => s && typeof s === 'object' && typeof s.id === 'string' && typeof s.url === 'string')
          .slice(0, 50)
          .map((s) => ({ id: s.id, url: s.url, name: typeof s.name === 'string' ? s.name : '', addedAt: Number(s.addedAt) || 0 }))
        : [],
    };
    settings.performance = normalizePerformance(incoming.performance);
    settings.music = normalizeMusicSettings(incoming.music);
    settings.reader = normalizeReaderSettings(incoming.reader);
    settings.translate = normalizeTranslateSettings(incoming.translate);
    settings.advanced = mergeDeep(DEFAULT_SETTINGS.advanced, incoming.advanced || {});
    settings.start.quickLinks = sanitizeQuickLinks(incoming.start && incoming.start.quickLinks);
    state.customThemes = sanitizeCustomThemes(src.customThemes);
    if (settings.themeId && !THEME_PRESETS.some((p) => p.id === settings.themeId)) settings.themeId = null;
    if (settings.customThemeId && !state.customThemes.some((t) => t.id === settings.customThemeId)) settings.customThemeId = null;
    if (settings.customThemeId) settings.themeId = null;
    state.settings = settings;
    state.bookmarks = Array.isArray(src.bookmarks)
      ? src.bookmarks.filter((b) => b && typeof b.url === 'string' && /^https?:\/\//i.test(b.url)).slice(0, 2000).map((b) => ({
        id: typeof b.id === 'string' && b.id ? b.id : uid('bm'),
        title: String(b.title || hostOf(b.url)).slice(0, 300),
        url: b.url,
        favicon: isSafeFavicon(b.favicon) ? b.favicon : '',
        folder: normalizeBookmarkFolder(b.folder),
        addedAt: Number(b.addedAt) || Date.now(),
      }))
      : [];
    state.history = IS_PRIVATE ? [] : Array.isArray(src.history)
      ? src.history.filter((h) => h && typeof h.url === 'string' && /^https?:\/\//i.test(h.url)).slice(0, 300).map((h) => ({
        url: h.url,
        title: String(h.title || hostOf(h.url)).slice(0, 300),
        favicon: isSafeFavicon(h.favicon) ? h.favicon : '',
        visitedAt: Number(h.visitedAt) || Date.now(),
      }))
      : [];
    state.readingList = sanitizeReadingList(src.readingList);
    state.sessionSnapshots = sanitizeSessionSnapshots(src.sessionSnapshots);
    // История загрузок переживает перезапуск; прерванные при закрытии Lume помечаются как «interrupted».
    downloads = sanitizeStoredDownloads(src.downloads);
    // Приватное окно не восстанавливает вкладки обычной сессии — стартует с одной чистой вкладки.
    storeSession = !IS_PRIVATE && src.session && typeof src.session === 'object' ? src.session : null;
  }

  function sanitizeCustomThemes(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const entry of list) {
      if (!entry || typeof entry !== 'object' || !entry.theme || typeof entry.theme !== 'object') continue;
      const id = typeof entry.id === 'string' && entry.id ? entry.id : uid('ct');
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        name: String(entry.name || 'Моя тема').trim().slice(0, 36) || 'Моя тема',
        theme: mergeDeep(DEFAULT_THEME, entry.theme),
        createdAt: Number(entry.createdAt) || Date.now(),
      });
      if (out.length >= 40) break;
    }
    return out;
  }

  function sanitizeQuickLinks(list) {
    if (!Array.isArray(list)) return clone(DEFAULT_SETTINGS.start.quickLinks);
    const seen = new Set();
    const out = [];
    for (const link of list) {
      if (!link || typeof link !== 'object') continue;
      const title = String(link.title || '').trim().slice(0, 40);
      const parsed = normalizeInput(link.url);
      if (!title || !parsed || parsed.type !== 'url') continue;
      let id = typeof link.id === 'string' && link.id ? link.id : uid('ql');
      while (seen.has(id)) id = uid('ql');
      seen.add(id);
      out.push({ id, title, url: parsed.url, emoji: firstGrapheme(link.emoji) || '🌐' });
      if (out.length >= 24) break;
    }
    return out;
  }

  function isSafeFavicon(value) {
    return typeof value === 'string' && /^(https?:\/\/|data:image\/)/i.test(value);
  }

  function normalizeBookmarkFolder(value) {
    return String(value == null ? '' : value).split('/').map((part) => part.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 8).join(' / ').slice(0, 300);
  }

  // Вкладка с исходным кодом страницы: Chromium умеет открывать view-source:https://… в webview.
  function isViewSourceUrl(url) {
    return /^view-source:https?:\/\//i.test(String(url || ''));
  }

  function sourcePageTitle(url) {
    try {
      const parsed = new URL(String(url || '').replace(/^view-source:/i, ''));
      const host = parsed.hostname.replace(/^www\./i, '');
      const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
      return `Исходный код: ${host}${path}`.slice(0, 160);
    } catch {
      return 'Исходный код';
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Тосты                                                              */
  /* ------------------------------------------------------------------ */

  function toast(message, type = 'info', iconName = '') {
    const node = document.createElement('div');
    node.className = `toast ${type}`;
    const ic = iconName || (type === 'success' ? 'check' : type === 'error' || type === 'warn' ? 'alert' : 'info');
    node.innerHTML = `<span class="toast-icon">${icon(ic, 14)}</span><span>${esc(message)}</span>`;
    el.toasts.appendChild(node);
    while (el.toasts.children.length > 3) el.toasts.firstElementChild.remove();
    setTimeout(() => {
      node.classList.add('out');
      setTimeout(() => node.remove(), 280);
    }, 3300);
  }

  /* ------------------------------------------------------------------ */
  /*  Модальные окна                                                     */
  /* ------------------------------------------------------------------ */

  function modalShell({ iconName = 'sparkles', title, sub = '', body, actions, hideError = false }) {
    return `<div class="modal-backdrop" data-modal-backdrop>
      <div class="modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <div class="modal-head">
          <div class="modal-art">${icon(iconName, 19)}</div>
          <div class="modal-titles">
            <div class="modal-title">${esc(title)}</div>
            ${sub ? `<div class="modal-sub">${esc(sub)}</div>` : ''}
          </div>
          <button type="button" class="modal-x" data-modal-close aria-label="Закрыть">${icon('x', 16)}</button>
        </div>
        ${body || ''}
        ${hideError ? '' : '<div class="modal-error" id="modal-error"></div>'}
        <div class="modal-actions">${actions || ''}</div>
      </div>
    </div>`;
  }

  function showModal(html, onReady, onClose) {
    el.modalRoot.innerHTML = html;
    el.modalRoot.classList.add('open');
    modalOnClose = onClose || null;
    const focusable = $('[autofocus]', el.modalRoot) || $('input, button, select, textarea', el.modalRoot);
    if (focusable) {
      setTimeout(() => {
        try {
          // Не перехватываем фокус, если пользователь (или автозаполнение) уже перешёл в другое поле окна.
          const active = document.activeElement;
          if (active && active !== focusable && el.modalRoot.contains(active)) return;
          focusable.focus();
          if (focusable.dataset && focusable.dataset.selectOnFocus === 'true') focusable.select();
        } catch { /* ignore */ }
      }, 30);
    }
    if (onReady) onReady($('.modal', el.modalRoot));
  }

  function closeModal() {
    if (!el.modalRoot.classList.contains('open')) return;
    el.modalRoot.classList.remove('open');
    el.modalRoot.innerHTML = '';
    const cb = modalOnClose;
    modalOnClose = null;
    if (cb) cb();
  }

  function openConfirmModal({ iconName = 'alert', title, sub = '', text, confirmLabel = 'Подтвердить', cancelLabel = 'Отмена', danger = true, onConfirm, onCancel }) {
    let confirmed = false;
    const actions = `<button type="button" class="btn" data-modal-close autofocus>${esc(cancelLabel)}</button>
      <button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-confirm>${esc(confirmLabel)}</button>`;
    showModal(modalShell({ iconName, title, sub, body: `<p class="modal-text">${esc(text)}</p>`, actions, hideError: true }), (modal) => {
      $('[data-confirm]', modal).addEventListener('click', () => {
        confirmed = true;
        closeModal();
        if (onConfirm) onConfirm();
      });
    }, () => { if (!confirmed && onCancel) onCancel(); });
  }

  /* ------------------------------------------------------------------ */
  /*  Вкладки и веб-страницы                                             */
  /* ------------------------------------------------------------------ */

  function activeTab() {
    return tabs.find((tab) => tab.id === activeTabId) || null;
  }

  function tabTitle(tab) {
    if (!tab) return '';
    if (tab.titleOverride) return tab.titleOverride;
    if (!tab.url) return (state.settings.start.tabTitle || '').trim() || 'Новая вкладка';
    return tab.title || hostOf(tab.url) || 'Страница';
  }

  function newTabRecord({ url = null, zoomFactor = null, title = '', favicon = '', suspended = false, pinned = false, titleOverride = '', muted = false } = {}) {
    tabSeq += 1;
    const tab = {
      id: `tab-${tabSeq}`,
      url: null,
      title: title || '',
      titleOverride: typeof titleOverride === 'string' ? titleOverride.trim().slice(0, 120) : '',
      pinned: !!pinned,
      muted: !!muted,
      audible: false,
      favicon: isSafeFavicon(favicon) ? favicon : '',
      readerState: null,
      readerPending: false,
      autoReader: false,
      translateState: null,
      translatePending: false,
      translateRequestId: 0,
      loading: false,
      canGoBack: false,
      canGoForward: false,
      zoom: zoomFactor !== null ? clamp(zoomFactor, 0.5, 2) : state.settings.behavior.pageZoom / 100,
      webview: null,
      ready: false,
      pendingUrl: null,
      error: null,
      focusOnReady: false,
      suspended: false,
      paused: false,
      lastActiveAt: Date.now(),
    };
    tabs.push(tab);
    if (url && (/^https?:\/\//i.test(url) || isViewSourceUrl(url) || isFileUrl(url))) {
      tab.url = url;
      tab.title = title || (isViewSourceUrl(url) ? sourcePageTitle(url) : hostOf(url));
      if (suspended) {
        // Восстановленная фоновая вкладка: не создаём webview, пока пользователь не откроет её.
        tab.suspended = true;
        tab.loading = false;
      } else {
        tab.loading = true;
        attachWebview(tab, url);
      }
    }
    return tab;
  }

  function attachWebview(tab, url) {
    const wv = document.createElement('webview');
    wv.setAttribute('partition', WEBVIEW_PARTITION);
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('src', url);
    wv.dataset.tabId = tab.id;
    tab.webview = wv;
    tab.ready = false;
    tab.pendingUrl = null;
    tab.suspended = false;
    tab.paused = false;
    bindWebviewEvents(tab, wv);
    el.views.appendChild(wv);
  }

  function bindWebviewEvents(tab, wv) {
    const isActive = () => activeTabId === tab.id;
    const mainFrame = (event) => event.isMainFrame !== false;

    // Сообщения из webview-preload: Ctrl + колесо и штатная кнопка Chrome Web Store.
    wv.addEventListener('ipc-message', (event) => {
      if (event.channel === 'lume:activity-query') {
        syncTabActivity(tab, { force: true });
        return;
      }
      if (event.channel === 'lume:music-helper-query') {
        try { wv.send('lume:music-helper', musicHelperConfigPayload()); } catch { /* ignore */ }
        return;
      }
      if (event.channel === 'lume:page-dark-query') {
        try { wv.send('lume:page-dark', pageDarkConfig()); } catch { /* ignore */ }
        return;
      }
      if (event.channel === 'lume:ctrl-wheel') {
        const delta = event.args && event.args[0] ? Number(event.args[0].delta) : 0;
        if (!delta) return;
        const now = Date.now();
        if (now - (tab.lastWheelZoom || 0) < 70) return;
        tab.lastWheelZoom = now;
        if (!isActive()) return;
        changeZoom(delta < 0 ? 0.1 : -0.1);
        return;
      }
      const payload = event.args && event.args[0] ? event.args[0] : {};
      if (event.channel === 'lume:credential-capture') handleCredentialCapture(payload);
      else if (event.channel === 'lume:vault-fill-result') handleVaultFillResult(payload);
      else if (event.channel === 'lume:video-state') handleVideoState(tab, payload);
      else if (event.channel === 'lume:pip-request') { if (activeTabId === tab.id) toggleActivePictureInPicture(); }
      else if (event.channel === 'lume:store-query') handleStoreQuery(wv, payload.id);
      else if (event.channel === 'lume:store-install') installStoreFromPage(wv, payload.id, payload.name);
      else if (event.channel === 'lume:reader-data') handleReaderData(tab, payload);
      else if (event.channel === 'lume:translate-page') handleTranslatePage(tab, payload);
    });

    wv.addEventListener('dom-ready', () => {
      tab.ready = true;
      tab.videoState = null;
      if (isActive()) { updatePipButton(); updateReaderButton(); updateTranslateButton(); }
      syncTabNav(tab);
      applyTabZoom(tab);
      syncTabActivity(tab, { force: true });
      applyTabMute(tab);
      syncTabAudio(tab);
      try { wv.send('lume:page-style', buildPageCss()); } catch { /* ignore */ }
      try { wv.send('lume:page-dark', pageDarkConfig()); } catch { /* ignore */ }
      try { wv.send('lume:music-helper', musicHelperConfigPayload()); } catch { /* ignore */ }
      try { wv.send('lume:store-allowed', { allowed: !IS_PRIVATE }); } catch { /* ignore */ }
      try { wv.send('lume:store-refresh'); } catch { /* ignore */ }
      if (tab.pendingUrl) {
        const pending = tab.pendingUrl;
        tab.pendingUrl = null;
        tab.loading = true;
        safeLoad(wv, pending);
      }
      if (isActive()) {
        syncOmniboxFromTab();
        updateToolbar();
      }
      renderTabs();
    });

    wv.addEventListener('did-start-loading', () => {
      tab.loading = true;
      if (tab.videoState) {
        tab.videoState = null;
        if (isActive()) updatePipButton();
      }
      // Новая страница в этой вкладке — читалка и «режим чтения» сбрасываются.
      if (tab.readerState || tab.readerPending) {
        tab.readerState = null;
        tab.readerPending = false;
        if (isActive()) { readerViewKey = ''; renderReaderPage(); updateReaderButton(); }
      }
      // Новая страница — перевод сбрасывается (оригинал приходит с новой страницей).
      if (tab.translateState || tab.translatePending) {
        tab.translateState = null;
        tab.translatePending = false;
        tab.translateRequestId = 0;
        if (isActive()) { renderTranslateBar(); updateTranslateButton(); hideTranslatePopup(); }
      }
      syncTabActivity(tab);
      if (tab.error) { tab.error = null; if (isActive()) renderErrorPage(); }
      renderTabs();
      if (isActive()) updateToolbar();
    });

    wv.addEventListener('did-stop-loading', () => {
      tab.loading = false;
      syncTabNav(tab);
      applyTabZoom(tab);
      syncTabActivity(tab);
      renderTabs();
      if (isActive()) {
        updateToolbar();
        if (tab.focusOnReady) {
          tab.focusOnReady = false;
          focusWebview(tab);
        }
      }
    });

    wv.addEventListener('media-started-playing', () => { syncTabAudio(tab); syncTabActivity(tab, { force: true }); });
    wv.addEventListener('media-paused', () => { syncTabAudio(tab); syncTabActivity(tab, { force: true }); });

    wv.addEventListener('did-start-navigation', (event) => {
      if (!mainFrame(event)) return;
      const url = event.url || '';
      if (!/^https?:\/\//i.test(url) && !isFileUrl(url)) return;
      // Адрес и заголовок обновляем только после реального перехода (did-navigate):
      // так клик по ссылке-скачиванию не меняет адрес страницы и название вкладки.
      if (findState.open && isActive()) closeFindBar({ refocus: false });
    });

    wv.addEventListener('did-navigate', (event) => {
      const url = event.url || '';
      // Chromium сообщает о переходе по view-source: как об обычной навигации на исходный
      // http-адрес. Сохраняем view-source-адрес вкладки, чтобы адресная строка, история
      // и сессия не теряли режим просмотра исходного кода.
      let shownUrl = '';
      try { shownUrl = wv.getURL() || ''; } catch { shownUrl = ''; }
      if (isViewSourceUrl(shownUrl)) {
        tab.url = shownUrl;
        tab.error = null;
        tab.loading = false;
        syncTabNav(tab);
        if (isActive()) {
          renderErrorPage();
          syncOmniboxFromTab();
          updateZoomBadge();
        }
        renderTabs();
        scheduleSave();
        return;
      }
      if (url === 'about:blank') {
        resetTabToNewTab(tab);
        return;
      }
      if (!/^https?:\/\//i.test(url) && !isFileUrl(url)) return;
      tab.url = url;
      tab.error = null;
      tab.loading = false;
      syncTabNav(tab);
      addHistory(url, tab.title || hostOf(url), tab.favicon);
      if (isActive()) {
        captureNavigationFromTab();
        renderErrorPage();
        syncOmniboxFromTab();
        updateZoomBadge();
        updateReaderButton();
        updateTranslateButton();
      }
      renderTabs();
      scheduleSave();
    });

    wv.addEventListener('did-navigate-in-page', (event) => {
      if (!mainFrame(event)) return;
      if (isViewSourceUrl(tab.url)) return;
      const url = event.url || '';
      if (!/^https?:\/\//i.test(url) && !isFileUrl(url)) return;
      tab.url = url;
      try { wv.send('lume:store-refresh'); } catch { /* ignore */ }
      syncTabNav(tab);
      addHistory(url, tab.title || hostOf(url), tab.favicon);
      if (isActive()) {
        syncOmniboxFromTab();
        updateZoomBadge();
      }
      renderTabs();
      scheduleSave();
    });

    wv.addEventListener('page-title-updated', (event) => {
      if (isViewSourceUrl(tab.url)) {
        tab.title = sourcePageTitle(tab.url);
        renderTabs();
        if (isActive()) updateWindowTitle();
        return;
      }
      const title = String(event.title || '').trim();
      if (!title) return;
      tab.title = title;
      if (tab.url) updateHistory(tab.url, { title, favicon: tab.favicon });
      renderTabs();
      if (isActive()) updateWindowTitle();
      scheduleSave();
    });

    wv.addEventListener('page-favicon-updated', (event) => {
      const favs = Array.isArray(event.favicons) ? event.favicons.filter(isSafeFavicon) : [];
      if (!favs.length) return;
      tab.favicon = favs[favs.length - 1];
      if (tab.url) updateHistory(tab.url, { favicon: tab.favicon });
      renderTabs();
      scheduleSave();
    });

    wv.addEventListener('did-finish-load', () => {
      applyTabZoom(tab);
      syncTabNav(tab);
      syncTabAudio(tab);
      try { wv.send('lume:page-style', buildPageCss()); } catch { /* ignore */ }
      try { wv.send('lume:page-dark', pageDarkConfig()); } catch { /* ignore */ }
      try { wv.send('lume:music-helper', musicHelperConfigPayload()); } catch { /* ignore */ }
      if (isActive()) {
        renderErrorPage();
        updateToolbar();
        updateZoomBadge();
        updateReaderButton();
      }
      // Переход из списка для чтения: сразу открываем читалку, когда статья загрузилась.
      if (tab.autoReader) {
        tab.autoReader = false;
        setTimeout(() => {
          if (tab.webview && tab.ready && activeTabId === tab.id && /^https?:\/\//i.test(tab.url || '')) requestReaderExtract(tab, 'reader');
        }, 260);
      }
      renderTabs();
    });

    wv.addEventListener('did-fail-load', (event) => {
      if (!mainFrame(event)) return;
      if (event.errorCode === -3) return; // ERR_ABORTED — обычная отмена навигации
      const failedUrl = event.validatedURL || tab.url;
      if (!failedUrl || (!/^https?:\/\//i.test(failedUrl) && !isFileUrl(failedUrl))) return;
      tab.loading = false;
      syncTabActivity(tab);
      tab.error = { code: Number(event.errorCode) || 0, description: event.errorDescription || 'ERR_FAILED', url: failedUrl };
      if (tab.url !== failedUrl) {
        tab.url = failedUrl;
        tab.title = hostOf(failedUrl);
        tab.favicon = '';
      }
      tab.canGoBack = false;
      tab.canGoForward = false;
      syncTabNav(tab);
      renderTabs();
      if (isActive()) {
        renderErrorPage();
        syncOmniboxFromTab();
      }
    });

    wv.addEventListener('found-in-page', (event) => {
      if (!findState.open || activeTabId !== tab.id) return;
      const result = event.result || {};
      findState.matches = Number(result.matches) || 0;
      findState.active = Number(result.activeMatchOrdinal) || 0;
      updateFindCount();
    });

    wv.addEventListener('render-process-gone', () => {
      tab.loading = false;
      tab.error = { code: 0, description: 'RENDER_PROCESS_GONE', url: tab.url };
      renderTabs();
      if (isActive()) {
        renderErrorPage();
        updateToolbar();
      }
    });
  }

  function captureNavigationFromTab() {
    const tab = activeTab();
    if (tab && tab.focusOnReady) {
      tab.focusOnReady = false;
      focusWebview(tab);
    }
  }

  function focusWebview(tab) {
    if (!tab || !tab.webview || !tab.ready || activeTabId !== tab.id) return;
    requestAnimationFrame(() => {
      try { tab.webview.focus(); } catch { /* ignore */ }
    });
  }

  function syncTabNav(tab) {
    if (!tab || !tab.webview) {
      if (tab) { tab.canGoBack = false; tab.canGoForward = false; }
      return;
    }
    try {
      tab.canGoBack = !!tab.webview.canGoBack();
      tab.canGoForward = !!tab.webview.canGoForward();
    } catch {
      tab.canGoBack = false;
      tab.canGoForward = false;
    }
  }

  function safeLoad(wv, url) {
    try {
      const result = wv.loadURL(url);
      if (result && typeof result.catch === 'function') result.catch(() => { /* ошибка придёт в did-fail-load */ });
      return true;
    } catch {
      return false;
    }
  }

  function applyTabZoom(tab) {
    if (!tab || !tab.webview || !tab.ready) return;
    try { tab.webview.setZoomFactor(tab.zoom); } catch { /* ignore */ }
  }

  function isTabAudible(tab) {
    try {
      return !!(tab && tab.webview && tab.webview.isCurrentlyAudible && tab.webview.isCurrentlyAudible());
    } catch {
      return false;
    }
  }

  function applyTabMute(tab) {
    if (!tab || !tab.webview) return;
    try { tab.webview.setAudioMuted(!!tab.muted); } catch { /* webview ещё не готов */ }
  }

  function syncTabAudio(tab) {
    if (!tab) return;
    const audible = isTabAudible(tab);
    if (tab.audible === audible) return;
    tab.audible = audible;
    renderTabs();
    scheduleSuspendCheck(300);
  }

  function toggleTabMute(tabId) {
    const tab = tabs.find((item) => item.id === tabId);
    if (!tab) return;
    tab.muted = !tab.muted;
    applyTabMute(tab);
    renderTabs();
    scheduleSave();
    toast(tab.muted ? 'Звук вкладки выключен' : 'Звук вкладки включён', 'info', tab.muted ? 'volume-x' : 'volume');
  }

  // webview.isCurrentlyAudible() ловит и Web Audio, для которого media-события
  // webview не всегда приходят, поэтому раз в секунду сверяем состояние значков.
  function syncAudioIndicators() {
    for (const tab of tabs) {
      if (tab.webview) syncTabAudio(tab);
    }
  }

  function togglePinTab(tabId) {
    const tab = tabs.find((item) => item.id === tabId);
    if (!tab) return;
    tab.pinned = !tab.pinned;
    const from = tabs.findIndex((item) => item.id === tabId);
    if (from >= 0) {
      const [moved] = tabs.splice(from, 1);
      if (tab.pinned) {
        tabs.unshift(moved);
      } else {
        let insertAt = 0;
        while (insertAt < tabs.length && tabs[insertAt].pinned) insertAt += 1;
        tabs.splice(insertAt, 0, moved);
      }
    }
    renderTabs();
    scheduleSave();
    toast(tab.pinned ? 'Вкладка закреплена' : 'Вкладка откреплена', 'info', 'pin');
  }

  function openRenameTabModal(tabId) {
    const tab = tabs.find((item) => item.id === tabId);
    if (!tab) return;
    const current = tabTitle(tab);
    const body = `<form id="tab-rename-form" novalidate>
      <div class="field">
        <label class="field-label" for="tab-rename-input">Название вкладки</label>
        <input class="field-input" id="tab-rename-input" maxlength="120" value="${esc(tab.titleOverride || '')}" placeholder="${esc(current)}" autocomplete="off" spellcheck="false" autofocus data-select-on-focus="true">
        <div class="field-hint">Оставьте поле пустым, чтобы вернуть исходный заголовок сайта.</div>
      </div>
    </form>`;
    const actions = `<button type="button" class="btn" data-modal-close>Отмена</button>
      <button type="submit" form="tab-rename-form" class="btn primary">${icon('check', 16)}<span>Сохранить</span></button>`;
    showModal(modalShell({ iconName: 'edit', title: 'Переименовать вкладку', sub: 'Своё название сохранится за вкладкой до закрытия.', body, actions }), (modal) => {
      const form = $('#tab-rename-form', modal);
      const input = $('#tab-rename-input', modal);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const target = tabs.find((item) => item.id === tabId);
        if (!target) { closeModal(); return; }
        target.titleOverride = input.value.trim().slice(0, 120);
        closeModal();
        renderTabs();
        updateWindowTitle();
        scheduleSave();
      });
    });
  }

  function shouldPauseTab(tab) {
    const p = state.settings.performance || {};
    if (p.pauseBackground === false) return false;
    if (!tab || !tab.webview) return false;
    if (tab.id === activeTabId) return false;
    if (tab.loading || tab.suspended) return false;
    return !isTabAudible(tab);
  }

  // Сообщает preload вкладки, что она в фоне: таймеры, rAF и сайт ставятся на паузу.
  function syncTabActivity(tab, { force = false } = {}) {
    if (!tab || !tab.webview) return;
    const paused = shouldPauseTab(tab);
    if (!force && tab.paused === paused) return;
    try {
      tab.webview.send('lume:activity', paused);
      tab.paused = paused;
    } catch { /* webview ещё не готов — повторим на dom-ready */ }
  }

  function syncBackgroundTabActivity({ force = false } = {}) {
    for (const tab of tabs) syncTabActivity(tab, { force });
  }

  function perfSettings() {
    const p = state.settings.performance || {};
    return {
      enabled: p.suspendInactive !== false,
      afterMin: clamp(Number(p.suspendAfterMin) || 5, 1, 30),
      maxLive: clamp(Number(p.maxLiveTabs) || 4, 2, 8),
    };
  }

  // Выгружает фоновую вкладку из памяти: webview удаляется, адрес и заголовок остаются.
  function suspendTab(tab) {
    if (!tab || !tab.webview || tab.id === activeTabId || tab.loading || tab.suspended) return false;
    if (isTabAudible(tab)) return false;
    try {
      tab.webview.classList.remove('active');
      tab.webview.remove();
    } catch { /* ignore */ }
    tab.webview = null;
    if (tab.split) { detachSplitWebview(tab, { keepUrl: false }); tab.split = null; }
    tab.ready = false;
    tab.pendingUrl = null;
    tab.loading = false;
    tab.canGoBack = false;
    tab.canGoForward = false;
    tab.focusOnReady = false;
    tab.error = null;
    tab.paused = false;
    tab.audible = false;
    tab.suspended = true;
    return true;
  }

  // Возвращает выгруженную вкладку к жизни: создаёт webview и запускает загрузку её адреса.
  function unsuspendTab(tab) {
    if (!tab || !tab.url || tab.webview) return false;
    tab.suspended = false;
    tab.error = null;
    tab.loading = true;
    tab.ready = false;
    tab.focusOnReady = true;
    attachWebview(tab, tab.url);
    if (tab.id === activeTabId) tab.webview.classList.add('active');
    return true;
  }

  // Вызывается по таймеру и после переключения вкладок: следит за лимитом живых webview
  // и выгружает давно неактивные вкладки. Вкладки со звуком не трогает.
  function maybeSuspendTabs() {
    const p = perfSettings();
    syncBackgroundTabActivity();
    if (!p.enabled) return 0;
    let changed = 0;
    const now = Date.now();
    const limitMs = p.afterMin * 60000;
    for (const tab of tabs) {
      if (tab.id === activeTabId || !tab.webview || tab.loading || tab.suspended) continue;
      if (tab.lastActiveAt && now - tab.lastActiveAt > limitMs && suspendTab(tab)) changed += 1;
    }
    const countLive = () => tabs.filter((tab) => tab.webview).length;
    while (countLive() > p.maxLive) {
      const candidates = tabs
        .filter((tab) => tab.webview && tab.id !== activeTabId && !tab.loading && !tab.suspended)
        .sort((a, b) => (a.lastActiveAt || 0) - (b.lastActiveAt || 0));
      let suspendedOne = false;
      for (const tab of candidates) {
        if (countLive() <= p.maxLive) break;
        if (suspendTab(tab)) { changed += 1; suspendedOne = true; }
      }
      if (!suspendedOne) break;
    }
    if (changed) {
      renderTabs();
      updateToolbar();
      updateWindowTitle();
      scheduleSave();
    }
    return changed;
  }

  function scheduleSuspendCheck(delay = 900) {
    clearTimeout(suspendTimer);
    suspendTimer = setTimeout(() => { maybeSuspendTabs(); }, delay);
  }

  function suspendInactiveNow() {
    let count = 0;
    for (const tab of tabs) {
      if (tab.id === activeTabId || !tab.webview) continue;
      if (suspendTab(tab)) count += 1;
    }
    if (count) {
      renderTabs();
      updateToolbar();
      scheduleSave();
    }
    return count;
  }

  function syncWindowActivity() {
    document.body.classList.toggle('window-inactive', !windowFocused || document.hidden);
  }

  function newTab({ url = null, activate = true, focus = true, focusStart = false, focusWeb = false, zoomFactor = null, background = false, pinned = false, titleOverride = '', muted = false } = {}) {
    if (url) {
      const parsed = typeof url === 'string' && !/^https?:\/\//i.test(url) && !isViewSourceUrl(url) && !isFileUrl(url) ? normalizeInput(url) : null;
      if (parsed) {
        if (parsed.type === 'search') url = searchUrl(parsed.query);
        else if (parsed.type === 'url') url = parsed.url;
        else url = null;
      }
    }
    const tab = newTabRecord({ url, zoomFactor, pinned, titleOverride, muted });
    if (pinned) {
      const index = tabs.findIndex((item) => item.id === tab.id);
      if (index > 0) tabs.unshift(...tabs.splice(index, 1));
    }
    if (url && (focus || focusWeb)) tab.focusOnReady = true;
    if (!url) {
      linksEditing = false;
      lastGreetingPeriod = null;
      renderStartPage();
    }
    const shouldActivate = activate && !background;
    if (shouldActivate || !activeTabId) {
      setActiveTab(tab.id, { focusStart: focusStart || (!url && focus), focusWeb: focusWeb || (!!url && focus) });
    } else {
      renderTabs();
    }
    scheduleSave();
    scheduleSuspendCheck(1500);
    return tab;
  }

  function closeTab(id) {
    const index = tabs.findIndex((tab) => tab.id === id);
    if (index < 0) return;
    const tab = tabs[index];
    if (tab.url) {
      closedTabs.unshift({ url: tab.url, title: tabTitle(tab), zoom: tab.zoom });
      closedTabs = closedTabs.slice(0, 12);
    }
    const wasActive = activeTabId === tab.id;
    if (wasActive && findState.open) closeFindBar({ refocus: false });
    if (tab.webview) {
      tab.webview.classList.remove('active');
      try { tab.webview.remove(); } catch { /* ignore */ }
      tab.webview = null;
    }
    if (tab.split) { detachSplitWebview(tab, { keepUrl: false }); tab.split = null; }
    tab.audible = false;
    tabs.splice(index, 1);
    if (!tabs.length) {
      const fresh = newTabRecord({});
      activeTabId = null;
      setActiveTab(fresh.id, { focusStart: true });
    } else if (wasActive) {
      activeTabId = null;
      const next = tabs[Math.min(index, tabs.length - 1)];
      setActiveTab(next.id);
    } else {
      renderTabs();
      syncSplitPane();
    }
    scheduleSave();
    scheduleSuspendCheck(1200);
  }

  function closeActiveTab() {
    if (activeTabId) closeTab(activeTabId);
  }

  function closeTabsByIds(ids, { activateId = null } = {}) {
    const closing = new Set((ids || []).filter((id) => tabs.some((tab) => tab.id === id)));
    if (!closing.size) return;
    const activeIndex = Math.max(0, tabs.findIndex((tab) => tab.id === activeTabId));
    const closingActive = closing.has(activeTabId);
    for (const tab of tabs) {
      if (!closing.has(tab.id)) continue;
      if (tab.url) {
        closedTabs.unshift({ url: tab.url, title: tabTitle(tab), zoom: tab.zoom });
        closedTabs = closedTabs.slice(0, 12);
      }
      if (tab.webview) {
        tab.webview.classList.remove('active');
        try { tab.webview.remove(); } catch { /* ignore */ }
        tab.webview = null;
      }
      if (tab.split) { detachSplitWebview(tab, { keepUrl: false }); tab.split = null; }
      tab.audible = false;
    }
    tabs = tabs.filter((tab) => !closing.has(tab.id));
    if (!tabs.length) {
      if (findState.open) closeFindBar({ refocus: false });
      activeTabId = null;
      const fresh = newTabRecord({});
      setActiveTab(fresh.id, { focusStart: true });
    } else if (activateId && tabs.some((tab) => tab.id === activateId)) {
      if (closingActive && findState.open) closeFindBar({ refocus: false });
      activeTabId = null;
      setActiveTab(activateId);
    } else if (closingActive || !tabs.some((tab) => tab.id === activeTabId)) {
      if (findState.open) closeFindBar({ refocus: false });
      activeTabId = null;
      setActiveTab(tabs[Math.min(activeIndex, tabs.length - 1)].id);
    } else {
      renderTabs();
    }
    scheduleSave();
    scheduleSuspendCheck(1200);
  }

  function closeTabMenu() {
    if (!tabMenuEl) return;
    try { tabMenuEl.remove(); } catch { /* ignore */ }
    tabMenuEl = null;
  }

  function openTabMenu(tabId, x, y) {
    closeTabMenu();
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const index = tabs.findIndex((t) => t.id === tabId);
    const items = [
      { action: 'pin', icon: 'pin', label: tab.pinned ? 'Открепить вкладку' : 'Закрепить вкладку' },
      { action: 'rename', icon: 'edit', label: 'Переименовать вкладку…' },
      { action: 'mute', icon: tab.muted ? 'volume' : 'volume-x', label: tab.muted ? 'Включить звук вкладки' : 'Выключить звук вкладки' },
      { action: 'duplicate', icon: 'copy', label: 'Дублировать вкладку', disabled: !tab.url },
      tab.id === activeTabId
        ? { action: 'split-active', icon: 'split', label: tab.split ? 'Закрыть разделение экрана' : 'Открыть вторую страницу рядом' }
        : { action: 'split', icon: 'split', label: 'Открыть рядом (разделить экран)', disabled: !tab.url },
      { sep: true },
      { action: 'close', icon: 'x', label: 'Закрыть вкладку', hint: 'Ctrl+W' },
      { action: 'close-others', icon: 'layers', label: 'Закрыть другие вкладки', disabled: tabs.length <= 1 },
      { action: 'close-left', icon: 'chevron-left', label: 'Закрыть вкладки слева', disabled: index <= 0 },
      { action: 'close-right', icon: 'chevron-right', label: 'Закрыть вкладки справа', disabled: index >= tabs.length - 1 },
      { sep: true },
      { action: 'close-all', icon: 'trash', label: 'Закрыть все вкладки', danger: true },
    ];
    const menu = document.createElement('div');
    menu.className = 'tab-menu glass-panel';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Действия с вкладкой');
    menu.innerHTML = items.map((item) => {
      if (item.sep) return '<div class="tab-menu-sep" role="separator"></div>';
      return `<button type="button" class="tab-menu-item${item.danger ? ' danger' : ''}" role="menuitem" data-tab-menu-action="${item.action}"${item.disabled ? ' disabled' : ''}>${icon(item.icon, 15)}<span class="tab-menu-label">${esc(item.label)}</span>${item.hint ? `<span class="tab-menu-hint">${esc(item.hint)}</span>` : ''}</button>`;
    }).join('');
    menu.addEventListener('click', (event) => {
      const item = event.target.closest('[data-tab-menu-action]');
      if (!item || item.disabled) return;
      const action = item.dataset.tabMenuAction;
      closeTabMenu();
      runTabMenuAction(action, tabId);
    });
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const left = clamp(x, 8, Math.max(8, window.innerWidth - rect.width - 8));
    const top = y + rect.height > window.innerHeight - 8 ? Math.max(8, y - rect.height) : y;
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    tabMenuEl = menu;
  }

  function closeEditMenu() {
    if (!editMenuEl) return;
    try { editMenuEl.remove(); } catch { /* ignore */ }
    editMenuEl = null;
  }

  function openEditMenu(payload) {
    if (!payload) return;
    closeEditMenu();
    closeTabMenu();
    const flags = payload.editFlags || {};
    const items = [];
    if (payload.isEditable) {
      items.push(
        { action: 'undo', icon: 'undo', label: 'Отменить', hint: 'Ctrl+Z', disabled: !flags.canUndo },
        { action: 'redo', icon: 'redo', label: 'Повторить', hint: 'Ctrl+Y', disabled: !flags.canRedo },
        { sep: true },
        { action: 'cut', icon: 'cut', label: 'Вырезать', hint: 'Ctrl+X', disabled: !flags.canCut },
        { action: 'copy', icon: 'copy', label: 'Копировать', hint: 'Ctrl+C', disabled: !flags.canCopy },
        { action: 'paste', icon: 'paste', label: 'Вставить', hint: 'Ctrl+V', disabled: !flags.canPaste },
        { action: 'delete', icon: 'trash', label: 'Удалить', hint: 'Del', disabled: !flags.canDelete },
        { sep: true },
        { action: 'selectAll', icon: 'select-all', label: 'Выделить всё', hint: 'Ctrl+A', disabled: !flags.canSelectAll },
      );
    } else if (payload.hasSelection) {
      items.push({ action: 'copy', icon: 'copy', label: 'Копировать', hint: 'Ctrl+C' });
    } else {
      return;
    }
    const menu = document.createElement('div');
    menu.className = 'edit-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', 'Редактирование текста');
    menu.innerHTML = items.map((item) => {
      if (item.sep) return '<div class="edit-menu-sep" role="separator"></div>';
      return `<button type="button" class="edit-menu-item" role="menuitem" tabindex="-1" data-edit-menu-action="${item.action}"${item.disabled ? ' disabled' : ''}>${icon(item.icon, 15)}<span class="edit-menu-label">${esc(item.label)}</span>${item.hint ? `<span class="edit-menu-hint">${esc(item.hint)}</span>` : ''}</button>`;
    }).join('');
    // Не даём кнопкам меню забрать фокус у поля: команда выполняется в нём же.
    menu.addEventListener('mousedown', (event) => event.preventDefault());
    menu.addEventListener('contextmenu', (event) => event.preventDefault());
    menu.addEventListener('click', (event) => {
      const item = event.target.closest('[data-edit-menu-action]');
      if (!item || item.disabled) return;
      const action = item.dataset.editMenuAction;
      closeEditMenu();
      if (api.contextMenu && api.contextMenu.run) api.contextMenu.run(action);
    });
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const x = Number(payload.x) || 0;
    const y = Number(payload.y) || 0;
    const left = clamp(x, 8, Math.max(8, window.innerWidth - rect.width - 8));
    const preferredTop = y + rect.height > window.innerHeight - 8 ? y - rect.height : y;
    const top = clamp(preferredTop, 8, Math.max(8, window.innerHeight - rect.height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    editMenuEl = menu;
  }

  function runTabMenuAction(action, tabId) {
    const tab = tabs.find((t) => t.id === tabId);
    if (!tab) return;
    const index = tabs.findIndex((t) => t.id === tabId);
    if (action === 'pin') { togglePinTab(tabId); return; }
    if (action === 'rename') { openRenameTabModal(tabId); return; }
    if (action === 'mute') { toggleTabMute(tabId); return; }
    if (action === 'duplicate') {
      if (!tab.url) return;
      newTab({ url: tab.url, zoomFactor: tab.zoom, focusWeb: true, pinned: tab.pinned, titleOverride: tab.titleOverride, muted: tab.muted });
      return;
    }
    if (action === 'split-active') {
      if (tab.split) { closeSplit(tab); return; }
      // У активной вкладки: пустая правая половина, фокус в её адресную строку.
      toggleSplitView();
      return;
    }
    if (action === 'split') {
      if (!tab.url) return;
      const current = activeTab();
      if (!current) return;
      if (!current.split) {
        current.split = { url: '', title: '', webview: null, ready: false, loading: false, canGoBack: false, canGoForward: false, zoom: 1 };
        syncSplitPane();
        openSplitUrl(current, tab.url);
        closeTab(tabId);
      } else {
        closeTab(tabId);
      }
      return;
    }
    if (action === 'close') { closeTab(tabId); return; }
    if (action === 'close-others') {
      closeTabsByIds(tabs.filter((t) => t.id !== tabId).map((t) => t.id), { activateId: tabId });
      return;
    }
    if (action === 'close-left') {
      closeTabsByIds(tabs.slice(0, index).map((t) => t.id));
      return;
    }
    if (action === 'close-right') {
      closeTabsByIds(tabs.slice(index + 1).map((t) => t.id));
      return;
    }
    if (action === 'close-all') {
      closeTabsByIds(tabs.map((t) => t.id));
    }
  }

  function reopenClosedTab() {
    const entry = closedTabs.shift();
    if (!entry) {
      toast('Нет недавно закрытых вкладок', 'info', 'history');
      return;
    }
    linksEditing = false;
    newTab({ url: entry.url, zoomFactor: entry.zoom, focusWeb: true });
  }

  function setActiveTab(id, { focusStart = false, focusWeb = false, initial = false } = {}) {
    const target = tabs.find((tab) => tab.id === id);
    if (!target) return;
    closeStartSuggestions();
    if (activeTabId && activeTabId !== id && findState.open) closeFindBar({ refocus: false });
    const prev = activeTab();
    activeTabId = id;
    target.lastActiveAt = Date.now();
    if (target.url && !target.webview && target.suspended) unsuspendTab(target);
    if (prev && prev.webview && prev.id !== id) {
      try { prev.webview.blur(); } catch { /* ignore */ }
    }
    // Разделение экрана привязано к вкладке: у предыдущей выгружаем правую страницу
    // (адрес остаётся, при возврате она поднимется заново), у новой — показываем.
    if (prev && prev.id !== id && prev.split) detachSplitWebview(prev, { keepUrl: true });
    hideOmniboxPanel();
    if (downloadsOpen) toggleDownloads(false);
    if (historyState.open) toggleHistory(false);
    if (readingListState.open) toggleReadingPanel(false);
    if (linksEditing) {
      linksEditing = false;
      renderStartPage();
    }
    lastGreetingPeriod = null;
    if (!target.url) {
      const startInput = $('#start-search-input', el.startPage);
      if (startInput) startInput.value = '';
    }

    for (const tab of tabs) {
      if (tab.webview) tab.webview.classList.toggle('active', tab.id === id);
    }
    syncBackgroundTabActivity();
    showActiveTabContent();
    syncSplitPane();
    renderTabs();
    syncOmniboxFromTab();
    updateZoomBadge();
    updateDownloadIndicators();
    updateAdblockButton();

    if (!initial) {
      if (!target.url) {
        focusStartSearch();
      } else if (target.webview && target.ready) {
        focusWebview(target);
      } else if (target.webview) {
        target.focusOnReady = true;
      }
    }
    if (focusStart && !target.url) focusStartSearch();
    if (focusWeb && target.webview && target.ready) focusWebview(target);
    scheduleSave();
    scheduleSuspendCheck();
  }

  function showActiveTabContent() {
    const tab = activeTab();
    const isStart = !tab || !tab.url;
    el.startPage.hidden = !isStart;
    for (const item of tabs) {
      if (item.webview) item.webview.classList.toggle('active', !!tab && item.id === tab.id);
    }
    updatePipButton();
    updateReaderButton();
    updateTranslateButton();
    updateSplitButton();
    renderTranslateBar();
    renderReaderPage();
    renderErrorPage();
  }

  /* ------------------------------------------------------------------ */
  /*  Разделение экрана (Split View): вкладка слева, вторая страница справа */
  /* ------------------------------------------------------------------ */

  function updateSplitButton() {
    if (!el.btnSplit) return;
    const tab = activeTab();
    const active = !!(tab && tab.split);
    el.btnSplit.hidden = !tab;
    el.btnSplit.classList.toggle('active', active);
    el.btnSplit.setAttribute('aria-pressed', String(active));
    const label = active ? 'Закрыть разделение экрана (Ctrl+Shift+S)' : 'Разделить экран (Ctrl+Shift+S)';
    el.btnSplit.title = label;
    el.btnSplit.setAttribute('aria-label', label);
  }

  function syncSplitBar(sp) {
    if (el.splitBack) el.splitBack.disabled = !(sp && sp.webview && sp.canGoBack);
    if (el.splitForward) el.splitForward.disabled = !(sp && sp.webview && sp.canGoForward);
    if (el.splitReload) el.splitReload.disabled = !(sp && sp.webview);
    if (el.splitInput && document.activeElement !== el.splitInput) {
      el.splitInput.value = sp && sp.url ? displayUrl(sp.url) : '';
    }
  }

  // Приводит панель разделения в соответствие с активной вкладкой.
  function syncSplitPane() {
    const tab = activeTab();
    const sp = tab && tab.split ? tab.split : null;
    if (el.contentArea) el.contentArea.classList.toggle('split', !!sp);
    if (el.splitPane) el.splitPane.hidden = !sp;
    if (el.splitEmpty) el.splitEmpty.hidden = !!(sp && sp.webview);
    if (el.splitView) el.splitView.hidden = !(sp && sp.webview);
    if (sp && sp.webview && el.splitView && sp.webview.parentElement !== el.splitView) {
      try { el.splitView.appendChild(sp.webview); } catch { /* ignore */ }
    }
    syncSplitBar(sp);
    updateSplitButton();
  }

  function detachSplitWebview(tab, { keepUrl = false } = {}) {
    const sp = tab && tab.split;
    if (!sp) return;
    if (sp.webview) {
      try { sp.webview.remove(); } catch { /* ignore */ }
    }
    sp.webview = null;
    sp.ready = false;
    sp.loading = false;
    sp.canGoBack = false;
    sp.canGoForward = false;
    if (!keepUrl) sp.url = '';
  }

  function closeSplit(tab) {
    const target = tab || activeTab();
    if (!target || !target.split) return;
    detachSplitWebview(target, { keepUrl: false });
    target.split = null;
    syncSplitPane();
    const current = activeTab();
    if (current && current.webview && current.ready) focusWebview(current);
  }

  function toggleSplitView() {
    const tab = activeTab();
    if (!tab) return;
    if (tab.split) { closeSplit(tab); return; }
    tab.split = { url: '', title: '', webview: null, ready: false, loading: false, canGoBack: false, canGoForward: false, zoom: 1 };
    syncSplitPane();
    if (el.splitInput) {
      try { el.splitInput.focus(); } catch { /* ignore */ }
    }
  }

  function bindSplitEvents(tab, sp, wv) {
    const mainFrame = (event) => event.isMainFrame !== false;
    const syncNav = () => {
      try {
        sp.canGoBack = wv.canGoBack();
        sp.canGoForward = wv.canGoForward();
      } catch { /* webview ещё не готов */ }
      syncSplitBar(sp);
    };
    wv.addEventListener('dom-ready', () => {
      sp.ready = true;
      try { wv.setZoomFactor(sp.zoom || 1); } catch { /* ignore */ }
      try { wv.send('lume:page-style', buildPageCss()); } catch { /* ignore */ }
      try { wv.send('lume:page-dark', pageDarkConfig()); } catch { /* ignore */ }
      try { wv.send('lume:music-helper', musicHelperConfigPayload()); } catch { /* ignore */ }
      try { wv.send('lume:store-allowed', { allowed: !IS_PRIVATE }); } catch { /* ignore */ }
      syncNav();
    });
    wv.addEventListener('did-start-loading', () => { sp.loading = true; syncNav(); });
    wv.addEventListener('did-stop-loading', () => { sp.loading = false; syncNav(); });
    wv.addEventListener('did-navigate', (event) => {
      const url = event.url || '';
      if (!url || url === 'about:blank' || !isOpenableUrl(url)) return;
      sp.url = url;
      sp.loading = false;
      syncNav();
    });
    wv.addEventListener('did-navigate-in-page', (event) => {
      if (!mainFrame(event)) return;
      const url = event.url || '';
      if (!url || !isOpenableUrl(url)) return;
      sp.url = url;
      syncNav();
    });
    wv.addEventListener('page-title-updated', (event) => {
      const title = String(event.title || '').trim();
      if (title) sp.title = title;
    });
    wv.addEventListener('ipc-message', (event) => {
      if (event.channel === 'lume:ctrl-wheel') {
        const delta = event.args && event.args[0] ? Number(event.args[0].delta) : 0;
        if (!delta) return;
        const now = Date.now();
        if (now - (sp.lastWheelZoom || 0) < 70) return;
        sp.lastWheelZoom = now;
        sp.zoom = clamp((sp.zoom || 1) + (delta < 0 ? 0.1 : -0.1), 0.5, 2);
        try { if (sp.ready) wv.setZoomFactor(sp.zoom); } catch { /* ignore */ }
      } else if (event.channel === 'lume:page-dark-query') {
        try { wv.send('lume:page-dark', pageDarkConfig()); } catch { /* ignore */ }
      } else if (event.channel === 'lume:music-helper-query') {
        try { wv.send('lume:music-helper', musicHelperConfigPayload()); } catch { /* ignore */ }
      }
    });
  }

  function attachSplitWebview(tab, sp, url) {
    const wv = document.createElement('webview');
    wv.setAttribute('partition', WEBVIEW_PARTITION);
    wv.setAttribute('allowpopups', '');
    wv.setAttribute('src', url);
    wv.dataset.split = '1';
    sp.webview = wv;
    sp.ready = false;
    sp.loading = true;
    sp.url = url;
    sp.canGoBack = false;
    sp.canGoForward = false;
    bindSplitEvents(tab, sp, wv);
    el.splitView.appendChild(wv);
    syncSplitPane();
  }

  function openSplitUrl(tab, raw) {
    const sp = tab && tab.split;
    if (!sp) return;
    const parsed = raw && typeof raw === 'object' ? raw : normalizeInput(raw);
    if (!parsed) return;
    if (parsed.type === 'newtab') {
      detachSplitWebview(tab, { keepUrl: true });
      sp.url = '';
      syncSplitPane();
      return;
    }
    if (parsed.type === 'blocked') { toast('Такой адрес нельзя открыть в Lume', 'info', 'lock'); return; }
    const url = parsed.type === 'search' ? searchUrl(parsed.query) : parsed.url;
    if (!url || !isOpenableUrl(url)) { toast('Такой адрес нельзя открыть в Lume', 'info', 'lock'); return; }
    if (sp.webview) {
      sp.loading = true;
      sp.url = url;
      if (!safeLoad(sp.webview, url)) { sp.loading = false; }
    } else {
      attachSplitWebview(tab, sp, url);
    }
    try { if (document.activeElement === el.splitInput) el.splitInput.blur(); } catch { /* ignore */ }
    syncSplitBar(sp);
  }

  function bindSplitPane() {
    if (el.btnSplit) el.btnSplit.addEventListener('click', toggleSplitView);
    if (el.splitClose) el.splitClose.addEventListener('click', () => { const tab = activeTab(); if (tab && tab.split) closeSplit(tab); });
    if (el.splitBack) el.splitBack.addEventListener('click', () => {
      const tab = activeTab(); const sp = tab && tab.split;
      if (sp && sp.webview) { try { if (sp.webview.canGoBack()) sp.webview.goBack(); } catch { /* ignore */ } }
    });
    if (el.splitForward) el.splitForward.addEventListener('click', () => {
      const tab = activeTab(); const sp = tab && tab.split;
      if (sp && sp.webview) { try { if (sp.webview.canGoForward()) sp.webview.goForward(); } catch { /* ignore */ } }
    });
    if (el.splitReload) el.splitReload.addEventListener('click', () => {
      const tab = activeTab(); const sp = tab && tab.split;
      if (!sp) return;
      if (sp.webview) { try { sp.webview.reload(); } catch { /* ignore */ } }
      else if (sp.url) openSplitUrl(tab, sp.url);
      else if (el.splitInput) { try { el.splitInput.focus(); } catch { /* ignore */ } }
    });
    if (el.splitInput) {
      el.splitInput.addEventListener('focus', () => {
        const tab = activeTab(); const sp = tab && tab.split;
        if (!sp) return;
        el.splitInput.value = sp.url || '';
        try { el.splitInput.select(); } catch { /* ignore */ }
      });
      el.splitInput.addEventListener('blur', () => {
        const tab = activeTab(); const sp = tab && tab.split;
        if (sp) syncSplitBar(sp);
      });
      el.splitInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          const tab = activeTab();
          if (tab && tab.split) openSplitUrl(tab, el.splitInput.value);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          const tab = activeTab();
          if (!tab || !tab.split) return;
          syncSplitBar({ ...tab.split, url: tab.split.url });
          try { el.splitInput.blur(); } catch { /* ignore */ }
          if (tab.webview && tab.ready) focusWebview(tab);
        }
      });
    }
  }

  /* Встроенный помощник Яндекс Музыки — обычная функция Lume (не дополнение):
     настройка settings.music.helper, главный процесс блокирует рекламные сети,
     а скрипты для страниц music.yandex.ru живут в webview-preload.js. */

  function updatePipButton() {
    if (!el.btnPip) return;
    const tab = activeTab();
    const video = tab && tab.videoState;
    const show = !!(tab && tab.url && tab.webview && video && video.available);
    el.btnPip.hidden = !show;
    el.btnPip.classList.toggle('active', !!(show && video.pip));
    el.btnPip.setAttribute('aria-pressed', String(!!(show && video.pip)));
    const label = show && video.pip ? 'Выйти из картинки в картинке' : 'Картинка в картинке';
    el.btnPip.title = label;
    el.btnPip.setAttribute('aria-label', label);
  }

  function handleVideoState(tab, payload) {
    if (!tab || !payload || typeof payload !== 'object') return;
    tab.videoState = { available: !!payload.available, playing: !!payload.playing, pip: !!payload.pip };
    if (activeTabId === tab.id) updatePipButton();
  }

  // Выполняется в контексте страницы с userGesture=true (как клик пользователя),
  // иначе Chromium не разрешит requestPictureInPicture().
  const PIP_TOGGLE_SCRIPT = `(function () {
    var vids = Array.prototype.slice.call(document.querySelectorAll('video'));
    function can(v) { return v && !v.disablePictureInPicture && (v.videoWidth > 0 || v.readyState >= 1); }
    if (document.pictureInPictureElement) { document.exitPictureInPicture().catch(function () {}); return { ok: true, pip: false }; }
    var list = vids.filter(can).map(function (v) {
      var r = v.getBoundingClientRect();
      var area = Math.max(0, r.width) * Math.max(0, r.height);
      var score = area;
      if (!v.paused && !v.ended) score += 1e9;
      return { v: v, score: score, area: area };
    }).filter(function (x) { return x.area > 1600 || !x.v.paused; }).sort(function (a, b) { return b.score - a.score; });
    var target = list.length ? list[0].v : null;
    if (!target) return { ok: false, error: 'На странице нет видео, которое можно показать в отдельном окне' };
    return target.requestPictureInPicture().then(function (pip) { return { ok: true, pip: true, width: pip.width, height: pip.height }; })
      .catch(function (e) { return { ok: false, error: e && e.message ? e.message : 'Не удалось включить картинку в картинке' }; });
  })()`;

  async function toggleActivePictureInPicture() {
    const tab = activeTab();
    if (!tab || !tab.webview || !tab.ready) return;
    let result;
    try { result = await tab.webview.executeJavaScript(PIP_TOGGLE_SCRIPT, true); }
    catch (error) { result = { ok: false, error: error.message }; }
    if (!result || !result.ok) {
      toast((result && result.error) || 'Не удалось включить картинку в картинке', 'error', 'alert');
      return;
    }
    if (tab.videoState) { tab.videoState.pip = !!result.pip; if (activeTabId === tab.id) updatePipButton(); }
  }

  function resetTabToNewTab(tab) {
    if (tab.webview) {
      tab.webview.classList.remove('active');
      try { tab.webview.remove(); } catch { /* ignore */ }
      tab.webview = null;
    }
    if (tab.split) { detachSplitWebview(tab, { keepUrl: false }); tab.split = null; }
    tab.titleOverride = '';
    tab.url = null;
    tab.title = '';
    tab.audible = false;
    tab.favicon = '';
    tab.loading = false;
    tab.canGoBack = false;
    tab.canGoForward = false;
    tab.error = null;
    tab.ready = false;
    tab.pendingUrl = null;
    tab.zoom = state.settings.behavior.pageZoom / 100;
    tab.focusOnReady = false;
    tab.suspended = false;
    tab.paused = false;
    tab.translateState = null;
    tab.translatePending = false;
    tab.translateRequestId = 0;
    if (linksEditing) {
      linksEditing = false;
      renderStartPage();
    }
    lastGreetingPeriod = null;
    renderStartPage();
    if (activeTabId === tab.id) {
      showActiveTabContent();
      syncOmniboxFromTab();
      updateZoomBadge();
      focusStartSearch();
    }
    renderTabs();
    scheduleSave();
  }

  function tabHtml(tab) {
    const isNew = !tab.url;
    const title = tabTitle(tab);
    const isActive = tab.id === activeTabId;
    const showFav = state.settings.layout.showTabFavicons;
    const fav = showFav ? `<span class="tab-fav">${faviconHtml(tab, isNew)}</span>` : '';
    const spinner = tab.loading && tab.webview ? '<span class="tab-spinner"></span>' : '';
    const pinned = tab.pinned ? `<span class="tab-pin" aria-hidden="true">${icon('pin', 11)}</span>` : '';
    const audio = (tab.audible || tab.muted)
      ? `<button type="button" class="tab-audio${tab.muted ? ' muted' : ''}" data-action="toggle-audio" title="${tab.muted ? 'Включить звук вкладки' : 'Выключить звук вкладки'}" aria-label="${tab.muted ? 'Включить звук вкладки' : 'Выключить звук вкладки'}" aria-pressed="${tab.muted}">${icon(tab.muted ? 'volume-x' : 'volume', 13)}</button>`
      : '';
    return `<div class="tab${isActive ? ' active' : ''}${tab.loading && tab.webview ? ' loading' : ''}${tab.pinned ? ' is-pinned' : ''}${tab.audible ? ' is-audible' : ''}${tab.muted ? ' is-muted' : ''}" data-tab-id="${esc(tab.id)}" title="${esc(title)}">
      ${spinner}${fav}
      <span class="tab-title">${esc(title)}</span>
      ${pinned}${audio}
      <button type="button" class="tab-close" data-action="close-tab" title="Закрыть вкладку" aria-label="Закрыть вкладку">${icon('x', 12)}</button>
    </div>`;
  }

  function attachFaviconFallbacks(root) {
    $$('img.fav-img', root).forEach((img) => {
      img.addEventListener('error', () => img.remove(), { once: true });
    });
  }

  function updateTabScrollControls() {
    if (!el.topTabsLeft || !el.topTabsRight) return;
    const topMode = state.settings.layout.tabPosition === 'top';
    // Проверяем место без самих кнопок: иначе они могли бы удерживать
    // переполнение после закрытия нескольких вкладок.
    const arrowsWidth = el.topTabsLeft.hidden ? 0 : el.topTabsLeft.offsetWidth + el.topTabsRight.offsetWidth + 4;
    const overflow = topMode && el.topTabs.scrollWidth > el.topTabs.clientWidth + arrowsWidth + 2;
    const arrowsAppeared = overflow && !tabsOverflowShown;
    tabsOverflowShown = overflow;
    el.topTabsLeft.hidden = !overflow;
    el.topTabsRight.hidden = !overflow;
    // Стрелки занимают место и сужают список: если переполнение только что
    // появилось, доводим активную вкладку в видимую область уже с их учётом.
    if (arrowsAppeared) scrollActiveTabIntoView();
    const maxScroll = Math.max(0, el.topTabs.scrollWidth - el.topTabs.clientWidth);
    el.topTabsLeft.disabled = !overflow || el.topTabs.scrollLeft <= 1;
    el.topTabsRight.disabled = !overflow || el.topTabs.scrollLeft >= maxScroll - 1;
  }

  function scheduleTabScrollUpdate() {
    if (tabScrollRaf) return;
    tabScrollRaf = requestAnimationFrame(() => {
      tabScrollRaf = 0;
      updateTabScrollControls();
    });
  }

  function scrollActiveTabIntoView() {
    if (state.settings.layout.tabPosition !== 'top') return;
    const activeEl = $('.tab.active', el.topTabs);
    if (!activeEl || el.topTabs.scrollWidth <= el.topTabs.clientWidth + 1) return;
    const maxScroll = Math.max(0, el.topTabs.scrollWidth - el.topTabs.clientWidth);
    const box = el.topTabs.getBoundingClientRect();
    const tab = activeEl.getBoundingClientRect();
    const pad = 6;
    let target = el.topTabs.scrollLeft;
    if (tab.left < box.left + pad) target -= (box.left + pad - tab.left);
    else if (tab.right > box.right - pad) target += (tab.right - box.right + pad);
    target = clamp(target, 0, maxScroll);
    if (Math.abs(target - el.topTabs.scrollLeft) > 0.5) el.topTabs.scrollLeft = target;
  }

  function scrollTabsBy(direction) {
    const maxScroll = Math.max(0, el.topTabs.scrollWidth - el.topTabs.clientWidth);
    if (maxScroll <= 2) return;
    const step = Math.max(160, Math.round(el.topTabs.clientWidth * 0.72));
    const target = clamp(el.topTabs.scrollLeft + direction * step, 0, maxScroll);
    const smooth = !state.settings.performance.lite && !!state.settings.theme.animations;
    try { el.topTabs.scrollTo({ left: target, behavior: smooth ? 'smooth' : 'auto' }); }
    catch { el.topTabs.scrollLeft = target; }
    scheduleTabScrollUpdate();
  }

  function renderTabs() {
    // Во время перетаскивания не пересобираем полосу: иначе пропадут placeholder
    // и плавные сдвиги. Отложенный рендер выполнится сразу после отпускания.
    if (tabDrag) {
      tabDrag.needsRender = true;
      return;
    }
    const html = tabs.map(tabHtml).join('');
    const keepTopScroll = el.topTabs.scrollLeft;
    el.topTabs.innerHTML = html;
    el.sidebarTabs.innerHTML = html;
    if (state.settings.layout.tabPosition === 'top') el.topTabs.scrollLeft = keepTopScroll;
    attachFaviconFallbacks(el.topTabs);
    attachFaviconFallbacks(el.sidebarTabs);
    el.sidebarCount.textContent = String(tabs.length);
    // К активной вкладке прокручиваем только при её смене, чтобы обновление
    // заголовка или загрузка фоновой вкладки не сбрасывали ручную прокрутку.
    const activeChanged = lastRenderedActiveId !== activeTabId;
    lastRenderedActiveId = activeTabId;
    if (activeChanged) scrollActiveTabIntoView();
    scheduleTabScrollUpdate();
  }

  function faviconHtml(item, isNewtab, size = 16) {
    if (isNewtab) return `<span class="fav fav-newtab">${logo(size)}</span>`;
    const title = (item && (item.title || hostOf(item.url || ''))) || '?';
    const hue = hashHue(`${title}${item && item.url ? item.url : ''}`);
    const letterSrc = Array.from(title).find((ch) => /[\p{L}\p{N}]/u.test(ch)) || '•';
    const fav = item && isSafeFavicon(item.favicon) ? item.favicon : '';
    return `<span class="fav"><span class="fav-letter" style="--h:${hue}">${esc(letterSrc)}</span>${fav ? `<img class="fav-img" src="${esc(fav)}" alt="">` : ''}</span>`;
  }

  function switchTabByOffset(offset) {
    if (!tabs.length) return;
    const index = tabs.findIndex((tab) => tab.id === activeTabId);
    const next = (index + offset + tabs.length) % tabs.length;
    setActiveTab(tabs[next].id);
  }

  function selectTabByNumber(num) {
    if (!tabs.length) return;
    const index = num === 9 ? tabs.length - 1 : Math.min(num - 1, tabs.length - 1);
    if (tabs[index]) setActiveTab(tabs[index].id);
  }

  /* ------------------------------------------------------------------ */
  /*  Навигация                                                          */
  /* ------------------------------------------------------------------ */

  function navigateActive(raw, opts = {}) {
    const tab = activeTab();
    if (!tab) return;
    navigateTab(tab, raw, opts);
  }

  function navigateTab(tab, raw, opts = {}) {
    const parsed = raw && typeof raw === 'object' ? raw : normalizeInput(raw);
    if (!parsed) return;
    if (opts.newTab) {
      if (parsed.type === 'newtab') newTab({ focusStart: true });
      else newTab({ url: parsed.type === 'search' ? searchUrl(parsed.query) : parsed.url, focusWeb: opts.focus !== false });
      return;
    }
    if (parsed.type === 'newtab') {
      if (!tab.url) focusStartSearch();
      else resetTabToNewTab(tab);
      return;
    }
    if (parsed.type === 'blocked') {
      toast('Такой адрес нельзя открыть в Lume', 'info', 'lock');
      return;
    }
    const url = parsed.type === 'search' ? searchUrl(parsed.query) : parsed.url;
    if (!url) return;
    // Вкладки Lume открывают http(s), view-source, локальные файлы (file://) и about:blank:
    // служебные страницы chrome-extension://, lume-ext:// и т.п. недоступны.
    if (!isOpenableUrl(url)) {
      toast('Такой адрес нельзя открыть в Lume', 'info', 'lock');
      return;
    }
    if (downloadsOpen) toggleDownloads(false);
    if (findState.open) closeFindBar({ refocus: false });
    // Переход на другой адрес закрывает читалку этой вкладки.
    if (tab.readerState || tab.readerPending) {
      tab.readerState = null;
      tab.readerPending = false;
      if (activeTabId === tab.id) { readerViewKey = ''; renderReaderPage(); updateReaderButton(); }
    }
    if (tab.translateState || tab.translatePending) {
      tab.translateState = null;
      tab.translatePending = false;
      tab.translateRequestId = 0;
      if (activeTabId === tab.id) { renderTranslateBar(); updateTranslateButton(); hideTranslatePopup(); }
    }

    if (!tab.webview) {
      const wasActive = activeTabId === tab.id;
      tab.url = url;
      tab.title = hostOf(url);
      tab.favicon = '';
      tab.error = null;
      tab.loading = true;
      tab.canGoBack = false;
      tab.canGoForward = false;
      tab.ready = false;
      tab.suspended = false;
      tab.focusOnReady = opts.focus !== false;
      attachWebview(tab, url);
      if (wasActive) {
        showActiveTabContent();
        syncOmniboxFromTab();
        updateZoomBadge();
      }
      renderTabs();
      scheduleSave();
      scheduleSuspendCheck();
      return;
    }

    if (!tab.ready) {
      tab.error = null;
      tab.pendingUrl = url;
      tab.url = url;
      tab.title = hostOf(url);
      tab.favicon = '';
      tab.loading = true;
      if (activeTabId === tab.id) {
        showActiveTabContent();
        syncOmniboxFromTab();
      }
      renderTabs();
      scheduleSave();
      return;
    }

    tab.focusOnReady = opts.focus !== false;
    tab.error = null;
    tab.pendingUrl = null;
    tab.loading = true;
    tab.url = url;
    tab.title = hostOf(url);
    tab.favicon = '';
    if (activeTabId === tab.id) {
      showActiveTabContent();
      syncOmniboxFromTab();
    }
    if (!safeLoad(tab.webview, url)) tab.pendingUrl = url;
    renderTabs();
    scheduleSave();
  }

  function goBack() {
    const tab = activeTab();
    if (!tab || !tab.webview || !tab.canGoBack) return;
    try { tab.webview.goBack(); } catch { /* ignore */ }
    setTimeout(() => { if (tab.webview) { syncTabNav(tab); if (activeTabId === tab.id) { updateToolbar(); syncOmniboxFromTab(); } } }, 160);
  }

  function goForward() {
    const tab = activeTab();
    if (!tab || !tab.webview || !tab.canGoForward) return;
    try { tab.webview.goForward(); } catch { /* ignore */ }
    setTimeout(() => { if (tab.webview) { syncTabNav(tab); if (activeTabId === tab.id) { updateToolbar(); syncOmniboxFromTab(); } } }, 160);
  }

  function reloadActive(hard = false) {
    const tab = activeTab();
    if (!tab) return;
    if (!tab.webview) {
      focusStartSearch();
      return;
    }
    if (tab.loading) {
      if (!hard) { try { tab.webview.stop(); } catch { /* ignore */ } return; }
    }
    if (tab.error) {
      const url = tab.error.url || tab.url;
      tab.error = null;
      tab.loading = true;
      renderErrorPage();
      if (tab.ready) {
        safeLoad(tab.webview, url);
      } else {
        tab.pendingUrl = url;
      }
      syncOmniboxFromTab();
      renderTabs();
      return;
    }
    if (!tab.ready) { tab.pendingUrl = tab.url; return; }
    try {
      if (hard) tab.webview.reloadIgnoringCache();
      else tab.webview.reload();
    } catch { /* ignore */ }
  }

  function homeAction() {
    linksEditing = false;
    newTab({ focusStart: true });
  }

  function changeZoom(delta) {
    const tab = activeTab();
    if (!tab || !tab.webview) {
      toast('Масштаб меняется на открытых сайтах', 'info', 'search');
      return;
    }
    tab.zoom = clamp(Math.round((tab.zoom + delta) * 10) / 10, 0.5, 2);
    applyTabZoom(tab);
    updateZoomBadge();
    scheduleSave();
  }

  function resetZoom() {
    const tab = activeTab();
    if (!tab || !tab.webview) return;
    tab.zoom = 1;
    applyTabZoom(tab);
    updateZoomBadge();
    scheduleSave();
  }

  function updateToolbar() {
    const tab = activeTab();
    el.navBack.disabled = !(tab && tab.canGoBack);
    el.navForward.disabled = !(tab && tab.canGoForward);
    const loading = !!(tab && tab.webview && tab.loading);
    el.reloadIcon.innerHTML = icon(loading ? 'x' : 'rotate-cw', 18);
    el.navReload.title = loading ? 'Остановить загрузку' : 'Обновить (Ctrl+R)';
    updateZoomBadge();
    updateAdblockButton();
    updateReaderButton();
    updateTranslateButton();
  }

  function updateZoomBadge() {
    const tab = activeTab();
    const show = !!(tab && tab.webview && Math.abs(tab.zoom - 1) > 0.005);
    el.zoomBadge.hidden = !show;
    if (show) el.zoomBadge.textContent = `${Math.round(tab.zoom * 100)}%`;
  }

  function updateWindowTitle() {
    const tab = activeTab();
    if (IS_PRIVATE) {
      document.title = tab && tab.url ? `${tabTitle(tab)} — Lume (приватно)` : 'Lume — приватное окно';
      return;
    }
    document.title = tab && tab.url ? `${tabTitle(tab)} — Lume` : 'Lume — новый взгляд на браузер';
  }

  function updateSiteIcon() {
    const tab = activeTab();
    let name = 'search';
    let secure = false;
    if (tab && tab.url) {
      secure = /^https:/i.test(tab.url);
      name = secure ? 'lock' : 'globe';
    }
    el.siteIcon.innerHTML = icon(name, 16);
    el.omnibox.classList.toggle('secure', secure);
  }

  function isBookmarked(url) {
    return !!url && state.bookmarks.some((b) => b.url === url);
  }

  function updateBookmarkButton() {
    const tab = activeTab();
    const hasUrl = !!(tab && tab.url);
    const marked = hasUrl && isBookmarked(tab.url);
    el.bookmarkBtn.disabled = !hasUrl;
    el.bookmarkBtn.classList.toggle('bookmarked', marked);
    el.bookmarkBtn.title = marked ? 'Удалить из закладок (Ctrl+D)' : 'Добавить в закладки (Ctrl+D)';
  }

  function syncOmniboxFromTab() {
    const tab = activeTab();
    if (!omniboxState.editing) {
      el.omniboxInput.value = tab && tab.url ? displayUrl(tab.url) : '';
    }
    updateSiteIcon();
    updateBookmarkButton();
    updateToolbar();
    updateWindowTitle();
  }

  /* ------------------------------------------------------------------ */
  /*  Экран ошибки                                                       */
  /* ------------------------------------------------------------------ */

  function errorInfo(error) {
    const code = error.code;
    const name = String(error.description || '');
    if (code === 0 || name === 'RENDER_PROCESS_GONE') {
      return { icon: 'alert', title: 'Страница перестала отвечать', text: 'Процесс страницы завершился неожиданно. Попробуйте обновить — обычно этого достаточно.' };
    }
    if (code === -106 || /INTERNET_DISCONNECTED/i.test(name)) {
      return { icon: 'wifi-off', title: 'Нет подключения к интернету', text: 'Проверьте подключение к сети и попробуйте ещё раз.' };
    }
    if (code === -105 || /NAME_NOT_RESOLVED/i.test(name)) {
      return { icon: 'globe', title: 'Не удалось найти сайт', text: 'Проверьте адрес: возможно, в нём опечатка или такого домена больше не существует.' };
    }
    if (code === -102 || /CONNECTION_REFUSED/i.test(name)) {
      return { icon: 'alert', title: 'Сайт отклонил подключение', text: 'Сервер не отвечает на этом порту. Возможно, сайт временно недоступен.' };
    }
    if (code === -7 || code === -118 || /TIMED_OUT/i.test(name)) {
      return { icon: 'clock', title: 'Сайт слишком долго не отвечает', text: 'Попробуйте повторить чуть позже или проверьте подключение к сети.' };
    }
    if (code === -21 || /NETWORK_CHANGED/i.test(name)) {
      return { icon: 'wifi-off', title: 'Сеть изменилась', text: 'Подключение переключилось на другую сеть. Обновите страницу, чтобы продолжить.' };
    }
    if ([-101, -324, -109, -100].includes(code) || /CONNECTION|EMPTY_RESPONSE|ADDRESS_UNREACHABLE/i.test(name)) {
      return { icon: 'wifi-off', title: 'Соединение прервалось', text: 'Не удалось поддерживать связь с сайтом. Попробуйте обновить страницу.' };
    }
    return { icon: 'alert', title: 'Не удалось открыть страницу', text: 'При загрузке страницы произошла ошибка. Попробуйте обновить или открыть адрес ещё раз.' };
  }

  function renderErrorPage() {
    const tab = activeTab();
    if (!tab || !tab.error || !tab.url) {
      el.errorPage.hidden = true;
      return;
    }
    const info = errorInfo(tab.error);
    el.errorPage.hidden = false;
    el.errorPage.innerHTML = `<div class="error-card">
      <div class="error-art">${icon(info.icon, 36)}</div>
      <h2 class="error-title">${esc(info.title)}</h2>
      <p class="error-text">${esc(info.text)}</p>
      <div class="error-url" title="${esc(tab.error.url || tab.url)}">${esc(tab.error.url || tab.url)}</div>
      <div class="error-actions">
        <button type="button" class="btn primary" data-error-action="retry">${icon('rotate-cw', 16)}<span>Повторить</span></button>
        <button type="button" class="btn" data-error-action="home">${icon('home', 16)}<span>На стартовую</span></button>
      </div>
    </div>`;
  }

  /* ------------------------------------------------------------------ */
  /*  История и закладки                                                 */
  /* ------------------------------------------------------------------ */

  function addHistory(url, title, favicon) {
    if (!url || !/^https?:\/\//i.test(url)) return;
    // Приватное окно не ведёт историю даже в памяти — как в инкогнито других браузеров.
    if (IS_PRIVATE) return;
    state.history = state.history.filter((item) => item.url !== url);
    state.history.unshift({
      url,
      title: String(title || hostOf(url)).slice(0, 300),
      favicon: isSafeFavicon(favicon) ? favicon : '',
      visitedAt: Date.now(),
    });
    if (state.history.length > 300) state.history.length = 300;
    scheduleSave();
  }

  function updateHistory(url, patch) {
    const entry = state.history.find((item) => item.url === url);
    if (!entry) return;
    if (patch.title) entry.title = String(patch.title).slice(0, 300);
    if (patch.favicon && isSafeFavicon(patch.favicon)) entry.favicon = patch.favicon;
    scheduleSave();
  }

  function toggleBookmark() {
    const tab = activeTab();
    if (!tab || !tab.url) {
      toast('Сначала откройте сайт — потом его можно добавить в закладки', 'info', 'star');
      return;
    }
    const existing = state.bookmarks.findIndex((b) => b.url === tab.url);
    if (existing >= 0) {
      state.bookmarks.splice(existing, 1);
      toast('Удалено из закладок', 'info', 'trash');
    } else {
      state.bookmarks.unshift({
        id: uid('bm'),
        title: tabTitle(tab),
        url: tab.url,
        favicon: isSafeFavicon(tab.favicon) ? tab.favicon : '',
        addedAt: Date.now(),
      });
      toast('Добавлено в закладки', 'success', 'star');
    }
    prevBookmarksKey = null;
    updateBookmarkButton();
    syncStaticUI();
    scheduleSave();
  }

  function renderBookmarksBar() {
    if (!state.settings.layout.showBookmarksBar) {
      el.bookmarksBar.hidden = true;
      return;
    }
    el.bookmarksBar.hidden = false;
    if (!state.bookmarks.length) {
      el.bookmarksBar.innerHTML = `<div class="bm-empty">${icon('bookmark', 14)}<span>Закладок пока нет — нажмите ☆ в адресной строке, чтобы добавить первую</span></div>`;
      return;
    }
    el.bookmarksBar.innerHTML = state.bookmarks.map((b) => `<button type="button" class="bm-chip" data-bookmark-url="${esc(b.url)}" title="${esc(`${b.title}\n${b.url}`)}">
      ${faviconHtml(b, false, 15)}
      <span class="bm-title">${esc(b.title || hostOf(b.url))}</span>
    </button>`).join('');
    attachFaviconFallbacks(el.bookmarksBar);
  }

  /* ------------------------------------------------------------------ */
  /*  Менеджер закладок: поиск, папки, импорт и экспорт                  */
  /* ------------------------------------------------------------------ */

  function bookmarkFolders() {
    const counts = new Map();
    for (const b of state.bookmarks) {
      const folder = b.folder || '';
      counts.set(folder, (counts.get(folder) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => (a.name === '' ? 1 : b.name === '' ? -1 : a.name.localeCompare(b.name, 'ru')));
  }

  function filteredBookmarks() {
    const q = bookmarksState.query.trim().toLowerCase();
    const folder = bookmarksState.folder;
    return state.bookmarks.filter((b) => {
      if (folder !== 'all' && (b.folder || '') !== folder) return false;
      if (!q) return true;
      return String(b.title || '').toLowerCase().includes(q) || String(b.url || '').toLowerCase().includes(q) || String(b.folder || '').toLowerCase().includes(q);
    });
  }

  function renderBookmarksPage() {
    if (!bookmarksState.open) { el.bookmarksPage.hidden = true; return; }
    el.bookmarksPage.hidden = false;
    const total = state.bookmarks.length;
    const folders = bookmarkFolders();
    // Если выбранная папка исчезла (удалили закладки/импорт), возвращаемся ко всем.
    if (bookmarksState.folder !== 'all' && !folders.some((f) => f.name === bookmarksState.folder) && !(bookmarksState.folder === '' && total === 0)) bookmarksState.folder = 'all';
    const filtered = filteredBookmarks();
    const canEdit = !IS_PRIVATE;
    const chips = [{ name: 'all', label: 'Все', count: total }, ...folders.map((f) => ({ name: f.name, label: f.name || 'Без папки', count: f.count }))]
      .map((f) => `<button type="button" class="pchip${bookmarksState.folder === f.name ? ' active' : ''}" data-bm-folder="${esc(f.name)}" title="${esc(f.label)}"><span>${esc(f.label)}</span><span class="pchip-count">${f.count}</span></button>`)
      .join('');
    const folderNames = folders.filter((f) => f.name).length;
    let listHtml = '';
    if (!filtered.length) {
      const q = bookmarksState.query.trim();
      const inFolder = bookmarksState.folder !== 'all';
      listHtml = `<div class="hist-empty page-empty"><div class="hist-empty-art">${icon(q ? 'search' : 'star', 24)}</div><div class="hist-empty-title">${q ? 'Ничего не найдено' : (inFolder ? 'В этой папке пусто' : 'Закладок пока нет')}</div><div class="hist-empty-text">${q ? `По запросу «${esc(q)}» закладок нет.` : 'Добавляйте страницы звёздочкой в адресной строке (Ctrl+D) или импортируйте закладки из Chrome, Edge и Firefox (HTML) либо из JSON.'}</div></div>`;
    } else {
      const groups = new Map();
      for (const b of filtered) {
        const key = b.folder || '';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(b);
      }
      const showGroups = bookmarksState.folder === 'all';
      const keys = [...groups.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'ru')));
      const itemHtml = (b) => `<div class="hist-item bm-item" data-bookmark-id="${esc(b.id)}" data-bookmark-url="${esc(b.url)}" data-bookmark-folder="${esc(b.folder || '')}">
          <button type="button" class="hist-main bm-open" data-bm-action="open" title="${esc(`${b.title || hostOf(b.url)}\n${b.url}`)}">
            <span class="hist-fav">${faviconHtml(b, false, 16)}</span>
            <span class="hist-text"><span class="hist-title">${esc(b.title || hostOf(b.url))}</span><span class="hist-url">${esc(displayUrl(b.url))}</span></span>
          </button>
          <span class="hist-actions">
            <button type="button" class="hist-act" data-bm-action="newtab" title="Открыть в новой вкладке" aria-label="Открыть в новой вкладке">${icon('external', 14)}</button>
            ${canEdit ? `<button type="button" class="hist-act danger" data-bm-action="delete" title="Удалить закладку" aria-label="Удалить закладку">${icon('x', 14)}</button>` : ''}
          </span>
        </div>`;
      for (const key of keys) {
        if (showGroups) listHtml += `<div class="bm-folder-title">${icon(key ? 'folder' : 'bookmark', 13)}<span>${esc(key || 'Без папки')}</span><span class="bm-folder-count">${groups.get(key).length}</span></div>`;
        listHtml += groups.get(key).map(itemHtml).join('');
      }
    }
    el.bookmarksPage.innerHTML = `<div class="page-head">
        <span class="page-head-icon">${icon('star', 20)}</span>
        <div class="page-title-wrap">
          <div class="page-title">Закладки <span class="count-pill">${total}</span></div>
          <div class="page-subtitle">${IS_PRIVATE ? 'В приватном окне закладки не сохраняются' : (total ? `Папок: ${folderNames} · показано: ${filtered.length}` : 'Личная коллекция полезных страниц')}</div>
        </div>
        <div class="page-actions">
          ${canEdit ? `<button type="button" class="btn small" data-bm-action="import" title="Импортировать закладки из Chrome, Edge, Firefox (HTML) или JSON">${icon('upload', 14)}<span>Импорт</span></button>
          <button type="button" class="btn small" data-bm-action="export-html" title="Экспортировать в HTML для Chrome, Edge и Firefox"${total ? '' : ' disabled'}>${icon('download', 14)}<span>Экспорт HTML</span></button>
          <button type="button" class="btn small" data-bm-action="export-json" title="Экспортировать в JSON Lume"${total ? '' : ' disabled'}>${icon('download', 14)}<span>Экспорт JSON</span></button>` : ''}
          <button type="button" class="panel-close" data-bm-action="close" title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button>
        </div>
      </div>
      <div class="page-toolbar">
        <div class="page-search">
          <span class="page-search-icon">${icon('search', 15)}</span>
          <input id="bm-search" class="page-search-input" type="text" placeholder="Поиск по названию, адресу и папке" spellcheck="false" autocomplete="off" value="${esc(bookmarksState.query)}" aria-label="Поиск по закладкам">
          <button type="button" class="page-search-clear" data-bm-action="clear-query" title="Очистить поиск" aria-label="Очистить поиск"${bookmarksState.query ? '' : ' hidden'}>${icon('x', 13)}</button>
        </div>
        <div class="page-chips" data-bm-chips>${chips}</div>
      </div>
      <div class="page-list" data-bm-list>${listHtml}</div>`;
  }

  function closeBookmarksPage() {
    if (!bookmarksState.open) return;
    bookmarksState.open = false;
    el.bookmarksPage.hidden = true;
    if (el.btnBookmarks) el.btnBookmarks.classList.remove('active');
  }

  function openBookmarksPage({ folder = 'all', focusSearch = true } = {}) {
    closeVaultIfOpen();
    if (studioOpen) closeStudio();
    if (musicPanelOpen) toggleMusicPanel(false);
    if (historyState.open) toggleHistory(false);
    if (readingListState.open) toggleReadingPanel(false);
    if (downloadsOpen) toggleDownloads(false);
    closeDownloadsPage();
    hideOmniboxPanel();
    closeTabMenu();
    bookmarksState.open = true;
    bookmarksState.query = '';
    bookmarksState.folder = folder;
    if (el.btnBookmarks) el.btnBookmarks.classList.add('active');
    renderBookmarksPage();
    if (focusSearch) {
      const search = $('#bm-search', el.bookmarksPage);
      if (search) { try { search.focus(); } catch { /* ignore */ } }
    }
  }

  function toggleBookmarksPage() {
    if (bookmarksState.open) closeBookmarksPage();
    else openBookmarksPage();
  }

  async function importBookmarksFromFile() {
    if (IS_PRIVATE) { toast('Импорт закладок недоступен в приватном окне', 'info', 'lock'); return; }
    if (!api.bookmarks || !api.bookmarks.importFile) return;
    let res;
    try { res = await api.bookmarks.importFile(state.bookmarks); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось импортировать закладки' }; }
    if (!res || res.canceled) return;
    if (!res.ok) { toast(res.error || 'Не удалось импортировать закладки', 'error', 'alert'); return; }
    state.bookmarks = res.bookmarks;
    prevBookmarksKey = null;
    updateBookmarkButton();
    syncStaticUI();
    if (bookmarksState.open) renderBookmarksPage();
    scheduleSave();
    const details = [`добавлено: ${res.added}`];
    if (res.skipped) details.push(`пропущено: ${res.skipped}`);
    toast(res.added ? `Закладки импортированы · ${details.join(' · ')}` : `Новых закладок нет · ${details.join(' · ')}`, res.added ? 'success' : 'info', 'upload');
  }

  async function exportBookmarks(format) {
    if (IS_PRIVATE) { toast('Экспорт закладок недоступен в приватном окне', 'info', 'lock'); return; }
    if (!api.bookmarks || !api.bookmarks.exportFile) return;
    if (!state.bookmarks.length) { toast('Закладок пока нет — экспортировать нечего', 'info', 'star'); return; }
    let res;
    try { res = await api.bookmarks.exportFile({ format, bookmarks: state.bookmarks }); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось экспортировать закладки' }; }
    if (!res || res.canceled) return;
    if (!res.ok) { toast(res.error || 'Не удалось экспортировать закладки', 'error', 'alert'); return; }
    toast(`Закладки экспортированы (${res.count}) · ${res.format === 'json' ? 'JSON' : 'HTML'}`, 'success', 'download');
  }

  function removeBookmarkById(id) {
    const before = state.bookmarks.length;
    state.bookmarks = state.bookmarks.filter((b) => b.id !== id);
    if (state.bookmarks.length === before) return;
    prevBookmarksKey = null;
    updateBookmarkButton();
    syncStaticUI();
    if (bookmarksState.open) renderBookmarksPage();
    scheduleSave();
    toast('Закладка удалена', 'info', 'trash');
  }

  function onBookmarksPageClick(event) {
    const folderBtn = event.target.closest('[data-bm-folder]');
    if (folderBtn && el.bookmarksPage.contains(folderBtn)) {
      bookmarksState.folder = folderBtn.dataset.bmFolder;
      renderBookmarksPage();
      const search = $('#bm-search', el.bookmarksPage);
      if (search) { try { search.focus(); } catch { /* ignore */ } }
      return;
    }
    const actionEl = event.target.closest('[data-bm-action]');
    if (!actionEl || !el.bookmarksPage.contains(actionEl)) return;
    const action = actionEl.dataset.bmAction;
    if (action === 'close') { closeBookmarksPage(); return; }
    if (action === 'import') { importBookmarksFromFile(); return; }
    if (action === 'export-html') { exportBookmarks('html'); return; }
    if (action === 'export-json') { exportBookmarks('json'); return; }
    if (action === 'clear-query') {
      bookmarksState.query = '';
      renderBookmarksPage();
      const search = $('#bm-search', el.bookmarksPage);
      if (search) { try { search.focus(); } catch { /* ignore */ } }
      return;
    }
    const itemEl = actionEl.closest('.bm-item');
    if (!itemEl) return;
    const id = itemEl.dataset.bookmarkId;
    const url = itemEl.dataset.bookmarkUrl;
    if (action === 'delete') { removeBookmarkById(id); return; }
    if (action === 'open' || action === 'newtab') {
      if (!url) return;
      closeBookmarksPage();
      newTab({ url, focusWeb: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Действия со страницей: снимок, MHTML, исходный код                 */
  /* ------------------------------------------------------------------ */

  function activeWebviewId() {
    const tab = activeTab();
    if (!tab || !tab.webview || !tab.ready) return 0;
    try { return Number(tab.webview.getWebContentsId()) || 0; } catch { return 0; }
  }

  function fileNameOf(filePath) {
    const parts = String(filePath || '').split(/[\\/]/);
    return parts[parts.length - 1] || String(filePath || '');
  }

  function finishPageAction(result, action = '') {
    if (!result || result.canceled) return;
    const isShot = String(action).startsWith('screenshot');
    if (!result.ok) { toast(result.error || 'Не удалось выполнить действие', 'error', 'alert'); return; }
    if (isShot) {
      const size = result.width && result.height ? ` · ${result.width}×${result.height}${result.clipped ? ' (уменьшен)' : ''}` : '';
      toast(`Снимок сохранён: ${fileNameOf(result.path)}${size}`, 'success', 'camera');
    } else if (action === 'save-mhtml') {
      toast(`Страница сохранена: ${fileNameOf(result.path)} · ${formatBytes(Number(result.size) || 0)}`, 'success', 'file');
    }
  }

  async function screenshotActivePage(mode = 'visible') {
    const tab = activeTab();
    const id = activeWebviewId();
    if (!tab || !id || !/^https?:\/\//i.test(tab.url || '')) { toast('Сначала откройте страницу сайта — тогда можно сделать снимок', 'info', 'camera'); return; }
    if (!api.page || !api.page.screenshot) return;
    let res;
    try { res = await api.page.screenshot({ webContentsId: id, mode }); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось сделать снимок' }; }
    finishPageAction(res, mode === 'full' ? 'screenshot-full' : 'screenshot');
  }

  async function saveActivePageMhtml() {
    const tab = activeTab();
    const id = activeWebviewId();
    if (!tab || !id || !/^https?:\/\//i.test(tab.url || '')) { toast('Сначала откройте страницу сайта — тогда её можно сохранить', 'info', 'file'); return; }
    if (!api.page || !api.page.save) return;
    let res;
    try { res = await api.page.save({ webContentsId: id }); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось сохранить страницу' }; }
    finishPageAction(res, 'save-mhtml');
  }

  function openViewSource(url) {
    const raw = String(url || '');
    if (!/^https?:\/\//i.test(raw)) { toast('Исходный код доступен только для веб-страницы', 'info', 'code'); return; }
    newTab({ url: `view-source:${raw}`, focusWeb: true });
  }

  function viewSourceActivePage() {
    const tab = activeTab();
    if (!tab || !/^https?:\/\//i.test(tab.url || '')) { toast('Исходный код доступен только для открытой веб-страницы', 'info', 'code'); return; }
    openViewSource(tab.url);
  }

  /* ------------------------------------------------------------------ */
  /*  Стартовая страница                                                 */
  /* ------------------------------------------------------------------ */

  function currentPeriod(date = new Date()) {
    const h = date.getHours();
    if (h >= 5 && h < 12) return 1;
    if (h >= 12 && h < 18) return 2;
    if (h >= 18 && h < 23) return 3;
    return 4;
  }
  const PERIOD_WORDS = { 1: ['Доброе', 'утро'], 2: ['Добрый', 'день'], 3: ['Добрый', 'вечер'], 4: ['Доброй', 'ночи'] };

  function greetingHtml(now = new Date()) {
    const st = state.settings.start;
    const name = (st.name || '').trim();
    if (st.greetingMode === 'custom') {
      const raw = (st.customGreeting || '').trim() || 'Добро пожаловать';
      const words = raw.split(/\s+/);
      const last = words.pop();
      return `${words.length ? `${esc(words.join(' '))} ` : ''}<span class="grad">${esc(last)}</span>`;
    }
    const period = currentPeriod(now);
    const [first, second] = PERIOD_WORDS[period];
    if (name) return `${esc(first)} ${esc(second)}, <span class="grad">${esc(name)}</span>`;
    return `${esc(first)} <span class="grad">${esc(second)}</span>`;
  }

  function formatClock(date) {
    if (state.settings.start.clockFormat === '12') {
      const h = date.getHours();
      const h12 = h % 12 || 12;
      const suffix = h < 12 ? 'AM' : 'PM';
      return `${h12}:${String(date.getMinutes()).padStart(2, '0')} ${suffix}`;
    }
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  function formatDate(date) {
    try {
      const raw = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(date);
      return raw.charAt(0).toUpperCase() + raw.slice(1);
    } catch {
      return '';
    }
  }

  function quickLinkItemHtml(link) {
    return `<div class="ql-item">
      <div class="ql-tile-wrap">
        <button type="button" class="ql-tile" data-action="quick-open" data-id="${esc(link.id)}" title="${esc(`${link.title} — ${link.url}`)}">
          <span class="ql-emoji">${esc(link.emoji || '🌐')}</span>
        </button>
        ${linksEditing ? `<button type="button" class="ql-remove" data-action="quick-remove" data-id="${esc(link.id)}" title="Удалить ссылку" aria-label="Удалить ссылку">${icon('x', 11)}</button>` : ''}
      </div>
      <span class="ql-title">${esc(link.title)}</span>
    </div>`;
  }

  function renderStartPage() {
    closeStartSuggestions();
    const s = state.settings;
    const st = s.start;
    const now = new Date();
    const engine = engineInfo();
    const showClockBlock = !!(st.showClock || st.showDate);
    const clockHtml = `<div class="start-clock glass-pill" ${showClockBlock ? '' : 'hidden'}>
      <span class="clock-dot"></span>
      ${st.showClock ? `<span class="clock-time">${esc(formatClock(now))}</span>` : ''}
      ${st.showClock && st.showDate ? '<span class="clock-sep"></span>' : ''}
      ${st.showDate ? `<span class="clock-date">${esc(formatDate(now))}</span>` : ''}
    </div>`;

    const links = Array.isArray(st.quickLinks) ? st.quickLinks : [];
    const linksHtml = st.showQuickLinks ? `<div class="start-links-block">
      ${st.quickLinksTitle && st.quickLinksTitle.trim() ? `<div class="start-links-title">${esc(st.quickLinksTitle.trim())}</div>` : ''}
      <div class="quick-links">
        ${links.map(quickLinkItemHtml).join('')}
        <div class="ql-item">
          <div class="ql-tile-wrap">
            <button type="button" class="ql-tile ql-add" data-action="quick-add" title="Добавить ссылку" aria-label="Добавить ссылку">${icon('plus', 22)}</button>
          </div>
          <span class="ql-title">Добавить</span>
        </div>
      </div>
      ${linksEditing ? `<div class="start-edit-hint">${icon('info', 14)}<span>Нажмите на ссылку, чтобы изменить её. Крестик — удалить, «Добавить» — новая ссылка.</span></div>` : ''}
    </div>` : '';

    const searchHtml = st.showSearch ? `<form class="start-search" id="start-search" autocomplete="off">
      <span class="start-engine" style="--engine-color:${engine.color ? esc(engine.color) : 'linear-gradient(135deg, var(--accent), var(--accent-2))'}">${esc(engine.glyph)}</span>
      <input id="start-search-input" type="text" placeholder="${esc(engine.placeholder)}" spellcheck="false" autocomplete="off" aria-label="Поиск или адрес сайта">
      <button type="submit" class="start-search-go" title="Найти" aria-label="Найти">${icon('arrow-right', 19)}</button>
      <div class="start-suggest glass-panel" id="start-suggest" role="listbox" aria-label="Подсказки поиска" hidden></div>
    </form>` : '';

    const brandHtml = st.showLogo ? `<div class="start-brand">${logo(40)}<span class="start-brand-word">lume</span></div>` : '';
    const subtitle = (st.subtitle || '').trim();
    const tip = (st.tipText || '').trim();
    const privateNoteHtml = IS_PRIVATE ? `<div class="start-private-note" role="note">
      <span class="start-private-art">${icon('incognito', 20)}</span>
      <div class="start-private-text">
        <b>Приватное окно</b>
        <span>История, куки, кеш и данные сайтов не сохраняются на диск. Скачанные файлы останутся в папке «Загрузки».</span>
      </div>
    </div>` : '';
    const privateBtnHtml = IS_PRIVATE ? '' : `<button type="button" class="glass-pill start-private-btn" id="start-private-btn" data-action="open-private" title="Открыть приватное окно (Ctrl+Shift+N)">${icon('incognito', 14)}<span>Приватное окно</span></button>`;

    el.startPage.className = `start-page${st.align === 'left' ? ' align-left' : ''}${linksEditing ? ' editing' : ''}`;
    el.startPage.innerHTML = `<div class="start-inner">
      <div class="start-top">
        <div class="start-top-side"></div>
        ${clockHtml}
        <div class="start-top-side start-top-right">
          ${privateBtnHtml}
          <button type="button" class="glass-pill start-edit-btn${linksEditing ? ' is-active' : ''}" id="start-edit-btn" title="${linksEditing ? 'Завершить редактирование' : 'Изменить быстрые ссылки'}">
            ${icon(linksEditing ? 'check' : 'edit', 14)}<span>${linksEditing ? 'Готово' : 'Изменить'}</span>
          </button>
        </div>
      </div>
      <div class="start-hero">
        ${privateNoteHtml}
        ${brandHtml}
        <h1 class="start-greeting">${greetingHtml(now)}</h1>
        ${subtitle ? `<p class="start-subtitle">${esc(subtitle)}</p>` : ''}
        ${searchHtml}
        ${linksHtml}
      </div>
      ${st.showTip && tip ? `<div class="start-footer"><div class="start-tip">${icon('keyboard', 14)}<span>${esc(tip)}</span></div></div>` : ''}
    </div>`;
    lastAutoGreetingPeriod = st.greetingMode === 'auto' ? currentPeriod(now) : null;
    updateClock();
    const tab = activeTab();
    el.startPage.hidden = !!(tab && tab.url);
  }

  function updateClock() {
    if (document.hidden) return;
    const now = new Date();
    const s = state.settings.start;
    const timeEl = $('.clock-time', el.startPage);
    if (timeEl) timeEl.textContent = formatClock(now);
    const dateEl = $('.clock-date', el.startPage);
    if (dateEl) dateEl.textContent = formatDate(now);
    if (s.greetingMode === 'auto') {
      const period = currentPeriod(now);
      if (lastAutoGreetingPeriod !== null && lastAutoGreetingPeriod !== period && !linksEditing) {
        lastAutoGreetingPeriod = period;
        const hero = $('.start-greeting', el.startPage);
        if (hero) hero.innerHTML = greetingHtml(now);
      }
      lastAutoGreetingPeriod = period;
    }
  }

  function focusStartSearch() {
    if (!el.startPage || el.startPage.hidden) return;
    requestAnimationFrame(() => {
      const input = $('#start-search-input', el.startPage);
      if (input) {
        try { input.focus({ preventScroll: true }); } catch { input.focus(); }
      }
    });
  }

  function removeQuickLink(id) {
    const links = state.settings.start.quickLinks;
    const index = links.findIndex((l) => l.id === id);
    if (index < 0) return false;
    links.splice(index, 1);
    applySettings();
    scheduleSave();
    return true;
  }

  /* ------------------------------------------------------------------ */
  /*  Редактор быстрых ссылок                                            */
  /* ------------------------------------------------------------------ */

  function openQuickLinkModal(linkId) {
    const existing = linkId ? state.settings.start.quickLinks.find((l) => l.id === linkId) : null;
    if (linkId && !existing) return;
    const emojis = ['🌐', '▶️', '🎧', '📚', '💬', '🛒', '📰', '🎨', '💡', '🐙', '✈️', '📷', '🎮', '💼', '🍿', '⭐'];
    const body = `<form id="ql-form" novalidate>
      <div class="field">
        <label class="field-label" for="ql-name">Название</label>
        <input class="field-input" id="ql-name" data-select-on-focus="true" maxlength="28" placeholder="Например, YouTube" value="${esc(existing ? existing.title : '')}" autocomplete="off" spellcheck="false" autofocus>
      </div>
      <div class="field">
        <label class="field-label" for="ql-url">Адрес сайта</label>
        <input class="field-input" id="ql-url" maxlength="2048" placeholder="https://example.com" value="${esc(existing ? existing.url : '')}" autocomplete="off" spellcheck="false">
        <div class="field-hint">Можно без https:// — Lume подставит его сам.</div>
      </div>
      <div class="field">
        <label class="field-label" for="ql-emoji">Эмодзи</label>
        <input class="field-input" id="ql-emoji" maxlength="8" placeholder="🌐" value="${esc(existing ? existing.emoji : '🌐')}" autocomplete="off" spellcheck="false" style="width:96px; text-align:center; font-size:17px;">
        <div class="emoji-row">${emojis.map((e) => `<button type="button" class="emoji-chip" data-emoji="${e}" title="Выбрать ${e}">${e}</button>`).join('')}</div>
      </div>
    </form>`;
    const actions = `${existing ? `<button type="button" class="btn danger small" data-ql-delete>${icon('trash', 15)}<span>Удалить</span></button><span class="spacer"></span>` : ''}
      <button type="button" class="btn" data-modal-close>Отмена</button>
      <button type="submit" form="ql-form" class="btn primary">${icon('check', 16)}<span>${existing ? 'Сохранить' : 'Добавить'}</span></button>`;
    showModal(modalShell({
      iconName: existing ? 'edit' : 'plus',
      title: existing ? 'Изменить ссылку' : 'Новая ссылка',
      sub: 'Название, адрес и эмодзи — ссылка сразу появится на стартовой странице.',
      body,
      actions,
    }), (modal) => {
      const form = $('#ql-form', modal);
      const nameInput = $('#ql-name', modal);
      const urlInput = $('#ql-url', modal);
      const emojiInput = $('#ql-emoji', modal);
      const errEl = $('#modal-error', modal);
      $$('[data-emoji]', modal).forEach((btn) => btn.addEventListener('click', () => {
        emojiInput.value = btn.dataset.emoji;
        emojiInput.focus();
      }));
      if (existing) {
        $('[data-ql-delete]', modal).addEventListener('click', () => {
          removeQuickLink(existing.id);
          closeModal();
          toast('Ссылка удалена', 'info', 'trash');
        });
      }
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        errEl.textContent = '';
        const title = nameInput.value.trim();
        const rawUrl = urlInput.value.trim();
        const emoji = firstGrapheme(emojiInput.value.trim()) || '🌐';
        if (!title) {
          errEl.textContent = 'Придумайте короткое название для ссылки.';
          nameInput.focus();
          return;
        }
        const parsed = normalizeInput(rawUrl);
        if (!rawUrl || !parsed || parsed.type !== 'url') {
          errEl.textContent = 'Укажите адрес сайта, например example.com или https://example.com.';
          urlInput.focus();
          return;
        }
        const links = state.settings.start.quickLinks;
        if (existing) {
          existing.title = title;
          existing.url = parsed.url;
          existing.emoji = emoji;
        } else {
          if (links.length >= 24) {
            errEl.textContent = 'Уже 24 ссылки — больше не поместится. Удалите пару старых.';
            return;
          }
          links.push({ id: uid('ql'), title, url: parsed.url, emoji });
        }
        applySettings();
        scheduleSave();
        closeModal();
        toast(existing ? 'Ссылка обновлена' : 'Ссылка добавлена', 'success', existing ? 'edit' : 'plus');
      });
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Омнибокс и подсказки                                               */
  /* ------------------------------------------------------------------ */

  function focusOmnibox() {
    if (downloadsOpen) toggleDownloads(false);
    const tab = activeTab();
    const raw = tab && tab.url ? tab.url : '';
    omniboxState.mode = 'nav';
    omniboxState.initialUrl = raw;
    if (document.activeElement === el.omniboxInput) {
      omniboxState.editing = true;
      el.omniboxInput.value = raw;
      try { el.omniboxInput.select(); } catch { /* ignore */ }
      openOmniboxPanel();
    } else {
      el.omniboxInput.focus();
    }
  }

  function hideOmniboxPanel() {
    el.omniboxPanel.hidden = true;
    omniboxState.items = [];
    omniboxState.activeIndex = 0;
    if (omniboxNet.timer) { clearTimeout(omniboxNet.timer); omniboxNet.timer = 0; }
    omniboxNet.pendingKey = '';
  }

  function highlightText(text, query) {
    const src = String(text ?? '');
    const q = String(query || '').trim();
    if (!q) return esc(src);
    try {
      const re = new RegExp(`(${escapeRegex(q)})`, 'ig');
      return src.split(re).map((part, i) => (i % 2 === 1 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
    } catch {
      return esc(src);
    }
  }

  const MAX_OMNIBOX_ITEMS = 9;

  function netSuggestKey(engine, query) {
    return `${engine}:${String(query || '').trim().toLowerCase()}`;
  }

  function getNetSuggestions(engine, query) {
    const key = netSuggestKey(engine, query);
    const entry = netSuggest.cache.get(key);
    if (!entry) return null;
    if (Date.now() - entry.at > entry.ttl) {
      netSuggest.cache.delete(key);
      return null;
    }
    return entry.suggestions;
  }

  function storeNetSuggestions(key, suggestions, ttl) {
    if (netSuggest.cache.has(key)) netSuggest.cache.delete(key);
    netSuggest.cache.set(key, { at: Date.now(), ttl, suggestions });
    while (netSuggest.cache.size > NET_SUGGEST_MAX_CACHE) netSuggest.cache.delete(netSuggest.cache.keys().next().value);
  }

  function fetchNetSuggestions(engine, query, callback) {
    const clean = String(query || '').trim();
    if (!clean || engine === 'custom') return;
    const key = netSuggestKey(engine, clean);
    const running = netSuggest.inflight.get(key);
    if (running) { running.push(callback); return; }
    const callbacks = [callback];
    netSuggest.inflight.set(key, callbacks);
    Promise.resolve()
      .then(() => api.suggest.query(engine, clean))
      .then((res) => {
        if (res && res.ok && Array.isArray(res.suggestions)) {
          const list = res.suggestions
            .filter((item) => typeof item === 'string' && item.trim())
            .map((item) => item.trim())
            .slice(0, 8);
          storeNetSuggestions(key, list, NET_SUGGEST_TTL);
        } else {
          // Короткая «отрицательная» запись, чтобы при обрыве сети не долбить сервис на каждую букву.
          storeNetSuggestions(key, [], NET_SUGGEST_FAIL_TTL);
        }
      })
      .catch(() => { storeNetSuggestions(key, [], NET_SUGGEST_FAIL_TTL); })
      .then(() => {
        netSuggest.inflight.delete(key);
        for (const cb of callbacks) { try { cb(key); } catch { /* ignore */ } }
      });
  }

  function scheduleNetSuggestions(slot, engine, query, isStillWanted, onResult) {
    if (IS_PRIVATE || !api.suggest || !engine || engine === 'custom') return;
    const clean = String(query || '').trim();
    if (!clean) return;
    if (getNetSuggestions(engine, clean) !== null) return;
    const key = netSuggestKey(engine, clean);
    if (slot.pendingKey === key) return;
    if (slot.timer) clearTimeout(slot.timer);
    slot.pendingKey = key;
    slot.timer = setTimeout(() => {
      slot.timer = 0;
      if (slot.pendingKey === key) slot.pendingKey = '';
      if (!isStillWanted(clean)) return;
      fetchNetSuggestions(engine, clean, (doneKey) => {
        if (isStillWanted(clean)) onResult(doneKey);
      });
    }, NET_SUGGEST_DEBOUNCE);
  }

  function suggestionKey(item) {
    if (!item) return '';
    if (item.type === 'entry' || item.type === 'url') return `${item.type}:${item.url || ''}`;
    if (item.type === 'search' || item.type === 'suggest') return `${item.type}:${String(item.text ?? item.query ?? '').toLowerCase()}`;
    return String(item.type || '');
  }

  function buildSuggestions() {
    const tab = activeTab();
    const q = el.omniboxInput.value.trim();
    const qLower = q.toLowerCase();
    const isNavMode = omniboxState.mode === 'nav' && q === (omniboxState.initialUrl || '').trim();
    const items = [];
    let heading = '';

    if (!q || isNavMode) {
      const activeUrl = tab && tab.url ? tab.url : '';
      const seen = new Set();
      for (const h of state.history) {
        if (items.length >= 6) break;
        if (h.url === activeUrl || seen.has(h.url)) continue;
        seen.add(h.url);
        items.push({ type: 'entry', kind: 'history', title: h.title || hostOf(h.url), url: h.url, favicon: h.favicon });
      }
      for (const b of state.bookmarks) {
        if (items.length >= 7) break;
        if (seen.has(b.url)) continue;
        seen.add(b.url);
        items.push({ type: 'entry', kind: 'bookmark', title: b.title || hostOf(b.url), url: b.url, favicon: b.favicon });
      }
      if (!items.length) {
        for (const link of state.settings.start.quickLinks) {
          if (items.length >= 6) break;
          items.push({ type: 'entry', kind: 'quick', title: link.title, url: link.url, favicon: '', emoji: link.emoji });
        }
      }
      heading = items.some((i) => i.kind === 'bookmark') ? 'Недавнее и закладки' : items.some((i) => i.kind === 'history') ? 'Недавние' : 'Начать с';
      for (const item of items) item.section = heading;
    } else {
      const parsed = normalizeInput(q);
      if (parsed) {
        if (parsed.type === 'search') items.push({ type: 'search', query: parsed.query, section: '' });
        else if (parsed.type === 'url') items.push({ type: 'url', url: parsed.url, section: '' });
        else if (parsed.type === 'blocked') items.push({ type: 'blocked', section: '', query: q, kind: parsed.scheme || '' });
        else items.push({ type: 'newtab', section: '' });
      }
      const engineKey = state.settings.search.engine;
      if (parsed && parsed.type === 'search' && !IS_PRIVATE && engineKey !== 'custom') {
        const engine = engineInfo();
        const suggestions = getNetSuggestions(engineKey, parsed.query);
        if (suggestions && suggestions.length) {
          const section = `Подсказки ${engine.name}`;
          for (const text of suggestions) {
            if (items.length >= 1 + NET_SUGGEST_MAX) break;
            items.push({ type: 'suggest', text, query: parsed.query, source: engine.name, section });
          }
        }
        scheduleNetSuggestions(
          omniboxNet, engineKey, parsed.query,
          (check) => {
            if (!omniboxState.editing || omniboxState.mode !== 'query') return false;
            if (state.settings.search.engine !== engineKey) return false;
            const current = normalizeInput(el.omniboxInput.value.trim());
            return !!current && current.type === 'search' && current.query === check;
          },
          () => {
            if (!omniboxState.editing || omniboxState.mode !== 'query' || el.omniboxPanel.hidden) return;
            const prevItem = omniboxState.moved ? omniboxState.items[omniboxState.activeIndex] : null;
            const prevKey = prevItem ? suggestionKey(prevItem) : '';
            buildSuggestions();
            if (prevKey) {
              const idx = omniboxState.items.findIndex((item) => suggestionKey(item) === prevKey);
              if (idx >= 0) {
                omniboxState.activeIndex = idx;
                omniboxState.moved = true;
              }
            }
            renderOmniboxPanel();
          }
        );
      }
      const seen = new Set(items.map((i) => i.url).filter(Boolean));
      const localStart = items.length;
      const addMatches = (list, kind) => {
        for (const entry of list) {
          if (items.length >= MAX_OMNIBOX_ITEMS) break;
          if (!entry || !entry.url || seen.has(entry.url)) continue;
          const haystack = `${entry.title || ''} ${entry.url}`.toLowerCase();
          if (!haystack.includes(qLower)) continue;
          seen.add(entry.url);
          items.push({ type: 'entry', kind, title: entry.title || hostOf(entry.url), url: entry.url, favicon: entry.favicon || '', emoji: entry.emoji || '', section: '' });
        }
      };
      addMatches(state.bookmarks, 'bookmark');
      addMatches(state.history, 'history');
      if (items.length > localStart) {
        for (let i = localStart; i < items.length; i++) items[i].section = 'Закладки и история';
      }
    }

    omniboxState.items = items;
    omniboxState.heading = heading;
    omniboxState.highlightQuery = isNavMode || !q ? '' : q;
    omniboxState.activeIndex = items.length ? 0 : -1;
    omniboxState.moved = false;
  }

  function suggestionIconHtml(item) {
    if (item.type === 'entry') {
      if (item.kind === 'quick' && item.emoji) {
        return `<span class="sug-icon"><span class="fav"><span class="fav-letter" style="--h:${hashHue(item.url)}; font-size:14px; background:linear-gradient(135deg, rgba(var(--accent-rgb), .25), rgba(var(--accent-2-rgb), .2)); color:var(--text);">${esc(item.emoji)}</span></span></span>`;
      }
      return `<span class="sug-icon site">${faviconHtml(item, false, 22)}</span>`;
    }
    if (item.type === 'search' || item.type === 'suggest') return `<span class="sug-icon">${icon('search', 16)}</span>`;
    if (item.type === 'url') return `<span class="sug-icon">${icon('arrow-up-right', 16)}</span>`;
    return `<span class="sug-icon">${icon('plus', 16)}</span>`;
  }

  function suggestionKind(item) {
    if (item.type === 'entry') return item.kind || 'entry';
    return item.type || 'item';
  }

  function suggestionItemHtml(item, index, activeIndex, hq) {
    const active = index === activeIndex;
    let title = '';
    let sub = '';
    let primary = '';
    let tag = '';
    if (item.type === 'search') {
      primary = ' primary';
      title = `Искать «${esc(item.query)}»`;
      sub = `${esc(engineInfo().name)} · запрос в интернете`;
    } else if (item.type === 'suggest') {
      title = highlightText(item.text, hq);
      sub = `${esc(item.source || engineInfo().name)} · поисковая подсказка`;
    } else if (item.type === 'url') {
      primary = ' primary';
      title = `Перейти на ${highlightText(hostOf(item.url), hq)}`;
      sub = esc(item.url);
    } else if (item.type === 'blocked') {
      title = 'Такой адрес нельзя открыть в Lume';
      sub = 'Открываются только адреса http:// и https://';
    } else if (item.type === 'newtab') {
      primary = ' primary';
      title = 'Открыть новую вкладку';
      sub = 'Стартовая страница Lume';
    } else {
      title = highlightText(item.title || hostOf(item.url), hq);
      sub = highlightText(item.url, hq);
      tag = item.kind === 'bookmark' ? 'Закладка' : item.kind === 'quick' ? 'Ссылка' : 'История';
    }
    return `<button type="button" class="sug-item${primary}${active ? ' active' : ''}" data-sug-index="${index}" data-kind="${esc(suggestionKind(item))}">
        ${suggestionIconHtml(item)}
        <span class="sug-main"><span class="sug-title">${title}</span><span class="sug-sub">${sub}</span></span>
        ${tag ? `<span class="sug-tag">${tag}</span>` : ''}
        <span class="sug-enter">${icon('arrow-up-right', 14)}</span>
      </button>`;
  }

  function suggestionListHtml(items, activeIndex, hq) {
    let html = '';
    let lastSection = null;
    items.forEach((item, index) => {
      const section = item.section || '';
      if (section && section !== lastSection) html += `<div class="sug-section-label">${esc(section)}</div>`;
      if (section) lastSection = section;
      html += suggestionItemHtml(item, index, activeIndex, hq);
    });
    return html;
  }

  function renderOmniboxPanel() {
    const items = omniboxState.items;
    const hq = omniboxState.highlightQuery || '';
    let html = suggestionListHtml(items, omniboxState.activeIndex, hq);
    html += `<div class="sug-footer"><span><b>↑</b> <b>↓</b> выбрать</span><span><b>Enter</b> открыть</span><span><b>Ctrl+Enter</b> новая вкладка</span><span><b>Esc</b> закрыть</span></div>`;
    el.omniboxPanel.innerHTML = html;
    el.omniboxPanel.hidden = false;
    const activeEl = $('.sug-item.active', el.omniboxPanel);
    if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
  }

  function openOmniboxPanel() {
    if (!el.modalRoot.classList.contains('open')) {
      if (studioOpen) { /* панель подсказок рисуется поверх — ничего не закрываем */ }
      if (musicPanelOpen) toggleMusicPanel(false);
      buildSuggestions();
      if (!omniboxState.items.length) {
        hideOmniboxPanel();
        return;
      }
      renderOmniboxPanel();
    }
  }

  function closeOmniboxAndRevert() {
    hideOmniboxPanel();
    omniboxState.editing = false;
    omniboxState.mode = 'nav';
    try { el.omniboxInput.blur(); } catch { /* ignore */ }
    syncOmniboxFromTab();
  }

  function executeSuggestion(item, { newTab: openInNew = false } = {}) {
    if (!item) return;
    hideOmniboxPanel();
    omniboxState.editing = false;
    try { el.omniboxInput.blur(); } catch { /* ignore */ }
    if (item.type === 'blocked') {
      toast('Такой адрес нельзя открыть в Lume', 'info', 'lock');
      closeOmniboxAndRevert();
      return;
    }
    if (item.type === 'newtab') {
      linksEditing = false;
      newTab({ focusStart: true });
      return;
    }
    if (item.type === 'search' || item.type === 'suggest') {
      const url = searchUrl(item.type === 'suggest' ? item.text : item.query);
      if (openInNew) newTab({ url, focusWeb: true });
      else navigateActive(url, { focus: true });
      return;
    }
    if (openInNew) newTab({ url: item.url, focusWeb: true });
    else navigateActive(item.url, { focus: true });
  }

  function submitOmnibox({ newTab: openInNew = false } = {}) {
    const raw = el.omniboxInput.value.trim();
    if (!raw) return;
    hideOmniboxPanel();
    omniboxState.editing = false;
    try { el.omniboxInput.blur(); } catch { /* ignore */ }
    const parsed = normalizeInput(raw);
    if (!parsed) return;
    if (parsed.type === 'blocked') {
      toast('Такой адрес нельзя открыть в Lume', 'info', 'lock');
      closeOmniboxAndRevert();
      return;
    }
    if (openInNew) {
      if (parsed.type === 'newtab') newTab({ focusStart: true });
      else navigateActive(parsed, { newTab: true, focus: true });
    } else if (parsed.type === 'newtab') {
      navigateActive(parsed);
    } else {
      navigateActive(parsed, { focus: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Подсказки на стартовой странице                                    */
  /* ------------------------------------------------------------------ */

  const START_SUGGEST_MAX = 8;

  function startSearchInput() {
    return $('#start-search-input', el.startPage);
  }

  function closeStartSuggestions() {
    if (startNet.timer) { clearTimeout(startNet.timer); startNet.timer = 0; }
    startNet.pendingKey = '';
    startSuggestState.open = false;
    startSuggestState.query = '';
    startSuggestState.rawQuery = '';
    startSuggestState.engine = '';
    startSuggestState.items = [];
    startSuggestState.activeIndex = 0;
    startSuggestState.moved = false;
    const box = $('#start-suggest', el.startPage);
    if (box) {
      box.hidden = true;
      box.innerHTML = '';
    }
  }

  function buildStartSuggestions() {
    const input = startSearchInput();
    const q = input ? input.value.trim() : '';
    if (!q) return false;
    const engineKey = state.settings.search.engine;
    const engine = engineInfo();
    const parsed = normalizeInput(q);
    const queryText = parsed && parsed.type === 'search' ? parsed.query : '';
    const items = [];
    if (parsed && parsed.type === 'url') items.push({ type: 'url', url: parsed.url, section: '' });
    else items.push({ type: 'search', query: queryText || q, section: '' });

    if (queryText && !IS_PRIVATE && engineKey !== 'custom') {
      const suggestions = getNetSuggestions(engineKey, queryText);
      if (suggestions && suggestions.length) {
        const section = `Подсказки ${engine.name}`;
        for (const text of suggestions) {
          if (items.length >= 1 + NET_SUGGEST_MAX) break;
          items.push({ type: 'suggest', text, query: queryText, source: engine.name, section });
        }
      }
    }

    // Локальные совпадения: закладки, история и быстрые ссылки — как в адресной строке.
    const seen = new Set(items.map((i) => i.url).filter(Boolean));
    const qLower = q.toLowerCase();
    const localStart = items.length;
    const addMatches = (list, kind) => {
      for (const entry of list) {
        if (items.length >= START_SUGGEST_MAX) break;
        if (!entry || !entry.url || seen.has(entry.url)) continue;
        const haystack = `${entry.title || ''} ${entry.url}`.toLowerCase();
        if (!haystack.includes(qLower)) continue;
        seen.add(entry.url);
        items.push({ type: 'entry', kind, title: entry.title || hostOf(entry.url), url: entry.url, favicon: entry.favicon || '', emoji: entry.emoji || '', section: '' });
      }
    };
    addMatches(state.bookmarks, 'bookmark');
    addMatches(state.history, 'history');
    if (items.length < START_SUGGEST_MAX) addMatches(state.settings.start.quickLinks, 'quick');
    if (items.length > localStart) {
      const localItems = items.slice(localStart);
      const localSection = localItems.some((item) => item.kind !== 'quick') ? 'Закладки и история' : 'Быстрый доступ';
      for (const item of localItems) item.section = localSection;
    }

    // Если пользователь уже выбрал строку стрелками, сохраняем выбор на том же элементе.
    const prevItem = startSuggestState.open && startSuggestState.moved
      ? startSuggestState.items[startSuggestState.activeIndex]
      : null;
    const prevKey = prevItem ? suggestionKey(prevItem) : '';

    startSuggestState.open = true;
    startSuggestState.query = queryText;
    startSuggestState.rawQuery = q;
    startSuggestState.engine = engineKey;
    startSuggestState.items = items;
    if (prevKey) {
      const idx = items.findIndex((item) => suggestionKey(item) === prevKey);
      startSuggestState.activeIndex = idx >= 0 ? idx : 0;
      startSuggestState.moved = idx >= 0;
    } else {
      startSuggestState.activeIndex = 0;
      startSuggestState.moved = false;
    }

    if (queryText && !IS_PRIVATE && engineKey !== 'custom') {
      scheduleNetSuggestions(
        startNet, engineKey, queryText,
        (check) => {
          if (!startSuggestState.open || state.settings.search.engine !== engineKey) return false;
          const current = startSearchInput();
          return !!current && current.value.trim() === check;
        },
        () => {
          if (!startSuggestState.open) return;
          buildStartSuggestions();
          renderStartSuggestions();
        }
      );
    }
    return true;
  }

  function scrollSuggestionIntoView(box, node) {
    if (!box || !node) return;
    const top = node.offsetTop;
    const bottom = top + node.offsetHeight;
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }

  function renderStartSuggestions() {
    const box = $('#start-suggest', el.startPage);
    if (!box) return;
    if (!startSuggestState.open || !startSuggestState.items.length) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.innerHTML = suggestionListHtml(startSuggestState.items, startSuggestState.activeIndex, startSuggestState.rawQuery || '');
    box.hidden = false;
    const active = $('.sug-item.active', box);
    if (active) scrollSuggestionIntoView(box, active);
  }

  function updateStartSuggestActive() {
    const box = $('#start-suggest', el.startPage);
    if (!box) return;
    let active = null;
    $$('.sug-item', box).forEach((node, idx) => {
      const on = idx === startSuggestState.activeIndex;
      node.classList.toggle('active', on);
      if (on) active = node;
    });
    if (active) scrollSuggestionIntoView(box, active);
  }

  function chooseStartSuggestion(item, { newTab: openInNew = false } = {}) {
    if (!item) return;
    closeStartSuggestions();
    const input = startSearchInput();
    if (input) {
      input.value = '';
      try { input.blur(); } catch { /* ignore */ }
    }
    linksEditing = false;
    let url = '';
    if (item.type === 'search' || item.type === 'suggest') url = searchUrl(item.type === 'suggest' ? item.text : item.query);
    else if (item.type === 'url' || item.type === 'entry') url = item.url;
    if (!url) return;
    if (openInNew) newTab({ url, focusWeb: true });
    else navigateActive(url, { focus: true });
  }

  function onStartSearchInput() {
    const input = startSearchInput();
    if (!input) return;
    closeStartSuggestions();
    if (!input.value.trim()) return;
    if (buildStartSuggestions()) renderStartSuggestions();
  }

  function onStartSearchKeydown(event) {
    if (event.target.id !== 'start-search-input') return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!startSuggestState.open) {
        if (!event.target.value.trim()) return;
        if (buildStartSuggestions()) renderStartSuggestions();
      }
      const items = startSuggestState.items;
      if (!startSuggestState.open || !items.length) return;
      event.preventDefault();
      event.stopPropagation();
      const dir = event.key === 'ArrowDown' ? 1 : -1;
      startSuggestState.activeIndex = (startSuggestState.activeIndex + dir + items.length) % items.length;
      startSuggestState.moved = true;
      updateStartSuggestActive();
      return;
    }
    if (event.key === 'Enter') {
      const items = startSuggestState.items;
      if (startSuggestState.open && startSuggestState.activeIndex >= 0 && items[startSuggestState.activeIndex]) {
        event.preventDefault();
        event.stopPropagation();
        chooseStartSuggestion(items[startSuggestState.activeIndex]);
      }
      return;
    }
    if (event.key === 'Escape') {
      if (startSuggestState.open) {
        event.preventDefault();
        event.stopPropagation();
        closeStartSuggestions();
      }
      return;
    }
    if (event.key === 'Tab') closeStartSuggestions();
  }

  function onStartSearchFocus(event) {
    if (event.target.id !== 'start-search-input') return;
    if (startSuggestState.open) return;
    if (!event.target.value.trim()) return;
    if (buildStartSuggestions()) renderStartSuggestions();
  }

  function onStartSearchBlur(event) {
    if (event.target.id !== 'start-search-input') return;
    setTimeout(() => {
      const active = document.activeElement;
      const input = startSearchInput();
      if (input && active === input) return;
      const box = $('#start-suggest', el.startPage);
      if (box && active && box.contains(active)) return;
      closeStartSuggestions();
    }, 110);
  }

  /* ------------------------------------------------------------------ */
  /*  Студия: оболочка и рендер                                          */
  /* ------------------------------------------------------------------ */

  function initStudioShell() {
    el.studio.innerHTML = `<div class="studio-head">
        <div class="studio-title-row">
          <div class="studio-badge">${icon('sliders', 18)}</div>
          <div class="studio-heading">
            <h2 class="studio-title">Студия</h2>
            <p class="studio-sub">Настрой всё под себя</p>
          </div>
          <div class="studio-tools">
            <button type="button" class="studio-tool" data-action="theme-random" title="Случайная палитра">${icon('shuffle', 15)}</button>
            <button type="button" class="studio-tool" data-action="save-theme" title="Сохранить тему">${icon('bookmark-plus', 15)}</button>
            <button type="button" class="studio-tool" data-action="import" title="Импортировать настройки">${icon('upload', 15)}</button>
            <button type="button" class="studio-tool" data-action="export" title="Экспортировать настройки">${icon('download', 15)}</button>
          </div>
          <button type="button" class="studio-close" data-action="close-studio" title="Закрыть (Esc)" aria-label="Закрыть студию">${icon('x', 16)}</button>
        </div>
        <div class="studio-tabs" role="tablist"></div>
      </div>
      <div class="studio-body" id="studio-body"></div>
      <div class="studio-foot">${icon('circle-check', 13)}<span>${IS_PRIVATE
        ? 'Приватное окно: изменения не сохраняются после закрытия'
        : 'Изменения применяются сразу и сохраняются автоматически'}</span></div>`;
    studioBody = $('#studio-body', el.studio);
    el.studio.setAttribute('aria-hidden', 'true');
    renderStudioTabs();
    renderStudioSection();
  }

  function visibleStudioTabs() {
    // В приватном окне дополнения отключены, как в инкогнито Chrome.
    return IS_PRIVATE ? STUDIO_TABS.filter((tab) => tab.id !== 'extensions') : STUDIO_TABS;
  }

  function renderStudioTabs() {
    const wrap = $('.studio-tabs', el.studio);
    if (!wrap) return;
    wrap.innerHTML = visibleStudioTabs().map((tab) => `<button type="button" class="studio-tab${tab.id === studioSection ? ' active' : ''}" data-tab="${tab.id}" role="tab" aria-selected="${tab.id === studioSection}">${icon(tab.icon, 16)}<span>${esc(tab.label)}</span></button>`).join('');
  }

  function switchStudioSection(id) {
    if (!STUDIO_SCHEMA[id]) return;
    if (IS_PRIVATE && id === 'extensions') return;
    studioSection = id;
    studioFolder = null;
    renderStudioTabs();
    renderStudioSection();
    syncStudioEntryButtons();
    if (id === 'extensions' && !IS_PRIVATE && !extensionsState.loaded) refreshExtensions();
  }

  function updateAbout() {
    const node = $('[data-about]', el.studio);
    if (!node || !appInfo) return;
    node.innerHTML = `<b>Lume ${esc(appInfo.version)}</b> · Electron ${esc(appInfo.electron)} · Chromium ${esc(appInfo.chrome)}<br>Настройки хранятся локально: ${esc(appInfo.userData)}`;
  }

  function formatRangeValue(def, value) {
    const n = Number(value);
    const unit = def.unit || '';
    if (def.scale) return `${Math.round(n * def.scale)}${unit}`;
    const digits = def.digits !== undefined ? def.digits : (Number(def.step) < 1 ? 1 : 0);
    return `${n.toFixed(digits)}${unit}`;
  }

  function updateRangeFill(input) {
    const min = Number(input.min);
    const max = Number(input.max);
    const value = Number(input.value);
    const pct = max === min ? 0 : ((value - min) / (max - min)) * 100;
    input.style.setProperty('--fill', `${clamp(pct, 0, 100)}%`);
  }

  function formatRangeFromDataset(input, value) {
    return formatRangeValue({
      min: Number(input.dataset.min), max: Number(input.dataset.max), step: Number(input.dataset.step),
      unit: input.dataset.unit || '', scale: Number(input.dataset.scale) || 1,
      digits: input.dataset.digits !== undefined ? Number(input.dataset.digits) : undefined,
    }, value);
  }

  function themeCardHtml({ id, name, theme, custom, active }) {
    const t = mergeDeep(DEFAULT_THEME, theme || {});
    const bg2 = t.backgroundType === 'solid' ? t.windowBg : t.windowBg2;
    const style = [
      `--pv-bg:${t.windowBg}`, `--pv-bg2:${bg2}`, `--pv-accent:${t.accent}`, `--pv-accent2:${t.accent2}`,
      `--pv-surface:${rgba(t.surface, clamp(t.surfaceOpacity + 0.1, 0.25, 0.9))}`,
      `--pv-border:${rgba(t.border, clamp(t.borderOpacity + 0.04, 0.05, 0.8))}`,
      `--pv-tab:${rgba(t.activeTabBg, Math.max(0.08, t.activeTabOpacity))}`,
      `--pv-angle:${Number(t.bgAngle) || 135}deg`,
    ].join(';');
    const action = custom ? 'apply-custom-theme' : 'apply-preset';
    return `<div class="preset-card-wrap${active ? ' active' : ''}" ${custom ? `data-custom-id="${esc(id)}"` : `data-preset-id="${esc(id)}"`}>
      <button type="button" class="preset-card" data-action="${action}" data-id="${esc(id)}" title="${custom ? 'Применить мою тему' : 'Применить тему'}">
        <div class="pp" style="${style}">
          <span class="pp-orb pp-orb-a"></span><span class="pp-orb pp-orb-b"></span>
          <div class="pp-win">
            <div class="pp-bar"><span class="pp-tab"></span><span class="pp-tab ghost"></span><span class="pp-tab ghost"></span></div>
            <div class="pp-field"><span class="pp-pill"></span><span class="pp-go"></span></div>
          </div>
        </div>
        <div class="preset-meta"><span class="preset-name">${esc(name)}</span><span class="preset-check">${icon('check', 11)}</span></div>
      </button>
      ${custom ? `<button type="button" class="preset-del" data-action="delete-theme" data-id="${esc(id)}" title="Удалить тему" aria-label="Удалить тему">${icon('x', 11)}</button>` : ''}
    </div>`;
  }

  function renderThemeGridHtml() {
    const s = state.settings;
    const presets = THEME_PRESETS.map((preset) => themeCardHtml({
      id: preset.id, name: preset.name, theme: preset.theme, custom: false,
      active: !s.customThemeId && s.themeId === preset.id,
    })).join('');
    const mine = state.customThemes.length
      ? `<div class="preset-grid" style="margin-top:10px">${state.customThemes.map((entry) => themeCardHtml({
        id: entry.id, name: entry.name, theme: entry.theme, custom: true, active: s.customThemeId === entry.id,
      })).join('')}</div>`
      : `<div class="mythemes-empty">${icon('bookmark-plus', 14)}<span>Нажмите на иконку закладки вверху Студии, чтобы сохранить текущий вид как свою тему и переключаться между любимыми образами в один клик.</span></div>`;
    return `<section class="s-group">
      <div class="s-subhead"><span class="s-subtitle">Готовые темы</span><span class="s-badge-count">${THEME_PRESETS.length}</span></div>
      <div class="preset-grid">${presets}</div>
      <div class="s-subhead spaced"><span class="s-subtitle">Мои темы</span><span class="s-badge-count">${state.customThemes.length}</span></div>
      ${mine}
    </section>`;
  }

  /* Автозапуск при входе в Windows и обновления «по воздуху». Состояние живёт
     в main-процессе, здесь — отрисовка, переключатели и прогресс загрузки. */

  function autostartKey(st) {
    if (!st) return 'checking';
    if (!st.supported) return 'unavailable';
    if (st.blocked) return 'blocked';
    return st.enabled ? 'on' : 'off';
  }

  function renderAutostartHtml() {
    return `<div class="power-box autostart-box" data-autostart-block data-autostart-state="checking">
      <div class="s-row">
        <div class="s-label-wrap">
          <div class="s-label">Автозапуск при входе в Windows</div>
          <div class="s-sublabel">Открывать Lume автоматически после входа в учётную запись</div>
        </div>
        <div class="s-control"><label class="s-switch">
          <input type="checkbox" data-control="autostart-toggle" aria-label="Автозапуск при входе в Windows" disabled>
          <span class="s-switch-track"></span>
        </label></div>
      </div>
      <div class="power-status" role="status" aria-live="polite">
        <span class="power-dot" aria-hidden="true"></span>
        <span class="power-message" data-autostart-message>Проверка состояния…</span>
      </div>
    </div>`;
  }

  function syncAutostartUI() {
    if (!studioBody) return;
    const block = $('[data-autostart-block]', studioBody);
    if (!block) return;
    const st = autostartState.status;
    const busy = !!autostartState.busy;
    block.dataset.autostartState = autostartKey(st);
    const toggle = $('input[data-control="autostart-toggle"]', block);
    if (toggle) {
      toggle.disabled = !st || !st.supported || busy;
      toggle.checked = !!(st && st.enabled);
      toggle.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    const messageEl = $('[data-autostart-message]', block);
    if (messageEl) {
      let next;
      if (!st) next = 'Проверка состояния…';
      else if (busy) next = st.enabled ? 'Включаем автозапуск…' : 'Выключаем автозапуск…';
      else next = st.message || (st.enabled ? 'Lume запускается при входе в Windows' : 'Автозапуск выключен');
      if (messageEl.textContent !== next) messageEl.textContent = next;
    }
  }

  async function refreshAutostart() {
    if (!api.autostart) {
      autostartState.status = { supported: false, enabled: false, message: 'Автозапуск недоступен в этой версии Lume' };
      syncAutostartUI();
      return;
    }
    try {
      const status = await api.autostart.status();
      if (status && typeof status === 'object' && !autostartState.busy) autostartState.status = status;
    } catch { /* оставляем прошлый статус */ }
    autostartState.loaded = true;
    syncAutostartUI();
  }

  function applyAutostartStatus(status) {
    if (!status || typeof status !== 'object') return;
    if (autostartState.busy) return;
    autostartState.status = status;
    autostartState.loaded = true;
    syncAutostartUI();
  }

  async function toggleAutostart(enabled) {
    if (!api.autostart || autostartState.busy) { syncAutostartUI(); return; }
    const current = autostartState.status;
    if (!current || !current.supported) { syncAutostartUI(); return; }
    const want = !!enabled;
    autostartState.busy = true;
    autostartState.status = { ...current, enabled: want, blocked: false };
    syncAutostartUI();
    let result;
    try {
      result = await api.autostart.setEnabled(want);
    } catch (error) {
      result = { ok: false, error: (error && error.message) || 'Не удалось изменить автозапуск', status: null };
    }
    autostartState.busy = false;
    if (result && result.status) {
      autostartState.status = result.status;
      autostartState.loaded = true;
      syncAutostartUI();
    } else {
      await refreshAutostart();
    }
    if (result && result.ok) {
      toast(want ? 'Lume будет запускаться при входе в Windows' : 'Автозапуск Lume выключен', want ? 'success' : 'info', want ? 'circle-check' : 'x');
    } else {
      toast((result && result.error) || 'Не удалось изменить автозапуск', 'error', 'alert');
    }
  }

  /* Браузер по умолчанию: регистрация Lume в Windows (HKCU) и переход в системные
     параметры, где пользователь выбирает Lume в списке браузеров. */

  function defaultBrowserKey(st) {
    if (!st) return 'checking';
    if (!st.supported || !st.packaged) return 'unavailable';
    return st.isDefault ? 'default' : 'notdefault';
  }

  function renderDefaultBrowserHtml() {
    return `<div class="power-box default-browser-box" data-default-browser-block data-default-browser-state="checking">
      <div class="s-row">
        <div class="s-label-wrap">
          <div class="s-label">Браузер по умолчанию</div>
          <div class="s-sublabel">Открывать ссылки из других приложений в Lume</div>
        </div>
        <div class="s-control"><button type="button" class="btn small primary" data-action="default-browser-set" data-default-browser-set>${icon('globe', 14)}<span data-default-browser-set-label>Сделать по умолчанию</span></button></div>
      </div>
      <div class="power-status" role="status" aria-live="polite">
        <span class="power-dot" aria-hidden="true"></span>
        <span class="power-message" data-default-browser-message>Проверка состояния…</span>
      </div>
    </div>`;
  }

  function syncDefaultBrowserUI() {
    if (!studioBody) return;
    const block = $('[data-default-browser-block]', studioBody);
    if (!block) return;
    const st = defaultBrowserState.status;
    const busy = !!defaultBrowserState.busy;
    const key = defaultBrowserKey(st);
    block.dataset.defaultBrowserState = key;
    const btn = $('[data-default-browser-set]', block);
    if (btn) {
      btn.hidden = key === 'default';
      btn.disabled = busy || !st || !st.supported || !st.packaged;
      btn.setAttribute('aria-busy', busy ? 'true' : 'false');
      const label = $('[data-default-browser-set-label]', btn);
      const text = busy ? 'Открываем параметры…' : 'Сделать по умолчанию';
      if (label && label.textContent !== text) label.textContent = text;
    }
    const messageEl = $('[data-default-browser-message]', block);
    if (messageEl) {
      let next;
      if (!st) next = 'Проверка состояния…';
      else if (busy) next = 'Регистрируем Lume в Windows и открываем параметры…';
      else next = st.message || (st.isDefault ? 'Lume — браузер по умолчанию в Windows' : 'Lume не выбран браузером по умолчанию');
      if (messageEl.textContent !== next) messageEl.textContent = next;
    }
  }

  async function refreshDefaultBrowser() {
    if (!api.defaultBrowser) {
      defaultBrowserState.status = { supported: false, packaged: false, isDefault: false, message: 'Настройка браузера по умолчанию недоступна в этой версии Lume' };
      syncDefaultBrowserUI();
      return;
    }
    try {
      const status = await api.defaultBrowser.status();
      if (status && typeof status === 'object' && !defaultBrowserState.busy) defaultBrowserState.status = status;
    } catch { /* оставляем прошлый статус */ }
    syncDefaultBrowserUI();
  }

  function applyDefaultBrowserStatus(status) {
    if (!status || typeof status !== 'object') return;
    if (defaultBrowserState.busy) return;
    defaultBrowserState.status = status;
    syncDefaultBrowserUI();
  }

  function stopDefaultBrowserPoll() {
    if (defaultBrowserState.timer) {
      clearInterval(defaultBrowserState.timer);
      defaultBrowserState.timer = null;
    }
    defaultBrowserState.ticks = 0;
  }

  // После перехода в параметры Windows пользователь выбирает Lume; опрашиваем статус,
  // чтобы интерфейс сам обновился, когда выбор сделан.
  function startDefaultBrowserPoll() {
    stopDefaultBrowserPoll();
    defaultBrowserState.timer = setInterval(async () => {
      defaultBrowserState.ticks += 1;
      if (!studioOpen || studioSection !== 'custom' || defaultBrowserState.ticks > 60) { stopDefaultBrowserPoll(); return; }
      await refreshDefaultBrowser();
      const st = defaultBrowserState.status;
      if (st && st.isDefault) {
        stopDefaultBrowserPoll();
        toast('Lume теперь браузер по умолчанию', 'success', 'circle-check');
      }
    }, 2000);
  }

  async function makeDefaultBrowser() {
    if (!api.defaultBrowser || defaultBrowserState.busy) return;
    if (IS_PRIVATE) { toast('Настройка браузера по умолчанию недоступна в приватном окне', 'info', 'lock'); return; }
    const current = defaultBrowserState.status;
    if (current && (!current.supported || !current.packaged)) { syncDefaultBrowserUI(); return; }
    defaultBrowserState.busy = true;
    syncDefaultBrowserUI();
    let result;
    try {
      result = await api.defaultBrowser.makeDefault();
    } catch (error) {
      result = { ok: false, error: (error && error.message) || 'Не удалось настроить браузер по умолчанию', status: null };
    }
    defaultBrowserState.busy = false;
    if (result && result.status) defaultBrowserState.status = result.status;
    else await refreshDefaultBrowser();
    syncDefaultBrowserUI();
    if (result && result.ok) {
      const message = result.already
        ? 'Lume уже браузер по умолчанию'
        : result.opened
          ? 'Открыты параметры Windows — выберите Lume в списке браузеров'
          : (result.warning || 'Lume зарегистрирован — выберите его в параметрах Windows');
      toast(message, result.already ? 'info' : 'success', 'globe');
      if (!result.already) startDefaultBrowserPoll();
    } else {
      toast((result && result.error) || 'Не удалось настроить браузер по умолчанию', 'error', 'alert');
    }
  }

  /* Обход блокировок только для Lume: локальный SOCKS5-прокси ByeDPI (ciadpi),
     без прав администратора — в прокси идёт только трафик Lume. */

  function byedpiKey(st) {
    if (!st) return 'checking';
    if (!st.supported || !st.available) return 'unavailable';
    return st.state || 'off';
  }

  function renderByedpiHtml() {
    return `<div class="byedpi-box" data-byedpi-block data-byedpi-state="checking">
      <div class="s-row">
        <div class="s-label-wrap">
          <div class="s-label">Обход только для Lume (ByeDPI)</div>
          <div class="s-sublabel">Только YouTube и Google Video, остальное — напрямую</div>
        </div>
        <div class="s-control"><label class="s-switch">
          <input type="checkbox" data-control="byedpi-toggle" aria-label="Обход блокировок только для Lume (ByeDPI)" disabled>
          <span class="s-switch-track"></span>
        </label></div>
      </div>
      <div class="byedpi-status" role="status" aria-live="polite">
        <span class="byedpi-dot" aria-hidden="true"></span>
        <span class="byedpi-message" data-byedpi-message>Проверка состояния…</span>
      </div>
    </div>`;
  }

  function syncByedpiUI() {
    if (!studioBody) return;
    const block = $('[data-byedpi-block]', studioBody);
    if (!block) return;
    const st = byedpiState.status;
    const busy = !!byedpiState.busy || !!(st && st.busy);
    const key = byedpiKey(st);
    block.dataset.byedpiState = key;
    block.dataset.bypassState = key;
    const toggle = $('input[data-control="byedpi-toggle"]', block);
    const usable = !!(st && st.supported && st.available);
    if (toggle) {
      toggle.disabled = !usable || busy;
      toggle.checked = !!(st && st.enabled);
      toggle.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    const messageEl = $('[data-byedpi-message]', block);
    if (messageEl) {
      let next;
      if (!st) next = 'Проверка состояния…';
      else if (busy && st.state === 'starting') next = 'Запуск локального прокси…';
      else if (busy && st.state === 'stopping') next = 'Остановка…';
      else next = st.message || (st.enabled ? 'Включён' : 'Выключен');
      if (messageEl.textContent !== next) messageEl.textContent = next;
    }
  }

  async function refreshByedpi() {
    if (!api.byedpi) {
      byedpiState.status = { supported: false, available: false, state: 'unavailable', enabled: false, busy: false, message: 'Локальный обход недоступен в этой версии Lume' };
      syncByedpiUI();
      return;
    }
    try {
      const status = await api.byedpi.status();
      if (status && typeof status === 'object' && !byedpiState.busy) byedpiState.status = status;
    } catch { /* оставляем прошлый статус */ }
    byedpiState.loaded = true;
    syncByedpiUI();
  }

  function applyByedpiStatus(status) {
    if (!status || typeof status !== 'object') return;
    byedpiState.status = status;
    byedpiState.loaded = true;
    syncByedpiUI();
  }

  function startByedpiWatch() {
    if (!api.byedpi || byedpiState.timer) return;
    byedpiState.timer = setInterval(() => {
      if (studioOpen && studioSection === 'custom') refreshByedpi();
      else stopByedpiWatch();
    }, 3000);
  }

  function stopByedpiWatch() {
    if (byedpiState.timer) {
      clearInterval(byedpiState.timer);
      byedpiState.timer = null;
    }
  }

  async function toggleByedpi(enabled) {
    if (!api.byedpi || byedpiState.busy) { syncByedpiUI(); return; }
    const current = byedpiState.status;
    if (!current || !current.supported || !current.available) { syncByedpiUI(); return; }
    byedpiState.busy = true;
    byedpiState.status = enabled
      ? { ...current, state: 'starting', busy: true, enabled: true, message: 'Запуск локального прокси…' }
      : { ...current, state: 'stopping', busy: true, enabled: false, message: 'Остановка…' };
    syncByedpiUI();
    let result;
    try {
      result = enabled ? await api.byedpi.start() : await api.byedpi.stop();
    } catch (error) {
      result = { ok: false, error: (error && error.message) || 'Не удалось изменить локальный обход', status: null };
    }
    byedpiState.busy = false;
    if (result && result.status) {
      byedpiState.status = result.status;
      byedpiState.loaded = true;
      syncByedpiUI();
    } else {
      await refreshByedpi();
    }
    if (result && result.ok) {
      if (state.settings.bypass) { state.settings.bypass.byedpi = enabled; scheduleSave(); }
      toast(enabled ? 'Обход YouTube (ByeDPI) включён' : 'Обход YouTube (ByeDPI) выключен', enabled ? 'success' : 'info', 'zap');
    } else {
      toast((result && result.error) || 'Не удалось изменить локальный обход', 'error', 'alert');
    }
  }

  /* Tor с мостами Snowflake — второй способ обхода, только для сессий Lume.
     Используется для сайтов, заблокированных по IP (например, Telegram).
     Работает независимо от ByeDPI: Telegram идёт через Tor, YouTube — через
     ByeDPI, остальные сайты — напрямую. */

  function torKey(st) {
    if (!st) return 'checking';
    if (!st.supported || !st.available) return 'unavailable';
    return st.state || 'off';
  }

  function renderTorHtml() {
    return `<div class="byedpi-box" data-tor-block data-tor-state="checking">
      <div class="s-row">
        <div class="s-label-wrap">
          <div class="s-label">Tor с мостами (Snowflake)</div>
          <div class="s-sublabel">Только Telegram и связанные домены · не VPN</div>
        </div>
        <div class="s-control"><label class="s-switch">
          <input type="checkbox" data-control="tor-toggle" aria-label="Tor с мостами Snowflake для доступа к Telegram" disabled>
          <span class="s-switch-track"></span>
        </label></div>
      </div>
      <div class="byedpi-status" role="status" aria-live="polite">
        <span class="byedpi-dot" aria-hidden="true"></span>
        <span class="byedpi-message" data-tor-message>Проверка состояния…</span>
      </div>
    </div>`;
  }

  function syncTorUI() {
    if (!studioBody) return;
    const block = $('[data-tor-block]', studioBody);
    if (!block) return;
    const st = torState.status;
    const busy = !!torState.busy || !!(st && st.busy && (st.state === 'starting' || st.state === 'stopping'));
    const key = torKey(st);
    block.dataset.torState = key;
    block.dataset.bypassState = key;
    const toggle = $('input[data-control="tor-toggle"]', block);
    const usable = !!(st && st.supported && st.available);
    // Пока идёт подключение (starting), тумблер остаётся активным: снятие отменяет подключение.
    const stopping = !!(st && st.state === 'stopping') || !!torState.cancelling;
    if (toggle) {
      toggle.disabled = !usable || stopping;
      toggle.checked = !!(st && st.enabled);
      toggle.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    const messageEl = $('[data-tor-message]', block);
    if (messageEl) {
      let next;
      if (!st) next = 'Проверка состояния…';
      else if (torState.cancelling) next = 'Отмена подключения…';
      else next = st.message || (st.enabled ? 'Включён' : 'Выключен');
      if (messageEl.textContent !== next) messageEl.textContent = next;
    }
  }

  async function refreshTor() {
    if (!api.tor) {
      torState.status = { supported: false, available: false, state: 'unavailable', enabled: false, busy: false, message: 'Tor недоступен в этой версии Lume' };
      syncTorUI();
      return;
    }
    try {
      const status = await api.tor.status();
      if (status && typeof status === 'object' && !torState.busy) torState.status = status;
    } catch { /* оставляем прошлый статус */ }
    torState.loaded = true;
    syncTorUI();
  }

  function applyTorStatus(status) {
    if (!status || typeof status !== 'object') return;
    if (status.state === 'starting') torState.cancelling = false;
    torState.status = status;
    torState.loaded = true;
    syncTorUI();
  }

  function startTorWatch() {
    if (!api.tor || torState.timer) return;
    torState.timer = setInterval(() => {
      if (studioOpen && studioSection === 'custom') refreshTor();
      else stopTorWatch();
    }, 1000);
  }

  function stopTorWatch() {
    if (torState.timer) {
      clearInterval(torState.timer);
      torState.timer = null;
    }
  }

  async function toggleTor(enabled) {
    if (!api.tor) { syncTorUI(); return; }
    const current = torState.status;
    // Снятие тумблера во время подключения — отмена: main погасит tor.exe, а ожидающий start() вернёт cancelled.
    if (!enabled && current && current.state === 'starting') {
      if (torState.cancelling) return;
      torState.cancelling = true;
      syncTorUI();
      try { await api.tor.stop(); } catch { /* статус придёт через tor:changed */ }
      if (state.settings.bypass) { state.settings.bypass.tor = false; scheduleSave(); }
      return;
    }
    if (torState.busy || torState.cancelling) { syncTorUI(); return; }
    if (!current || !current.supported || !current.available) { syncTorUI(); return; }
    torState.busy = true;
    torState.status = enabled
      ? { ...current, state: 'starting', busy: true, enabled: true, message: 'Подключение к сети Tor… (мосты Snowflake)' }
      : { ...current, state: 'stopping', busy: true, enabled: false, message: 'Отключение Tor…' };
    syncTorUI();
    let result;
    try {
      result = enabled ? await api.tor.start() : await api.tor.stop();
    } catch (error) {
      result = { ok: false, error: (error && error.message) || 'Не удалось изменить Tor', status: null };
    }
    torState.busy = false;
    torState.cancelling = false;
    if (result && result.status) {
      torState.status = result.status;
      torState.loaded = true;
      syncTorUI();
    } else {
      await refreshTor();
    }
    if (result && result.ok) {
      if (state.settings.bypass) { state.settings.bypass.tor = enabled; scheduleSave(); }
      toast(enabled ? 'Tor включён (только Lume)' : 'Tor выключен', enabled ? 'success' : 'info', 'zap');
    } else if (result && result.cancelled) {
      if (state.settings.bypass) { state.settings.bypass.tor = false; scheduleSave(); }
      toast('Подключение к сети Tor отменено', 'info', 'zap');
    } else {
      toast((result && result.error) || 'Не удалось изменить Tor', 'error', 'alert');
    }
  }

  /* VPN-профили (VLESS/VMess/Trojan/Shadowsocks) через sing-box — только для
     сессий Lume. В отличие от ByeDPI/Tor (точечный обход по списку доменов),
     включённый VPN-профиль — это полный туннель: весь трафик Lume идёт через
     выбранный сервер. Профили хранятся в state.settings.vpn.profiles и
     добавляются по одиночной ссылке (vless://, vmess://, trojan://, ss://)
     или по подписке (URL со списком ссылок). */

  function vpnProfiles() {
    return (state.settings.vpn && Array.isArray(state.settings.vpn.profiles)) ? state.settings.vpn.profiles : [];
  }

  function vpnSubscriptions() {
    return (state.settings.vpn && Array.isArray(state.settings.vpn.subscriptions)) ? state.settings.vpn.subscriptions : [];
  }

  function vpnSubscriptionLabel(url) {
    try { return new URL(url).hostname; } catch { return url; }
  }

  function vpnActiveProfile() {
    const id = state.settings.vpn && state.settings.vpn.activeProfileId;
    if (!id) return null;
    return vpnProfiles().find((p) => p && p.id === id) || null;
  }

  function vpnKey(st) {
    if (!st) return 'checking';
    if (!st.supported || !st.available) return 'unavailable';
    return st.state || 'off';
  }

  function vpnProfileLabel(p) {
    if (!p) return '';
    const kind = { vless: 'VLESS', vmess: 'VMess', trojan: 'Trojan', shadowsocks: 'SS', hysteria2: 'Hysteria2' }[p.type] || String(p.type || '').toUpperCase();
    return `${esc(p.name || p.server)} · ${kind}`;
  }

  function renderVpnProfileRows() {
    const profiles = vpnProfiles();
    const activeId = state.settings.vpn && state.settings.vpn.activeProfileId;
    if (!profiles.length) return '<div class="s-custom-empty">Серверов пока нет — добавьте по ссылке или подписке.</div>';
    return `<div class="vpn-profile-list">${profiles.map((p) => `
      <label class="vpn-profile-row${p.id === activeId ? ' active' : ''}" data-vpn-profile-id="${esc(p.id)}">
        <input type="radio" name="vpn-active-profile" value="${esc(p.id)}" data-control="vpn-select" ${p.id === activeId ? 'checked' : ''}>
        <span class="vpn-profile-main">
          <span class="vpn-profile-name">${vpnProfileLabel(p)}</span>
          <span class="vpn-profile-server">${esc(p.server)}:${esc(p.server_port)}</span>
        </span>
        <button type="button" class="s-mini-btn danger" data-action="vpn-delete" data-id="${esc(p.id)}" title="Удалить сервер" aria-label="Удалить сервер">${icon('trash', 14)}</button>
      </label>`).join('')}</div>`;
  }

  function renderVpnSubsHtml() {
    const subs = vpnSubscriptions();
    if (!subs.length) return '';
    const profiles = vpnProfiles();
    return `<div class="vpn-sub-list">${subs.map((s) => {
      const count = profiles.filter((p) => p && p.subscriptionId === s.id).length;
      return `
      <div class="vpn-sub-row">
        <span class="vpn-sub-main">
          <span class="vpn-sub-name">${esc(s.name || vpnSubscriptionLabel(s.url))}</span>
          <span class="vpn-sub-meta">Подписка · серверов: ${count}</span>
        </span>
        <button type="button" class="s-mini-btn danger" data-action="vpn-delete-subscription" data-id="${esc(s.id)}" title="Удалить подписку и все её серверы" aria-label="Удалить подписку">${icon('trash', 14)}</button>
      </div>`;
    }).join('')}</div>`;
  }

  function renderVpnHtml() {
    return `<div class="byedpi-box vpn-box" data-vpn-block data-vpn-state="checking">
      <div class="s-row">
        <div class="s-label-wrap">
          <div class="s-label">VPN (sing-box / Xray)</div>
          <div class="s-sublabel">Весь трафик Lume через выбранный сервер; другие программы не затрагиваются</div>
        </div>
        <div class="s-control"><label class="s-switch">
          <input type="checkbox" data-control="vpn-toggle" aria-label="VPN для Lume" disabled>
          <span class="s-switch-track"></span>
        </label></div>
      </div>
      <div class="byedpi-status" role="status" aria-live="polite">
        <span class="byedpi-dot" aria-hidden="true"></span>
        <span class="byedpi-message" data-vpn-message>Проверка состояния…</span>
      </div>
      <div class="vpn-subs" data-vpn-subs>${renderVpnSubsHtml()}</div>
      <div class="vpn-profiles" data-vpn-profiles>${renderVpnProfileRows()}</div>
      <div class="vpn-add">
        <input class="field-input" type="text" data-vpn-add-input placeholder="Ссылка vless://, vmess://, trojan://, ss://, hy2:// или URL подписки" autocomplete="off" spellcheck="false">
        <button type="button" class="btn" data-action="vpn-add">${icon('plus', 14)}<span>Добавить</span></button>
      </div>
      ${vpnState.addError ? `<div class="vpn-add-error">${esc(vpnState.addError)}</div>` : ''}
    </div>`;
  }

  function syncVpnUI() {
    updateVpnButton();
    if (!studioBody) return;
    const block = $('[data-vpn-block]', studioBody);
    if (!block) return;
    const st = vpnState.status;
    const busy = !!vpnState.busy || !!(st && st.busy);
    const key = vpnKey(st);
    block.dataset.vpnState = key;
    block.dataset.bypassState = key;
    const toggle = $('input[data-control="vpn-toggle"]', block);
    const usable = !!(st && st.supported && st.available) && !!vpnActiveProfile();
    if (toggle) {
      toggle.disabled = !usable || busy;
      toggle.checked = !!(st && st.enabled);
      toggle.setAttribute('aria-busy', busy ? 'true' : 'false');
    }
    const messageEl = $('[data-vpn-message]', block);
    if (messageEl) {
      let next;
      if (!st) next = 'Проверка состояния…';
      else if (busy && st.state === 'starting') next = 'Подключение…';
      else if (busy && st.state === 'stopping') next = 'Отключение…';
      else if (!vpnActiveProfile() && (!st || st.state === 'off')) next = 'Выберите сервер ниже';
      else next = st.message || (st.enabled ? 'Включён' : 'Выключен');
      if (messageEl.textContent !== next) messageEl.textContent = next;
    }
    const subsEl = $('[data-vpn-subs]', block);
    if (subsEl) {
      const subsHtml = renderVpnSubsHtml();
      if (subsEl.dataset.vpnSig !== subsHtml) {
        subsEl.dataset.vpnSig = subsHtml;
        subsEl.innerHTML = subsHtml;
      }
    }
    const profilesEl = $('[data-vpn-profiles]', block);
    if (profilesEl) {
      const html = renderVpnProfileRows();
      // Перерисовываем список только когда он реально изменился (иначе таймер
      // обновления статуса каждые 2 с сбрасывал бы прокрутку к началу).
      if (profilesEl.dataset.vpnSig !== html) {
        const oldList = $('.vpn-profile-list', profilesEl);
        const prevScroll = oldList ? oldList.scrollTop : 0;
        profilesEl.dataset.vpnSig = html;
        profilesEl.innerHTML = html;
        const newList = $('.vpn-profile-list', profilesEl);
        if (newList && prevScroll) newList.scrollTop = prevScroll;
      }
    }
  }

  async function refreshVpn() {
    if (!api.vpn) {
      vpnState.status = { supported: false, available: false, state: 'unavailable', enabled: false, busy: false, message: 'VPN недоступен в этой версии Lume' };
      syncVpnUI();
      return;
    }
    try {
      const status = await api.vpn.status();
      if (status && typeof status === 'object' && !vpnState.busy) vpnState.status = status;
    } catch { /* оставляем прошлый статус */ }
    vpnState.loaded = true;
    syncVpnUI();
  }

  function applyVpnStatus(status) {
    if (!status || typeof status !== 'object') return;
    vpnState.status = status;
    vpnState.loaded = true;
    syncVpnUI();
  }

  function startVpnWatch() {
    if (!api.vpn || vpnState.timer) return;
    vpnState.timer = setInterval(() => {
      if (studioOpen && studioSection === 'custom') refreshVpn();
      else stopVpnWatch();
    }, 2000);
  }

  function stopVpnWatch() {
    if (vpnState.timer) {
      clearInterval(vpnState.timer);
      vpnState.timer = null;
    }
  }

  async function toggleVpn(enabled) {
    if (!api.vpn || vpnState.busy) { syncVpnUI(); return; }
    const current = vpnState.status;
    if (!current || !current.supported || !current.available) { syncVpnUI(); return; }
    const profile = vpnActiveProfile();
    if (enabled && !profile) { toast('Сначала выберите сервер', 'info', 'shield'); syncVpnUI(); return; }
    vpnState.busy = true;
    vpnState.status = enabled
      ? { ...current, state: 'starting', busy: true, enabled: true, message: 'Подключение…' }
      : { ...current, state: 'stopping', busy: true, enabled: false, message: 'Отключение…' };
    syncVpnUI();
    let result;
    try {
      result = enabled ? await api.vpn.start(profile) : await api.vpn.stop();
    } catch (error) {
      result = { ok: false, error: (error && error.message) || 'Не удалось изменить VPN', status: null };
    }
    vpnState.busy = false;
    if (result && result.status) {
      vpnState.status = result.status;
      vpnState.loaded = true;
      syncVpnUI();
    } else {
      await refreshVpn();
    }
    if (result && result.ok) {
      if (state.settings.bypass) { state.settings.bypass.vpn = enabled; scheduleSave(); }
      toast(enabled ? `VPN включён: ${vpnProfileLabel(profile)}` : 'VPN выключен', enabled ? 'success' : 'info', 'shield');
    } else {
      toast((result && result.error) || 'Не удалось изменить VPN', 'error', 'alert');
    }
  }

  async function selectVpnProfile(id) {
    if (!state.settings.vpn) state.settings.vpn = { profiles: [], activeProfileId: '' };
    if (state.settings.vpn.activeProfileId === id) return;
    const wasOn = !!(vpnState.status && vpnState.status.enabled);
    state.settings.vpn.activeProfileId = id;
    scheduleSave();
    syncVpnUI();
    // Переключение сервера на лету, если VPN уже был включён.
    if (wasOn) await toggleVpn(true);
  }

  function vpnProfileKey(p) {
    if (!p) return '';
    const t = p.transport || {};
    const r = (p.tls && p.tls.reality) || {};
    return [p.type, p.server, p.server_port, p.uuid || p.password || '', t.type || '', t.path || '', r.short_id || '', t.host || ''].join('|');
  }

  function addVpnProfiles(profiles, subscriptionId = '') {
    if (!profiles || !profiles.length) return 0;
    if (!state.settings.vpn) state.settings.vpn = { profiles: [], activeProfileId: '', subscriptions: [] };
    if (!Array.isArray(state.settings.vpn.profiles)) state.settings.vpn.profiles = [];
    let added = 0;
    for (const profile of profiles) {
      if (!profile || !profile.server || !profile.server_port) continue;
      const key = vpnProfileKey(profile);
      const same = state.settings.vpn.profiles.find((p) => p && vpnProfileKey(p) === key);
      if (same) {
        // Уже есть такой сервер: если он «бесхозный» (добавлен до подписок) —
        // привязываем к этой подписке, чтобы её можно было удалить целиком.
        if (subscriptionId && !same.subscriptionId) { same.subscriptionId = subscriptionId; added += 1; scheduleSave(); }
        continue;
      }
      const id = uid('vpn');
      const entry = { ...profile, id };
      if (subscriptionId) entry.subscriptionId = subscriptionId;
      state.settings.vpn.profiles.push(entry);
      if (!state.settings.vpn.activeProfileId) state.settings.vpn.activeProfileId = id;
      added += 1;
      scheduleSave();
    }
    return added;
  }

  function deleteVpnSubscription(id) {
    const sub = vpnSubscriptions().find((s) => s && s.id === id);
    if (!sub) return;
    if (!state.settings.vpn) return;
    const removed = vpnProfiles().filter((p) => p && p.subscriptionId === id);
    state.settings.vpn.subscriptions = vpnSubscriptions().filter((s) => s.id !== id);
    state.settings.vpn.profiles = vpnProfiles().filter((p) => p.subscriptionId !== id);
    const activeRemoved = removed.some((p) => p.id === state.settings.vpn.activeProfileId);
    if (activeRemoved) {
      state.settings.vpn.activeProfileId = state.settings.vpn.profiles[0] ? state.settings.vpn.profiles[0].id : '';
      if (vpnState.status && vpnState.status.enabled) toggleVpn(false);
    }
    scheduleSave();
    syncVpnUI();
    toast(`Подписка удалена (серверов: ${removed.length})`, 'info', 'x');
  }

  async function addVpnFromInput() {
    if (!studioBody || vpnState.addBusy) return;
    const input = $('[data-vpn-add-input]', studioBody);
    if (!input) return;
    const raw = input.value.trim();
    if (!raw) return;
    if (!api.vpn) { toast('VPN недоступен в этой версии Lume', 'error', 'alert'); return; }
    vpnState.addBusy = true;
    vpnState.addError = '';
    syncVpnUI();
    try {
      const isLink = /^(vless|vmess|trojan|ss|hy2|hysteria2):\/\//i.test(raw);
      if (isLink) {
        const result = await api.vpn.parseLink(raw);
        if (result && result.ok && result.profile) {
          addVpnProfiles([result.profile]);
          input.value = '';
          toast(`Сервер добавлен: ${vpnProfileLabel(result.profile)}`, 'success', 'shield');
        } else {
          vpnState.addError = (result && result.error) || 'Не удалось разобрать ссылку';
        }
      } else {
        // URL подписки: main скачивает и разбирает список ссылок. Без собственного
        // сетевого запроса из renderer — main уже умеет net.fetch для подсказок/обновлений,
        // здесь переиспользуем тот же путь через основной процесс.
        const text = await fetchSubscriptionText(raw);
        const result = await api.vpn.parseSubscription(text);
        if (result && result.ok && result.profiles && result.profiles.length) {
          if (!state.settings.vpn) state.settings.vpn = { profiles: [], activeProfileId: '', subscriptions: [] };
          if (!Array.isArray(state.settings.vpn.subscriptions)) state.settings.vpn.subscriptions = [];
          // Повторное добавление того же URL — это обновление подписки: старые
          // серверы этой подписки заменяются свежими, без дублей.
          let sub = state.settings.vpn.subscriptions.find((s) => s && s.url === raw);
          if (sub) {
            const prevActive = state.settings.vpn.activeProfileId;
            const removed = vpnProfiles().filter((p) => p && p.subscriptionId === sub.id);
            state.settings.vpn.profiles = vpnProfiles().filter((p) => p.subscriptionId !== sub.id);
            const activeRemoved = removed.some((p) => p.id === prevActive);
            if (activeRemoved) {
              state.settings.vpn.activeProfileId = state.settings.vpn.profiles[0] ? state.settings.vpn.profiles[0].id : '';
              if (vpnState.status && vpnState.status.enabled) toggleVpn(false);
            }
          } else {
            sub = { id: uid('sub'), url: raw, name: vpnSubscriptionLabel(raw), addedAt: Date.now() };
            state.settings.vpn.subscriptions.push(sub);
          }
          const added = addVpnProfiles(result.profiles, sub.id);
          input.value = '';
          const problemCount = (result.errors ? result.errors.length : 0) + (result.skipped || 0);
          const skippedNote = problemCount ? `, ${problemCount} пропущено (неподдерживаемые транспорт/протокол)` : '';
          toast(`Добавлено серверов: ${added}${skippedNote}`, 'success', 'shield');
        } else {
          vpnState.addError = (result && (result.error || (result.errors && result.errors[0]))) || 'В подписке не нашлось серверов';
        }
      }
    } catch (error) {
      vpnState.addError = (error && error.message) || 'Не удалось добавить сервер';
    }
    vpnState.addBusy = false;
    syncVpnUI();
  }

  // Подписка — обычный текстовый файл (часто base64) по URL; скачиваем через
  // главный процесс (net.fetch), а не window.fetch — у окна Lume строгий CSP
  // (connect-src 'self'), который иначе тихо блокирует запрос на внешний домен.
  async function fetchSubscriptionText(url) {
    if (!/^https?:\/\//i.test(url)) throw new Error('Ожидалась ссылка подписки (http/https) или профиля (vless/vmess/trojan/ss/hy2)');
    if (!api.vpn || !api.vpn.fetchSubscription) throw new Error('VPN недоступен в этой версии Lume');
    const result = await api.vpn.fetchSubscription(url);
    if (!result || !result.ok) throw new Error((result && result.error) || 'Не удалось загрузить подписку');
    return result.text || '';
  }

  function confirmDeleteVpnProfile(id) {
    const profiles = vpnProfiles();
    const profile = profiles.find((p) => p && p.id === id);
    if (!profile) return;
    state.settings.vpn.profiles = profiles.filter((p) => p.id !== id);
    if (state.settings.vpn.activeProfileId === id) {
      state.settings.vpn.activeProfileId = state.settings.vpn.profiles[0] ? state.settings.vpn.profiles[0].id : '';
      if (vpnState.status && vpnState.status.enabled) toggleVpn(false);
    }
    scheduleSave();
    syncVpnUI();
    toast(`Сервер «${vpnProfileLabel(profile)}» удалён`, 'info', 'x');
  }

  function updaterKey(st) {
    if (!st) return 'checking';
    return st.state || 'idle';
  }

  function renderUpdatesHtml() {
    return `<div class="power-box updater-box" data-updates-block data-updater-state="idle">
      <div class="s-row">
        <div class="s-label-wrap">
          <div class="s-label">Обновления Lume</div>
          <div class="s-sublabel" data-updater-version>Версия…</div>
        </div>
        <div class="s-control"><button type="button" class="btn small" data-action="updater-check" data-updater-check>${icon('refresh', 14)}<span>Проверить</span></button></div>
      </div>
      <div class="power-status" role="status" aria-live="polite">
        <span class="power-dot" aria-hidden="true"></span>
        <span class="power-message" data-updater-message>Проверка состояния…</span>
      </div>
      <div class="updater-progress" data-updater-progress role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden><span class="updater-progress-fill" data-updater-bar></span></div>
      <div class="updater-notes" data-updater-notes hidden></div>
      <div class="s-btn-row updater-actions" data-updater-actions hidden>
        <button type="button" class="btn small primary" data-action="updater-download" data-updater-download hidden>${icon('download', 14)}<span data-updater-download-label>Скачать обновление</span></button>
        <button type="button" class="btn small" data-action="updater-cancel" data-updater-cancel hidden>${icon('x', 14)}<span>Отменить загрузку</span></button>
        <button type="button" class="btn small primary" data-action="updater-install" data-updater-install hidden>${icon('sparkles', 14)}<span>Установить и перезапустить</span></button>
      </div>
    </div>`;
  }

  function syncUpdatesUI() {
    if (!studioBody) return;
    const block = $('[data-updates-block]', studioBody);
    if (!block) return;
    const st = updaterState.status;
    const state = st && st.state ? st.state : 'checking';
    const release = st && st.release ? st.release : null;
    const busy = !!updaterState.busy || ['checking', 'downloading', 'installing'].includes(state);
    block.dataset.updaterState = updaterKey(st);

    const versionEl = $('[data-updater-version]', block);
    if (versionEl) {
      const version = (st && st.currentVersion) || (appInfo && appInfo.version) || '—';
      const host = st && st.feedHost ? ` · канал ${st.feedHost}` : '';
      const next = `Установлена версия ${version}${host}`;
      if (versionEl.textContent !== next) versionEl.textContent = next;
    }

    const checkBtn = $('[data-updater-check]', block);
    if (checkBtn) {
      checkBtn.disabled = busy;
      checkBtn.setAttribute('aria-busy', state === 'checking' ? 'true' : 'false');
      const label = $('span', checkBtn);
      const text = state === 'checking' ? 'Проверка…' : 'Проверить';
      if (label && label.textContent !== text) label.textContent = text;
    }

    const messageEl = $('[data-updater-message]', block);
    if (messageEl) {
      let next = updaterState.notice || (st && st.message) || 'Проверка состояния…';
      if (!updaterState.notice && state === 'downloaded' && st && st.canInstall === false) {
        next = 'Обновление загружено, но установка доступна только в собранной версии Lume для Windows';
      }
      if (messageEl.textContent !== next) messageEl.textContent = next;
    }

    const progressWrap = $('[data-updater-progress]', block);
    const progressBar = $('[data-updater-bar]', block);
    const showProgress = state === 'downloading' || state === 'installing';
    if (progressWrap) {
      progressWrap.hidden = !showProgress;
      const percent = Math.max(0, Math.min(100, Math.round(Number(st && st.progress) || 0)));
      progressWrap.setAttribute('aria-valuenow', String(percent));
      if (progressBar) progressBar.style.width = `${percent}%`;
    }

    const notesEl = $('[data-updater-notes]', block);
    if (notesEl) {
      const showNotes = !!release && !!release.notes && ['available', 'downloading', 'downloaded', 'error'].includes(state);
      notesEl.hidden = !showNotes;
      if (showNotes) {
        const key = `${release.version}|${release.notes}`;
        if (notesEl.dataset.notesKey !== key) {
          notesEl.dataset.notesKey = key;
          notesEl.innerHTML = `<div class="updater-notes-title">Что нового в Lume ${esc(release.version)}</div><div class="updater-notes-text">${esc(release.notes)}</div>`;
        }
      }
    }

    const actionRow = $('[data-updater-actions]', block);
    const downloadBtn = $('[data-updater-download]', block);
    const cancelBtn = $('[data-updater-cancel]', block);
    const installBtn = $('[data-updater-install]', block);
    const showCancel = state === 'downloading';
    const showDownload = !busy && !!release && (state === 'available' || state === 'error');
    const canInstall = !!(st && st.canInstall);
    const showInstall = !busy && state === 'downloaded' && canInstall;
    if (downloadBtn) {
      downloadBtn.hidden = !showDownload;
      downloadBtn.disabled = !showDownload;
      const label = $('[data-updater-download-label]', downloadBtn);
      const text = state === 'error' ? 'Повторить загрузку' : 'Скачать обновление';
      if (label && label.textContent !== text) label.textContent = text;
    }
    if (cancelBtn) {
      cancelBtn.hidden = !showCancel;
      cancelBtn.disabled = !showCancel;
    }
    if (installBtn) {
      installBtn.hidden = !showInstall;
      installBtn.disabled = !showInstall;
    }
    if (actionRow) actionRow.hidden = !(showDownload || showCancel || showInstall);
  }

  async function refreshUpdater() {
    if (!api.updater) {
      updaterState.status = null;
      syncUpdatesUI();
      return;
    }
    try {
      const status = await api.updater.status();
      if (status && typeof status === 'object' && status.state && !updaterState.busy) updaterState.status = status;
    } catch { /* оставляем прошлый статус */ }
    syncUpdatesUI();
  }

  function applyUpdaterStatus(status) {
    if (!status || typeof status !== 'object' || !status.state) return;
    if (updaterState.busy && ['checking', 'downloading', 'installing'].includes(status.state)) {
      // Промежуточные состояния от main во время нашего запроса — показываем прогресс.
      updaterState.status = status;
      syncUpdatesUI();
      return;
    }
    updaterState.status = status;
    if ((!studioOpen || studioSection !== 'updates') && status.state === 'available' && status.release) {
      if (updaterState.notifiedVersion !== status.release.version) {
        updaterState.notifiedVersion = status.release.version;
        toast(`Доступно обновление Lume ${status.release.version} — Студия → Обновления`, 'info', 'download');
      }
    }
    syncUpdatesUI();
  }

  async function checkUpdates() {
    if (!api.updater || updaterState.busy) return;
    if (IS_PRIVATE) { toast('Обновления недоступны в приватном окне', 'info', 'lock'); return; }
    updaterState.busy = true;
    updaterState.notice = '';
    updaterState.status = { ...(updaterState.status || {}), state: 'checking', message: 'Проверяем обновления…', release: null };
    syncUpdatesUI();
    let result;
    try { result = await api.updater.check(); } catch (error) { result = { ok: false, error: (error && error.message) || 'Не удалось проверить обновления', status: null }; }
    updaterState.busy = false;
    if (result && result.status) {
      updaterState.status = result.status;
      syncUpdatesUI();
    } else {
      await refreshUpdater();
    }
    if (result && result.ok) {
      if (result.updateAvailable && result.status && result.status.release) {
        toast(`Доступно обновление Lume ${result.status.release.version}`, 'info', 'download');
      } else {
        toast('Установлена последняя версия Lume', 'success', 'circle-check');
      }
    } else {
      toast((result && result.error) || 'Не удалось проверить обновления', 'error', 'alert');
    }
  }

  async function downloadUpdate() {
    if (!api.updater || updaterState.busy) return;
    if (IS_PRIVATE) { toast('Обновления недоступны в приватном окне', 'info', 'lock'); return; }
    updaterState.busy = true;
    updaterState.notice = '';
    syncUpdatesUI();
    let result;
    try { result = await api.updater.download(); } catch (error) { result = { ok: false, error: (error && error.message) || 'Не удалось загрузить обновление', status: null }; }
    updaterState.busy = false;
    if (result && result.status) {
      updaterState.status = result.status;
      syncUpdatesUI();
    } else {
      await refreshUpdater();
    }
    if (result && result.ok) {
      toast('Обновление загружено и проверено — можно устанавливать', 'success', 'download');
    } else if (result && result.canceled) {
      toast('Загрузка обновления отменена', 'info', 'x');
    } else {
      toast((result && result.error) || 'Не удалось загрузить обновление', 'error', 'alert');
    }
  }

  async function cancelUpdateDownload() {
    if (!api.updater) return;
    try { await api.updater.cancel(); } catch { /* состояние придёт после отмены загрузки */ }
  }

  async function installUpdate() {
    if (!api.updater || updaterState.busy) return;
    if (IS_PRIVATE) { toast('Обновления недоступны в приватном окне', 'info', 'lock'); return; }
    const st = updaterState.status;
    if (!st || st.state !== 'downloaded' || !st.canInstall) return;
    updaterState.busy = true;
    updaterState.notice = 'Запускаем установщик…';
    syncUpdatesUI();
    let result;
    try { result = await api.updater.install(); } catch (error) { result = { ok: false, error: (error && error.message) || 'Не удалось запустить установщик', status: null }; }
    updaterState.busy = false;
    updaterState.notice = '';
    if (result && result.status) {
      updaterState.status = result.status;
      syncUpdatesUI();
    } else {
      await refreshUpdater();
    }
    if (result && result.ok) {
      toast('Установка обновления… Lume сейчас перезапустится', 'success', 'sparkles');
    } else {
      toast((result && result.error) || 'Не удалось установить обновление', 'error', 'alert');
    }
  }

  function labelHtml(row) {
    const hint = row.hint !== undefined && row.hint !== null ? row.hint : '';
    const isDynamic = typeof hint === 'function';
    const hintText = isDynamic ? String(hint(state.settings) ?? '') : String(hint);
    return `<div class="s-label-wrap">
      <div class="s-label">${esc(row.label || '')}</div>
      ${hintText ? `<div class="s-sublabel"${isDynamic ? ' data-dynamic-hint' : ''}>${esc(hintText)}</div>` : ''}
    </div>`;
  }

  function renderRow(row) {
    if (row.type === 'buttons') {
      return `<div class="s-btn-row">${row.buttons.map((btn) => `<button type="button" class="btn small${btn.primary ? ' primary' : ''}" data-action="${esc(btn.action)}">${icon(btn.icon, 15)}<span>${esc(btn.label)}</span></button>`).join('')}</div>`;
    }
    if (row.type === 'about') return '<div class="s-about" data-about></div>';
    if (row.type === 'musicCustom') {
      const custom = (state.settings.music && state.settings.music.custom) || [];
      const items = custom.length
        ? custom.map((p) => `<div class="s-custom-item">
            <span class="s-custom-emoji">${esc(p.emoji)}</span>
            <span class="s-custom-main"><span class="s-custom-name">${esc(p.name)}</span><span class="s-custom-url">${esc(displayUrl(p.url))}</span></span>
            <span class="s-custom-actions">
              <button type="button" class="s-mini-btn" data-action="music-edit" data-id="${esc(p.id)}" title="Изменить плеер" aria-label="Изменить плеер">${icon('edit', 14)}</button>
              <button type="button" class="s-mini-btn danger" data-action="music-delete" data-id="${esc(p.id)}" title="Удалить плеер" aria-label="Удалить плеер">${icon('trash', 14)}</button>
            </span>
          </div>`).join('')
        : '<div class="s-custom-empty">Своих плееров пока нет — нажмите «Добавить».</div>';
      return `<div class="s-custom-list" data-music-custom>${items}</div>`;
    }
    if (row.type === 'extensions') return renderExtensionsListHtml();
    if (row.type === 'extStore') return renderExtensionsStoreHtml();
    if (row.type === 'permissions') return renderPermissionsHtml();
    if (row.type === 'adblockSites') return renderAdblockSitesHtml();
    if (row.type === 'extNote') return renderExtensionsNoteHtml();
    if (row.type === 'byedpi') return renderByedpiHtml();
    if (row.type === 'tor') return renderTorHtml();
    if (row.type === 'vpn') return renderVpnHtml();
    if (row.type === 'autostart') return renderAutostartHtml();
    if (row.type === 'updates') return renderUpdatesHtml();
    if (row.type === 'defaultBrowser') return renderDefaultBrowserHtml();

    rowMeta.push({ when: row.when || null, hintFn: typeof row.hint === 'function' ? row.hint : null });
    const key = rowMeta.length - 1;
    const path = row.path || '';
    const value = path ? getByPath(state.settings, path) : undefined;
    const aria = esc(row.label || '');

    if (row.type === 'range') {
      const num = Number(value) || 0;
      const digits = row.digits !== undefined ? row.digits : (Number(row.step) < 1 ? 1 : 0);
      return `<div class="s-row" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><div class="s-range">
          <input type="range" data-control="range" data-path="${esc(path)}" aria-label="${aria}"
            min="${row.min}" max="${row.max}" step="${row.step}" value="${num}"
            data-min="${row.min}" data-max="${row.max}" data-step="${row.step}" data-unit="${esc(row.unit || '')}"
            data-scale="${row.scale || 1}" data-digits="${digits}">
          <span class="s-range-val">${esc(formatRangeValue(row, num))}</span>
        </div></div>
      </div>`;
    }
    if (row.type === 'select') {
      const cur = String(value ?? '');
      return `<div class="s-row" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><select class="s-select" data-control="select" data-path="${esc(path)}" aria-label="${aria}">
          ${row.options.map((o) => `<option value="${esc(o.value)}"${String(o.value) === cur ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}
        </select></div>
      </div>`;
    }
    if (row.type === 'toggle') {
      return `<div class="s-row" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><label class="s-switch">
          <input type="checkbox" data-control="toggle" data-path="${esc(path)}" aria-label="${aria}"${value ? ' checked' : ''}>
          <span class="s-switch-track"></span>
        </label></div>
      </div>`;
    }
    if (row.type === 'segmented') {
      const cur = String(value ?? '');
      const cls = `s-seg${row.fill ? ' fill' : ''}${row.columns === 2 ? ' cols-2' : ''}${row.wrap ? ' wrap' : ''}`;
      const control = `<div class="${cls}" data-control="segmented" data-path="${esc(path)}" role="group" aria-label="${aria}">
        ${row.options.map((o) => `<button type="button" class="s-seg-btn${String(o.value) === cur ? ' active' : ''}" data-value="${esc(o.value)}">${esc(o.label)}</button>`).join('')}
      </div>`;
      if (row.stack) {
        return `<div class="s-row stack" data-row-key="${key}">${labelHtml(row)}<div class="s-control">${control}</div></div>`;
      }
      return `<div class="s-row" data-row-key="${key}">${labelHtml(row)}<div class="s-control">${control}</div></div>`;
    }
    if (row.type === 'color') {
      const cur = normalizeHex(value, { allowShort: true }) || '#000000';
      return `<div class="s-row" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><div class="s-color">
          <span class="s-swatch" style="background:${cur}"><input type="color" data-control="color" data-path="${esc(path)}" value="${cur}" aria-label="${aria}"></span>
          <input type="text" class="s-hex" data-control="hex" data-path="${esc(path)}" value="${cur.toUpperCase()}" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${aria} — HEX">
        </div></div>
      </div>`;
    }
    if (row.type === 'text') {
      const val = value === undefined || value === null ? '' : String(value);
      return `<div class="s-row stack" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><input type="text" class="s-input" data-control="text" data-path="${esc(path)}" value="${esc(val)}" placeholder="${esc(row.placeholder || '')}" spellcheck="false" autocomplete="off" aria-label="${aria}"></div>
      </div>`;
    }
    if (row.type === 'textarea') {
      const val = value === undefined || value === null ? '' : String(value);
      return `<div class="s-row stack" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><textarea class="s-textarea" data-control="textarea" data-path="${esc(path)}" rows="5" placeholder="${esc(row.placeholder || '')}" spellcheck="false" autocomplete="off" aria-label="${aria}">${esc(val)}</textarea></div>
      </div>`;
    }
    if (row.type === 'action') {
      return `<div class="s-row s-row-action" data-row-key="${key}">
        ${labelHtml(row)}
        <div class="s-control"><button type="button" class="btn small${row.danger ? ' danger' : ''}" data-action="${esc(row.action)}">${icon(row.icon || 'sparkles', 15)}<span>${esc(row.button || 'Выполнить')}</span></button></div>
      </div>`;
    }
    return '';
  }

  /* Раздел «Своё» разложен по папкам: список папок → настройки выбранной папки. */

  function customFoldersList() {
    return Array.isArray(STUDIO_CUSTOM_FOLDERS) ? STUDIO_CUSTOM_FOLDERS : [];
  }

  function customFolderGroups(folderId) {
    return (STUDIO_SCHEMA.custom || []).filter((block) => block && block.type === 'group' && block.folder === folderId);
  }

  function customFolderCountLabel(count) {
    const n = Number(count) || 0;
    const mod10 = n % 10;
    const mod100 = n % 100;
    const word = mod10 === 1 && mod100 !== 11 ? 'раздел' : (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? 'раздела' : 'разделов');
    return `${n} ${word}`;
  }

  function renderCustomFoldersHtml() {
    const cards = customFoldersList().map((folder) => {
      const count = customFolderGroups(folder.id).length;
      return `<button type="button" class="custom-folder" data-action="custom-folder" data-folder="${esc(folder.id)}">
        <span class="custom-folder-icon">${icon(folder.icon || 'folder', 18)}</span>
        <span class="custom-folder-main">
          <span class="custom-folder-title">${esc(folder.title)}</span>
          <span class="custom-folder-hint">${esc(folder.hint || '')}</span>
        </span>
        <span class="custom-folder-side"><span class="custom-folder-count">${esc(customFolderCountLabel(count))}</span>${icon('chevron-right', 16)}</span>
      </button>`;
    }).join('');
    return `<div class="s-group custom-folders-group">
      <div class="s-group-head"><span class="s-group-icon">${icon('folder', 14)}</span><h3 class="s-group-title">Папки раздела «Своё»</h3></div>
      <p class="s-group-hint">Настройки разложены по папкам, чтобы не листать всё подряд. Выберите папку — внутри только её разделы.</p>
      <div class="custom-folders">${cards}</div>
    </div>`;
  }

  function renderCustomFolderHeadHtml(folder) {
    return `<div class="custom-folder-head">
      <button type="button" class="custom-folder-back" data-action="custom-folder-back">${icon('arrow-left', 15)}<span>Все папки</span></button>
      <div class="custom-folder-title-wrap">
        <span class="custom-folder-head-icon">${icon(folder.icon || 'folder', 17)}</span>
        <span class="custom-folder-head-text">
          <span class="custom-folder-head-title">${esc(folder.title)}</span>
          <span class="custom-folder-head-hint">${esc(folder.hint || '')}</span>
        </span>
      </div>
    </div>`;
  }

  function renderStudioSection({ keepScroll = false } = {}) {
    if (!studioBody) return;
    const prevScroll = keepScroll ? studioBody.scrollTop : 0;
    const isCustom = studioSection === 'custom';
    const folders = isCustom ? customFoldersList() : [];
    const activeFolder = isCustom && studioFolder ? (folders.find((folder) => folder.id === studioFolder) || null) : null;
    const schema = isCustom ? (activeFolder ? customFolderGroups(activeFolder.id) : []) : (STUDIO_SCHEMA[studioSection] || []);
    rowMeta = [];
    const html = schema.map((block) => {
      if (block.type === 'themeGrid') return renderThemeGridHtml();
      if (block.type === 'group') {
        const head = `<div class="s-group-head"><span class="s-group-icon">${icon(block.icon || 'sparkles', 14)}</span><h3 class="s-group-title">${esc(block.title)}</h3></div>`;
        const hint = block.hint ? `<p class="s-group-hint">${esc(block.hint)}</p>` : '';
        return `<section class="s-group">${head}${hint}${(block.rows || []).map(renderRow).join('')}</section>`;
      }
      return '';
    }).join('');
    const bodyHtml = isCustom ? (activeFolder ? renderCustomFolderHeadHtml(activeFolder) + html : renderCustomFoldersHtml()) : html;
    studioBody.innerHTML = `<div class="studio-section"${isCustom ? ` data-custom-view="${activeFolder ? `folder:${esc(activeFolder.id)}` : 'folders'}"` : ''}>${bodyHtml}</div>`;
    studioBody.scrollTop = prevScroll;

    studioBindings = [];
    $$('.s-row[data-row-key]', studioBody).forEach((rowEl) => {
      const meta = rowMeta[Number(rowEl.dataset.rowKey)] || {};
      studioBindings.push({ rowEl, when: meta.when || null, hintFn: meta.hintFn || null, hintEl: $('[data-dynamic-hint]', rowEl) });
    });
    $$('input[type="range"]', studioBody).forEach(updateRangeFill);
    syncStudioBindings();
    updateAbout();
    if (studioOpen && studioSection === 'custom') {
      syncByedpiUI();
      refreshByedpi();
      startByedpiWatch();
      syncTorUI();
      refreshTor();
      startTorWatch();
      syncVpnUI();
      refreshVpn();
      startVpnWatch();
      syncDefaultBrowserUI();
      refreshDefaultBrowser();
    } else {
      stopByedpiWatch();
      stopTorWatch();
      stopDefaultBrowserPoll();
    }
    if (studioOpen && studioSection === 'updates') {
      syncAutostartUI();
      refreshAutostart();
      syncUpdatesUI();
      refreshUpdater();
    }
  }

  function syncStudioBindings() {
    for (const binding of studioBindings) {
      if (binding.when) binding.rowEl.hidden = !binding.when(state.settings);
      if (binding.hintFn && binding.hintEl) {
        const next = String(binding.hintFn(state.settings) ?? '');
        if (binding.hintEl.textContent !== next) binding.hintEl.textContent = next;
      }
    }
  }

  function syncPresetActiveInDom() {
    if (!studioBody) return;
    $$('.preset-card-wrap', studioBody).forEach((wrap) => {
      const presetId = wrap.dataset.presetId;
      const customId = wrap.dataset.customId;
      const active = presetId
        ? (state.settings.themeId === presetId && !state.settings.customThemeId)
        : (!!customId && state.settings.customThemeId === customId);
      wrap.classList.toggle('active', active);
    });
  }

  function openStudio(section, folder = null) {
    if (IS_PRIVATE && section === 'extensions') section = 'theme';
    if (IS_PRIVATE && studioSection === 'extensions') studioSection = 'theme';
    if (section && STUDIO_SCHEMA[section]) {
      studioSection = section;
      studioFolder = section === 'custom' && typeof folder === 'string' ? folder : null;
    }
    closeVaultIfOpen();
    if (readingListState.open) toggleReadingPanel(false);
    if (downloadsOpen) toggleDownloads(false);
    if (musicPanelOpen) toggleMusicPanel(false);
    closeBookmarksPage();
    closeDownloadsPage();
    hideOmniboxPanel();
    studioOpen = true;
    el.studio.classList.add('open');
    el.studio.setAttribute('aria-hidden', 'false');
    el.btnStudio.classList.add('active');
    el.sidebarStudio.classList.add('active');
    renderStudioTabs();
    renderStudioSection();
    syncStudioEntryButtons();
    if (!IS_PRIVATE && studioSection === 'extensions' && !extensionsState.loaded) refreshExtensions();
  }

  function closeStudio() {
    if (!studioOpen) return;
    studioOpen = false;
    stopByedpiWatch();
    stopTorWatch();
    stopDefaultBrowserPoll();
    el.studio.classList.remove('open');
    el.studio.setAttribute('aria-hidden', 'true');
    el.btnStudio.classList.remove('active');
    el.sidebarStudio.classList.remove('active');
    syncStudioEntryButtons();
  }

  function toggleStudio() {
    if (studioOpen) closeStudio();
    else openStudio();
  }

  function afterBulkSettingsChange() {
    applySettings();
    renderAll();
    if (studioOpen) {
      renderStudioTabs();
      renderStudioSection();
    }
    scheduleSave();
  }

  function renderAll() {
    renderTabs();
    syncStaticUI();
    showActiveTabContent();
    syncSplitPane();
    syncOmniboxFromTab();
    updateZoomBadge();
    updateDownloadIndicators();
  }

  /* ------------------------------------------------------------------ */
  /*  Студия: темы и действия                                            */
  /* ------------------------------------------------------------------ */

  function applyPreset(id) {
    const preset = THEME_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    Object.assign(state.settings.theme, clone(preset.theme));
    state.settings.theme.decor = preset.theme.decor || '';
    state.settings.themeId = id;
    state.settings.customThemeId = null;
    afterBulkSettingsChange();
    toast(`Тема «${preset.name}» применена`, 'success', 'palette');
  }

  function applyCustomTheme(id) {
    const entry = state.customThemes.find((t) => t.id === id);
    if (!entry) return;
    state.settings.theme = mergeDeep(DEFAULT_THEME, entry.theme);
    state.settings.themeId = null;
    state.settings.customThemeId = id;
    afterBulkSettingsChange();
    toast(`Тема «${entry.name}» применена`, 'success', 'palette');
  }

  function deleteCustomTheme(id) {
    const index = state.customThemes.findIndex((t) => t.id === id);
    if (index < 0) return;
    const [removed] = state.customThemes.splice(index, 1);
    if (state.settings.customThemeId === id) state.settings.customThemeId = null;
    if (studioOpen) renderStudioSection();
    scheduleSave();
    toast(`Тема «${removed.name}» удалена`, 'info', 'trash');
  }

  function generatePalette(light) {
    const h = Math.floor(Math.random() * 360);
    const spread = 55 + Math.floor(Math.random() * 115);
    const h2 = (h + spread) % 360;
    if (!light) {
      const accent = hslToHex(h, 80, 66);
      const accent2 = hslToHex(h2, 82, 62);
      return {
        accent, accent2, onAccent: pickOnAccent(accent),
        windowBg: hslToHex(h, 42, 6), windowBg2: hslToHex((h + 35) % 360, 46, 12),
        surface: hslToHex(h, 32, 13), surfaceOpacity: 0.72,
        text: hslToHex(h, 35, 96), muted: hslToHex(h, 18, 66),
        border: '#ffffff', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.12, activeTabText: '#ffffff',
        backgroundType: 'aurora', glowStrength: 65 + Math.floor(Math.random() * 26),
      };
    }
    const accent = hslToHex(h, 72, 48);
    const accent2 = hslToHex(h2, 76, 44);
    return {
      accent, accent2, onAccent: pickOnAccent(accent),
      windowBg: hslToHex(h, 68, 96), windowBg2: hslToHex((h + 40) % 360, 62, 91),
      surface: '#ffffff', surfaceOpacity: 0.66,
      text: hslToHex(h, 36, 15), muted: hslToHex(h, 16, 42),
      border: hslToHex(h, 34, 18), borderOpacity: 0.1,
      activeTabBg: '#ffffff', activeTabOpacity: 0.88, activeTabText: hslToHex(h, 64, 36),
      backgroundType: 'aurora', glowStrength: 60 + Math.floor(Math.random() * 24),
    };
  }

  function randomizeTheme(light = false) {
    const palette = generatePalette(light);
    Object.assign(state.settings.theme, palette);
    state.settings.themeId = null;
    state.settings.customThemeId = null;
    afterBulkSettingsChange();
    toast(light ? 'Светлая палитра сгенерирована' : 'Новая палитра сгенерирована', 'success', 'shuffle');
  }

  function openSaveThemeModal() {
    const defaultName = `Моя тема ${state.customThemes.length + 1}`;
    const body = `<form id="theme-form" novalidate>
      <div class="field">
        <label class="field-label" for="theme-name">Название темы</label>
        <input class="field-input" id="theme-name" data-select-on-focus="true" maxlength="36" value="${esc(defaultName)}" placeholder="Например, «Летний вечер»" autocomplete="off" spellcheck="false" autofocus>
        <div class="field-hint">Сохранятся цвета, фон, шрифты, форма и эффекты. Потом тему можно применить одним кликом или экспортировать.</div>
      </div>
    </form>`;
    const actions = `<button type="button" class="btn" data-modal-close>Отмена</button>
      <button type="submit" form="theme-form" class="btn primary">${icon('bookmark-plus', 16)}<span>Сохранить тему</span></button>`;
    showModal(modalShell({ iconName: 'bookmark-plus', title: 'Сохранить тему', sub: 'Текущий вид — в «Мои темы» на вкладке «Тема».', body, actions }), (modal) => {
      const form = $('#theme-form', modal);
      const input = $('#theme-name', modal);
      const errEl = $('#modal-error', modal);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        errEl.textContent = '';
        const name = input.value.trim();
        if (!name) { errEl.textContent = 'Дайте теме короткое название.'; input.focus(); return; }
        if (state.customThemes.length >= 24) { errEl.textContent = 'Уже 24 свои темы — удалите пару старых, чтобы сохранить новую.'; return; }
        const entry = { id: uid('ct'), name, theme: mergeDeep(DEFAULT_THEME, state.settings.theme), createdAt: Date.now() };
        state.customThemes.unshift(entry);
        state.settings.customThemeId = entry.id;
        state.settings.themeId = null;
        closeModal();
        afterBulkSettingsChange();
        toast(`Тема «${name}» сохранена`, 'success', 'bookmark-plus');
      });
    });
  }

  async function exportSettings() {
    const payload = {
      app: 'lume', kind: 'lume-settings', version: 1,
      exportedAt: new Date().toISOString(),
      settings: cloneValue(state.settings), customThemes: cloneValue(state.customThemes),
    };
    // Загруженный фон лежит файлом на диске — для переноса встраиваем его в JSON как data URL.
    const bg = payload.settings.theme && payload.settings.theme.bgImage;
    if (typeof bg === 'string' && /^file:/i.test(bg)) {
      const bgRes = await api.background.read(bg);
      if (bgRes && bgRes.ok) {
        payload.settings.theme.bgImage = bgRes.dataUrl;
        payload.embeddedBackground = true;
      }
    }
    const res = await api.settings.exportFile(JSON.stringify(payload, null, 2), `lume-settings-${new Date().toISOString().slice(0, 10)}.json`);
    if (res && res.ok) toast('Настройки экспортированы', 'success', 'download');
    else if (res && !res.canceled) toast(res.error || 'Не удалось экспортировать настройки', 'error', 'alert');
  }

  async function importSettings() {
    const res = await api.settings.importFile();
    if (!res || res.canceled) return;
    if (!res.ok) {
      toast(res.error || 'Не удалось прочитать файл', 'error', 'alert');
      return;
    }
    const data = res.data;
    if (!data || typeof data !== 'object') {
      toast('Файл не похож на настройки Lume', 'error', 'alert');
      return;
    }

    if (data.theme && typeof data.theme === 'object' && !data.settings && !data.kind?.startsWith('lume-settings')) {
      if (state.customThemes.length >= 24) {
        toast('Сначала удалите пару своих тем — уже 24', 'warn', 'alert');
        return;
      }
      const theme = mergeDeep(DEFAULT_THEME, data.theme);
      if (typeof theme.bgImage === 'string' && /^data:image\//i.test(theme.bgImage)) {
        const savedBg = await api.background.save(theme.bgImage, 'imported-background');
        if (savedBg && savedBg.ok) theme.bgImage = savedBg.url;
      }
      const entry = {
        id: uid('ct'), name: String(data.name || 'Импортированная тема').trim().slice(0, 36) || 'Импортированная тема',
        theme, createdAt: Date.now(),
      };
      state.customThemes.unshift(entry);
      state.settings.theme = clone(entry.theme);
      state.settings.themeId = null;
      state.settings.customThemeId = entry.id;
      afterBulkSettingsChange();
      toast(`Тема «${entry.name}» импортирована`, 'success', 'palette');
      return;
    }

    const incoming = data.settings && typeof data.settings === 'object' ? data.settings : null;
    if (!incoming) {
      toast('В файле не нашлось настроек Lume', 'error', 'alert');
      return;
    }
    const next = mergeDeep(DEFAULT_SETTINGS, incoming);
    next.theme = mergeDeep(DEFAULT_THEME, incoming.theme || {});
    next.layout = mergeDeep(DEFAULT_SETTINGS.layout, incoming.layout || {});
    next.start = mergeDeep(DEFAULT_SETTINGS.start, incoming.start || {});
    next.search = mergeDeep(DEFAULT_SETTINGS.search, incoming.search || {});
    next.behavior = mergeDeep(DEFAULT_SETTINGS.behavior, incoming.behavior || {});
    next.performance = normalizePerformance(incoming.performance);
    next.reader = normalizeReaderSettings(incoming.reader);
    next.translate = normalizeTranslateSettings(incoming.translate);
    next.advanced = mergeDeep(DEFAULT_SETTINGS.advanced, incoming.advanced || {});
    next.start.quickLinks = sanitizeQuickLinks(incoming.start && incoming.start.quickLinks);
    const incomingThemes = sanitizeCustomThemes(data.customThemes);
    if (next.themeId && !THEME_PRESETS.some((p) => p.id === next.themeId)) next.themeId = null;
    if (next.customThemeId && !incomingThemes.some((t) => t.id === next.customThemeId)) next.customThemeId = null;
    if (next.customThemeId) next.themeId = null;
    // Встроенный в экспорт фон возвращаем в локальное хранилище картинок.
    const embeddedBg = next.theme && next.theme.bgImage;
    if (typeof embeddedBg === 'string' && /^data:image\//i.test(embeddedBg)) {
      const savedBg = await api.background.save(embeddedBg, 'imported-background');
      if (savedBg && savedBg.ok) next.theme.bgImage = savedBg.url;
    }
    state.settings = next;
    state.customThemes = incomingThemes;
    afterBulkSettingsChange();
    toast('Настройки импортированы', 'success', 'check');
  }

  function clearHistory() {
    openConfirmModal({
      iconName: 'history',
      title: 'Очистить историю посещений?',
      sub: 'Закладки останутся на месте',
      text: 'Все записи о посещённых страницах будут удалены. Это действие нельзя отменить.',
      confirmLabel: 'Очистить историю',
      danger: true,
      onConfirm: () => {
        state.history = [];
        hideOmniboxPanel();
        saveNow();
        if (historyState.open) renderHistoryPanel();
        toast('История очищена', 'success', 'check');
      },
    });
  }

  // Импорт истории из другого браузера: CSV (url, title, visitedAt) или JSON-массив.
  async function importHistoryFromFile() {
    if (IS_PRIVATE) { toast('Импорт истории недоступен в приватном окне', 'info', 'lock'); return; }
    if (!api.history || !api.history.importFile) return;
    let res;
    try { res = await api.history.importFile(state.history); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось импортировать историю' }; }
    if (!res || res.canceled) return;
    if (!res.ok) { toast(res.error || 'Не удалось импортировать историю', 'error', 'alert'); return; }
    state.history = Array.isArray(res.history) ? res.history : state.history;
    // renderer сам не хранит favicon импортированных записей — при повторном импорте
    // сравниваем адрес+время без учёта favicon (иначе каждая запись считалась бы новой).
    scheduleSave();
    if (historyState.open) renderHistoryPanel();
    const details = [`добавлено: ${res.added}`];
    if (res.skipped) details.push(`пропущено: ${res.skipped}`);
    toast(res.added ? `История импортирована · ${details.join(' · ')}` : `Новых записей нет · ${details.join(' · ')}`, res.added ? 'success' : 'info', 'upload');
  }

  // Открытие локального файла (Ctrl+O): диалог выбора → file:// в новых вкладках.
  async function openFileDialog() {
    if (!api.files || !api.files.openDialog) return;
    let res;
    try { res = await api.files.openDialog(); } catch (error) { res = { ok: false, error: (error && error.message) || 'Не удалось открыть файл' }; }
    if (!res || res.canceled) return;
    if (!res.ok) { toast(res.error || 'Не удалось открыть файл', 'error', 'alert'); return; }
    const urls = Array.isArray(res.urls) ? res.urls : [];
    if (!urls.length) return;
    for (const url of urls) newTab({ url, focusWeb: true });
  }

  // Перетаскивание HTML-файлов в окно Lume (шапка, панель вкладок, пустое место): открываем вкладками.
  function bindFileDrop() {
    const hasFiles = (event) => !!(event.dataTransfer && Array.from(event.dataTransfer.types || []).includes('Files'));
    document.addEventListener('dragover', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      try { event.dataTransfer.dropEffect = 'copy'; } catch { /* ignore */ }
    });
    document.addEventListener('drop', (event) => {
      if (!hasFiles(event)) return;
      const files = Array.from(event.dataTransfer.files || []);
      if (!files.length) return;
      event.preventDefault();
      const urls = [];
      for (const file of files) {
        if (!/\.(html?|xhtml|mht|mhtml)$/i.test(String(file.name || ''))) continue;
        const filePath = api.app && typeof api.app.pathForFile === 'function' ? api.app.pathForFile(file) : '';
        if (!filePath) continue;
        const url = /^file:\/\//i.test(filePath) ? filePath : fileUrlFromLocalPath(filePath);
        if (url && !urls.includes(url)) urls.push(url);
      }
      if (!urls.length) { toast('Перетащите в окно HTML-файл, чтобы открыть его во вкладке', 'info', 'file'); return; }
      for (const url of urls) newTab({ url, focusWeb: true });
    });
  }

  function resetAllSettings() {
    openConfirmModal({
      iconName: 'undo',
      title: 'Сбросить всё к исходному виду?',
      sub: 'Действие нельзя отменить',
      text: 'Внешний вид, макет, стартовая страница, быстрые ссылки, свои темы и CSS вернутся к настройкам Lume по умолчанию. Закладки, история и список для чтения останутся на месте.',
      confirmLabel: 'Сбросить всё',
      danger: true,
      onConfirm: () => {
        state.settings = clone(DEFAULT_SETTINGS);
        state.customThemes = [];
        linksEditing = false;
        applied.opacity = null;
        applied.alwaysOnTop = null;
        prevBookmarksKey = null;
        afterBulkSettingsChange();
        toast('Настройки сброшены', 'success', 'undo');
      },
    });
  }

  async function handleBgFile(file) {
    if (!file) return;
    if (!/^image\//i.test(file.type || '')) {
      toast('Это не картинка. Подойдут PNG, JPG, WebP, GIF, AVIF или BMP', 'error', 'alert');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast('Картинка больше 15 МБ — выберите файл поменьше', 'error', 'alert');
      return;
    }
    try {
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('read error'));
        reader.readAsDataURL(file);
      });
      const res = await api.background.save(dataUrl, file.name);
      if (!res || !res.ok) {
        toast((res && res.error) || 'Не удалось сохранить картинку', 'error', 'alert');
        return;
      }
      state.settings.theme.bgImage = res.url;
      state.settings.theme.backgroundType = 'image';
      state.settings.themeId = null;
      state.settings.customThemeId = null;
      afterBulkSettingsChange();
      toast('Фон обновлён', 'success', 'image');
    } catch {
      toast('Не удалось прочитать файл', 'error', 'alert');
    } finally {
      try { el.bgFileInput.value = ''; } catch { /* ignore */ }
    }
  }

  function syncPresetActiveClasses() {
    syncPresetActiveInDom();
  }

  function onSettingChanged(path) {
    if (String(path).startsWith('theme.') && path !== 'theme.seasonal') {
      state.settings.themeId = null;
      state.settings.customThemeId = null;
      syncPresetActiveClasses();
    }
    applySettings();
    if (String(path).startsWith('performance.')) scheduleSuspendCheck(300);
    if (String(path).startsWith('reader.') && el.readerPage && !el.readerPage.hidden) { readerViewKey = ''; renderReaderPage(); }
    if (path === 'music.helper') {
      syncMusicHelperConfig();
      broadcastMusicHelper();
    }
    if (String(path).startsWith('translate.')) {
      updateTranslateButton();
      renderTranslateBar();
    }
    syncPresetActiveClasses();
    scheduleSave();
  }

  function syncColorControl(source, value) {
    const wrap = source.closest('.s-color');
    if (!wrap) return;
    const swatch = $('.s-swatch', wrap);
    if (swatch) swatch.style.background = value;
    const colorInput = $('input[type="color"]', wrap);
    if (colorInput && colorInput !== source) colorInput.value = value;
    const hexInput = $('.s-hex', wrap);
    if (hexInput && hexInput !== source) hexInput.value = value.toUpperCase();
  }

  function onStudioInput(event) {
    const target = event.target;
    if (target.id === 'ext-store-input') {
      extensionsState.store.input = target.value;
      return;
    }
    const control = target.dataset ? target.dataset.control : '';
    const path = target.dataset ? target.dataset.path : '';
    if (!control || !path) return;

    if (control === 'range') {
      const value = Number(target.value);
      setByPath(state.settings, path, value);
      updateRangeFill(target);
      const wrap = target.closest('.s-range');
      const valEl = wrap ? $('.s-range-val', wrap) : null;
      if (valEl) valEl.textContent = formatRangeFromDataset(target, value);
      onSettingChanged(path);
      return;
    }
    if (control === 'color') {
      const value = normalizeHex(target.value, { allowShort: false });
      if (!value) return;
      setByPath(state.settings, path, value);
      syncColorControl(target, value);
      onSettingChanged(path);
      return;
    }
    if (control === 'hex') {
      if (!/^#?[0-9a-f]{6}$/i.test(target.value.trim())) return;
      const value = normalizeHex(target.value, { allowShort: false });
      if (!value) return;
      setByPath(state.settings, path, value);
      syncColorControl(target, value);
      onSettingChanged(path);
      return;
    }
    if (control === 'text' || control === 'textarea') {
      setByPath(state.settings, path, target.value);
      onSettingChanged(path);
    }
  }

  function onStudioChange(event) {
    const target = event.target;
    const control = target.dataset ? target.dataset.control : '';
    const path = target.dataset ? target.dataset.path : '';
    if (control === 'ext-toggle') {
      setExtensionEnabled(target.dataset.extPath, !!target.checked);
      return;
    }
    if (control === 'byedpi-toggle') {
      toggleByedpi(!!target.checked);
      return;
    }
    if (control === 'tor-toggle') {
      toggleTor(!!target.checked);
      return;
    }
    if (control === 'vpn-toggle') {
      toggleVpn(!!target.checked);
      return;
    }
    if (control === 'vpn-select') {
      selectVpnProfile(target.value);
      return;
    }
    if (control === 'autostart-toggle') {
      toggleAutostart(!!target.checked);
      return;
    }
    if (!control || !path) return;

    if (control === 'select') {
      if (path === 'behavior.startup') state.settings.behavior.startupChosen = true;
      setByPath(state.settings, path, target.value);
      onSettingChanged(path);
      return;
    }
    if (control === 'toggle') {
      setByPath(state.settings, path, !!target.checked);
      if (path === 'theme.seasonal' && target.checked) {
        // Включили сезонную тему — сразу применяем праздник, если он сейчас идёт по календарю.
        const applied = applySeasonalTheme({ silent: false });
        if (applied) { afterBulkSettingsChange(); return; }
      }
      onSettingChanged(path);
      return;
    }
    if (control === 'hex') {
      const value = normalizeHex(target.value, { allowShort: true });
      if (value) {
        if (getByPath(state.settings, path) !== value) {
          setByPath(state.settings, path, value);
          onSettingChanged(path);
        }
        syncColorControl(target, value);
        target.value = value.toUpperCase();
      } else {
        const cur = normalizeHex(getByPath(state.settings, path), { allowShort: true }) || '#000000';
        target.value = cur.toUpperCase();
      }
    }
  }

  function handleStudioAction(action, data = {}) {
    switch (action) {
      case 'close-studio': closeStudio(); break;
      case 'custom-folder': {
        const id = String(data.folder || '');
        studioFolder = customFoldersList().some((folder) => folder.id === id) ? id : null;
        if (studioSection !== 'custom') studioSection = 'custom';
        renderStudioSection();
        if (studioBody) studioBody.scrollTop = 0;
        break;
      }
      case 'custom-folder-back':
        studioFolder = null;
        renderStudioSection();
        if (studioBody) studioBody.scrollTop = 0;
        break;
      case 'default-browser-set': makeDefaultBrowser(); break;
      case 'theme-random': randomizeTheme(false); break;
      case 'theme-random-light': randomizeTheme(true); break;
      case 'save-theme': openSaveThemeModal(); break;
      case 'export': exportSettings(); break;
      case 'import': importSettings(); break;
      case 'apply-preset': applyPreset(data.id); break;
      case 'apply-custom-theme': applyCustomTheme(data.id); break;
      case 'delete-theme': deleteCustomTheme(data.id); break;
      case 'bg-upload':
        try { el.bgFileInput.value = ''; } catch { /* ignore */ }
        el.bgFileInput.click();
        break;
      case 'bg-clear':
        state.settings.theme.bgImage = '';
        state.settings.theme.backgroundType = 'aurora';
        state.settings.themeId = null;
        state.settings.customThemeId = null;
        afterBulkSettingsChange();
        toast('Картинка убрана, включён фон «Аврора»', 'info', 'trash');
        break;
      case 'quick-edit': {
        closeStudio();
        if (activeTab() && activeTab().url) newTab({ focusStart: false });
        linksEditing = true;
        lastGreetingPeriod = null;
        renderStartPage();
        setTimeout(() => {
          const first = $('.ql-tile:not(.ql-add)', el.startPage);
          if (first) first.focus();
        }, 60);
        break;
      }
      case 'suspend-now': {
        const count = suspendInactiveNow();
        toast(count ? `Выгружено вкладок: ${count} — память свободнее` : 'Неактивных вкладок для выгрузки нет', count ? 'success' : 'info', 'refresh');
        break;
      }
      case 'music-add': openMusicPlayerModal(); break;
      case 'music-edit': openMusicPlayerModal(data.id); break;
      case 'music-delete': confirmRemoveMusicPlayer(data.id); break;
      case 'vpn-add': addVpnFromInput(); break;
      case 'vpn-delete': confirmDeleteVpnProfile(data.id); break;
      case 'vpn-delete-subscription': deleteVpnSubscription(data.id); break;
      case 'ext-add': addExtensionFromPicker(); break;
      case 'ext-refresh': refreshExtensions(); break;
      case 'ext-store-install': installStoreExtensionFromInput(); break;
      case 'ext-page': openExtensionPage(data.extPath, data.extKind); break;
      case 'ext-folder': openExtensionFolder(data.extPath); break;
      case 'ext-reload': reloadExtensionByPath(data.extPath); break;
      case 'ext-delete': confirmRemoveExtension(data.extPath); break;
      case 'downloads-dir': chooseDownloadsFolder(); break;
      case 'downloads-dir-reset': resetDownloadsFolder(); break;
      case 'downloads-open-folder': api.downloads.openFolder(); break;
      case 'permission-forget': forgetPermission(data.permKey); break;
      case 'permissions-reset': confirmResetPermissions(); break;
      case 'adblock-site-toggle': toggleAdblockForSite(); break;
      case 'adblock-site-remove': removeAdblockException(data.host); break;
      case 'updater-check': checkUpdates(); break;
      case 'updater-download': downloadUpdate(); break;
      case 'updater-cancel': cancelUpdateDownload(); break;
      case 'updater-install': installUpdate(); break;
      case 'open-data': api.app.openDataFolder(); break;
      case 'clear-history': clearHistory(); break;
      case 'reset-all': resetAllSettings(); break;
      default: break;
    }
  }

  function onStudioClick(event) {
    const tabBtn = event.target.closest('.studio-tab');
    if (tabBtn && el.studio.contains(tabBtn)) {
      switchStudioSection(tabBtn.dataset.tab);
      return;
    }
    const segBtn = event.target.closest('.s-seg-btn');
    if (segBtn && el.studio.contains(segBtn)) {
      const seg = segBtn.closest('[data-control="segmented"]');
      if (!seg) return;
      const path = seg.dataset.path;
      const value = segBtn.dataset.value;
      setByPath(state.settings, path, value);
      $$('.s-seg-btn', seg).forEach((btn) => btn.classList.toggle('active', btn === segBtn));
      onSettingChanged(path);
      return;
    }
    const actionEl = event.target.closest('[data-action]');
    if (actionEl && el.studio.contains(actionEl)) {
      handleStudioAction(actionEl.dataset.action, actionEl.dataset);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Поиск по странице                                                  */
  /* ------------------------------------------------------------------ */

  function openFindBar() {
    const tab = activeTab();
    if (!tab || !tab.webview) {
      toast('Поиск по странице доступен после открытия сайта', 'info', 'search');
      return;
    }
    if (studioOpen) closeStudio();
    if (downloadsOpen) toggleDownloads(false);
    closeBookmarksPage();
    closeDownloadsPage();
    hideOmniboxPanel();
    if (!findState.open) {
      findState.open = true;
      findState.lastQuery = '';
      findState.matches = 0;
      findState.active = 0;
      el.findBar.hidden = false;
      el.findInput.value = '';
      updateFindCount();
    }
    el.findInput.focus();
    try { el.findInput.select(); } catch { /* ignore */ }
  }

  function runFind(forward = true, findNext = true) {
    const tab = activeTab();
    const wv = tab && tab.webview;
    if (!wv || !tab.ready) return;
    const query = el.findInput.value;
    if (!query) {
      try { wv.stopFindInPage('clearSelection'); } catch { /* ignore */ }
      findState.matches = 0;
      findState.active = 0;
      findState.lastQuery = '';
      updateFindCount();
      return;
    }
    const isNewSession = !findNext || query !== findState.lastQuery;
    findState.lastQuery = query;
    try {
      wv.findInPage(query, { forward: !!forward, findNext: !isNewSession });
    } catch { /* ignore */ }
  }

  function updateFindCount() {
    const hasQuery = !!el.findInput.value;
    if (!hasQuery) {
      el.findCount.textContent = '0 / 0';
      el.findBar.classList.remove('no-results');
      return;
    }
    if (!findState.matches) {
      el.findCount.textContent = 'Нет совпадений';
      el.findBar.classList.add('no-results');
    } else {
      el.findCount.textContent = `${findState.active || 1} / ${findState.matches}`;
      el.findBar.classList.remove('no-results');
    }
  }

  function closeFindBar({ refocus = true } = {}) {
    if (!findState.open) return;
    const tab = activeTab();
    if (tab && tab.webview && tab.ready) {
      try { tab.webview.stopFindInPage('clearSelection'); } catch { /* ignore */ }
    }
    findState.open = false;
    findState.lastQuery = '';
    findState.matches = 0;
    findState.active = 0;
    el.findBar.hidden = true;
    el.findBar.classList.remove('no-results');
    if (refocus && tab && tab.webview && tab.ready) focusWebview(tab);
  }

  /* ------------------------------------------------------------------ */
  /*  Загрузки                                                           */
  /* ------------------------------------------------------------------ */

  function downloadPercent(entry) {
    if (!entry.totalBytes) return null;
    return clamp(Math.round((entry.receivedBytes / entry.totalBytes) * 100), 0, 100);
  }

  function formatSpeed(bytesPerSecond) {
    const n = Number(bytesPerSecond) || 0;
    if (n <= 0) return '';
    return `${formatBytes(n)}/с`;
  }

  function formatEta(seconds) {
    const s = Math.max(1, Math.round(seconds));
    if (s < 60) return `${s} с`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} мин`;
    return `${Math.floor(m / 60)} ч ${m % 60} мин`;
  }

  function downloadsForStore() {
    // В историю попадают и активные загрузки: после перезапуска Lume они станут «прерванными».
    return downloads.slice(0, 200).map((d) => ({
      id: d.id,
      filename: d.filename,
      savePath: d.savePath || '',
      url: d.url || '',
      totalBytes: Number(d.totalBytes) || 0,
      receivedBytes: Number(d.receivedBytes) || 0,
      state: d.state === 'progressing' ? 'progressing' : d.state,
      paused: !!d.paused,
      canResume: !!d.canResume,
      startedAt: Number(d.startedAt) || 0,
      finishedAt: Number(d.finishedAt) || 0,
    }));
  }

  function sanitizeStoredDownloads(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || seen.has(raw.id)) continue;
      const finished = raw.state === 'done' || raw.state === 'cancelled' || raw.state === 'failed';
      seen.add(raw.id);
      out.push({
        id: raw.id,
        filename: String(raw.filename || 'файл').slice(0, 260),
        savePath: typeof raw.savePath === 'string' ? raw.savePath : '',
        url: typeof raw.url === 'string' ? raw.url : '',
        totalBytes: Number(raw.totalBytes) || 0,
        receivedBytes: Number(raw.receivedBytes) || 0,
        state: finished ? raw.state : 'interrupted',
        paused: false,
        canResume: false,
        speed: 0,
        lastBytes: 0,
        lastTime: 0,
        startedAt: Number(raw.startedAt) || 0,
        finishedAt: Number(raw.finishedAt) || 0,
      });
      if (out.length >= 200) break;
    }
    return out;
  }

  function downloadStatusText(entry) {
    if (entry.state === 'done') return `Готово · ${formatBytes(entry.receivedBytes || entry.totalBytes)}`;
    if (entry.state === 'cancelled') return 'Отменено';
    if (entry.state === 'failed') return 'Ошибка загрузки';
    if (entry.state === 'interrupted') return 'Прервано (Lume был закрыт)';
    const pct = downloadPercent(entry);
    const total = entry.totalBytes;
    const parts = [entry.paused ? 'Пауза' : 'Загрузка…'];
    if (pct !== null) parts.push(`${pct}%`);
    parts.push(total ? `${formatBytes(entry.receivedBytes)} из ${formatBytes(total)}` : formatBytes(entry.receivedBytes));
    const speed = Number(entry.speed) || 0;
    if (!entry.paused && speed > 0) {
      parts.push(formatSpeed(speed));
      if (total && entry.receivedBytes < total) {
        const eta = (total - entry.receivedBytes) / speed;
        if (Number.isFinite(eta) && eta > 0 && eta < 86400) parts.push(`осталось ~${formatEta(eta)}`);
      }
    }
    return parts.join(' · ');
  }

  function downloadItemHtml(entry, { page = false } = {}) {
    const active = entry.state === 'progressing';
    const paused = active && !!entry.paused;
    const cls = entry.state === 'done' ? 'done' : active ? (paused ? 'paused' : '') : 'failed';
    const iconName = entry.state === 'done' ? 'check' : active ? (paused ? 'pause' : 'file') : 'alert';
    const pct = downloadPercent(entry);
    return `<div class="dl-item ${cls}" data-dl-id="${esc(entry.id)}">
      <div class="dl-file-icon">${icon(iconName, 18)}</div>
      <div class="dl-info">
        <div class="dl-name" title="${esc(entry.filename)}">${esc(entry.filename)}</div>
        ${page && entry.savePath ? `<div class="dl-path" title="${esc(entry.savePath)}">${esc(entry.savePath)}</div>` : ''}
        <div class="dl-meta">${esc(downloadStatusText(entry))}</div>
        ${active ? `<div class="dl-bar"><div class="dl-bar-fill" style="width:${pct === null ? 10 : Math.max(3, pct)}%"></div></div>` : ''}
      </div>
      <div class="dl-actions">
        ${active && !paused ? `<button type="button" class="dl-act" data-dl-action="pause" data-id="${esc(entry.id)}" title="Пауза" aria-label="Пауза">${icon('pause', 15)}</button>` : ''}
        ${paused ? `<button type="button" class="dl-act" data-dl-action="resume" data-id="${esc(entry.id)}" title="${entry.canResume === false ? 'Докачка недоступна: сервер не поддерживает продолжение' : 'Продолжить загрузку'}" aria-label="Продолжить загрузку"${entry.canResume === false ? ' disabled' : ''}>${icon('play', 15)}</button>` : ''}
        ${entry.state === 'done' ? `<button type="button" class="dl-act" data-dl-action="open" data-id="${esc(entry.id)}" title="Открыть файл" aria-label="Открыть файл">${icon('external', 15)}</button>` : ''}
        ${active ? `<button type="button" class="dl-act danger" data-dl-action="cancel" data-id="${esc(entry.id)}" title="Отменить загрузку" aria-label="Отменить загрузку">${icon('x', 15)}</button>` : ''}
        ${entry.savePath ? `<button type="button" class="dl-act" data-dl-action="show" data-id="${esc(entry.id)}" title="Показать в папке" aria-label="Показать в папке">${icon('folder', 15)}</button>` : ''}
        ${page && !active ? `<button type="button" class="dl-act danger" data-dl-action="remove" data-id="${esc(entry.id)}" title="Убрать из списка" aria-label="Убрать из списка">${icon('trash', 15)}</button>` : ''}
      </div>
    </div>`;
  }

  async function handleDownloadAction(action, id) {
    const entry = downloads.find((d) => d.id === id);
    if (!entry) return;
    if (action === 'pause') { if (api.downloads && api.downloads.pause) api.downloads.pause(entry.id); return; }
    if (action === 'resume') { if (api.downloads && api.downloads.resume) api.downloads.resume(entry.id); return; }
    if (action === 'cancel') { api.downloads.cancel(entry.id); return; }
    if (action === 'remove') {
      downloads = downloads.filter((d) => d.id !== entry.id);
      scheduleSave();
      if (downloadsOpen) renderDownloadsPanel();
      if (downloadsPageOpen) renderDownloadsPage();
      updateDownloadIndicators();
      return;
    }
    if (action === 'open') {
      const res = await api.downloads.open(entry.savePath);
      if (res && res.ok === false) toast(res.error || 'Не удалось открыть файл', 'error', 'alert');
      return;
    }
    if (action === 'show') api.downloads.show(entry.savePath);
  }

  function renderDownloadsPanel() {
    if (!downloadsOpen) { el.downloadsPanel.hidden = true; return; }
    el.downloadsPanel.hidden = false;
    const folder = downloadsDirPath || downloadsDefaultDir || 'папка «Загрузки»';
    const listHtml = downloads.length
      ? `<div class="dl-list">${downloads.map((entry) => downloadItemHtml(entry)).join('')}</div>`
      : `<div class="dl-empty">
          <div class="dl-empty-art">${icon('download', 24)}</div>
          <div class="dl-empty-title">Пока ничего не скачивалось</div>
          <div class="dl-empty-text">Всё, что вы скачаете, появится здесь. Файлы сохраняются в: <span class="dl-empty-path" title="${esc(folder)}">${esc(folder)}</span></div>
        </div>`;
    el.downloadsPanel.innerHTML = `<div class="panel-head">
        <div class="panel-title">Загрузки <span class="count-pill">${downloads.length}</span></div>
        <div class="panel-head-actions">
          <button type="button" class="panel-icon-btn" data-dl-open-page title="Открыть страницу загрузок" aria-label="Страница загрузок">${icon('layers', 15)}</button>
          <button type="button" class="panel-icon-btn" data-dl-open-folder title="Открыть папку загрузок" aria-label="Открыть папку загрузок">${icon('folder', 15)}</button>
          <button type="button" class="panel-close" data-panel-close title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button>
        </div>
      </div>${listHtml}`;
  }

  function renderDownloadsPage() {
    if (!downloadsPageOpen) { el.downloadsPage.hidden = true; return; }
    el.downloadsPage.hidden = false;
    const folder = downloadsDirPath || downloadsDefaultDir || 'папка «Загрузки»';
    const active = downloads.filter((d) => d.state === 'progressing');
    const finished = downloads.filter((d) => d.state !== 'progressing');
    let listHtml = '';
    if (!downloads.length) {
      listHtml = `<div class="hist-empty page-empty"><div class="hist-empty-art">${icon('download', 24)}</div><div class="hist-empty-title">Пока ничего не скачивалось</div><div class="hist-empty-text">Здесь появится история загрузок: активные можно поставить на паузу и продолжить, а готовые — открыть или показать в папке. Файлы сохраняются в: <span class="dl-empty-path" title="${esc(folder)}">${esc(folder)}</span></div></div>`;
    } else {
      if (active.length) {
        listHtml += `<div class="bm-folder-title">${icon('download', 13)}<span>Сейчас скачивается</span><span class="bm-folder-count">${active.length}</span></div>`;
        listHtml += active.map((entry) => downloadItemHtml(entry, { page: true })).join('');
      }
      if (finished.length) {
        listHtml += `<div class="bm-folder-title">${icon('clock', 13)}<span>История</span><span class="bm-folder-count">${finished.length}</span></div>`;
        let lastDay = '';
        for (const entry of finished) {
          const ts = Number(entry.finishedAt || entry.startedAt) || Date.now();
          const day = historyDayKey(ts);
          if (day !== lastDay) { lastDay = day; listHtml += `<div class="hist-day">${esc(historyDayLabel(ts))}</div>`; }
          listHtml += downloadItemHtml(entry, { page: true });
        }
      }
    }
    el.downloadsPage.innerHTML = `<div class="page-head">
        <span class="page-head-icon">${icon('download', 20)}</span>
        <div class="page-title-wrap">
          <div class="page-title">Загрузки <span class="count-pill">${downloads.length}</span></div>
          <div class="page-subtitle">Файлы сохраняются в: ${esc(folder)}</div>
        </div>
        <div class="page-actions">
          <button type="button" class="btn small" data-dl-page-action="open-folder">${icon('folder', 14)}<span>Открыть папку</span></button>
          ${finished.length ? `<button type="button" class="btn small" data-dl-page-action="clear-finished" title="Убрать завершённые и прерванные загрузки из списка">${icon('trash', 14)}<span>Очистить историю</span></button>` : ''}
          <button type="button" class="panel-close" data-dl-page-action="close" title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button>
        </div>
      </div>
      <div class="page-list" data-dl-page-list>${listHtml}</div>`;
  }

  function openDownloadsPage() {
    closeVaultIfOpen();
    if (studioOpen) closeStudio();
    if (musicPanelOpen) toggleMusicPanel(false);
    if (historyState.open) toggleHistory(false);
    if (downloadsOpen) toggleDownloads(false);
    closeBookmarksPage();
    hideOmniboxPanel();
    closeTabMenu();
    downloadsPageOpen = true;
    renderDownloadsPage();
  }

  function closeDownloadsPage() {
    if (!downloadsPageOpen) return;
    downloadsPageOpen = false;
    el.downloadsPage.hidden = true;
  }

  function updateDownloadIndicators() {
    const active = downloads.some((d) => d.state === 'progressing');
    el.dlDot.hidden = !active;
    el.sidebarDlDot.hidden = !active;
  }

  function toggleDownloads(force) {
    const open = typeof force === 'boolean' ? force : !downloadsOpen;
    if (open) {
      closeVaultIfOpen();
      if (studioOpen) closeStudio();
      if (historyState.open) toggleHistory(false);
      if (musicPanelOpen) toggleMusicPanel(false);
      closeBookmarksPage();
      closeDownloadsPage();
      hideOmniboxPanel();
      closeTabMenu();
      downloadsOpen = true;
      renderDownloadsPanel();
    } else {
      downloadsOpen = false;
      el.downloadsPanel.hidden = true;
    }
  }

  function updateDownloadItemView(entry) {
    const root = downloadsPageOpen ? el.downloadsPage : (downloadsOpen ? el.downloadsPanel : null);
    if (!root) return;
    const item = $(`[data-dl-id="${entry.id}"]`, root);
    if (!item) { if (downloadsPageOpen) renderDownloadsPage(); else renderDownloadsPanel(); return; }
    const meta = $('.dl-meta', item);
    if (meta) meta.textContent = downloadStatusText(entry);
    const bar = $('.dl-bar-fill', item);
    if (bar) { const pct = downloadPercent(entry); bar.style.width = `${pct === null ? 12 : Math.max(3, pct)}%`; }
  }

  function handleDownloadStarted(data) {
    if (!data || !data.id) return;
    downloads.unshift({
      id: data.id, filename: data.filename || 'download', savePath: data.savePath || '',
      totalBytes: Number(data.totalBytes) || 0, receivedBytes: 0, state: 'progressing', url: data.url || '',
      paused: !!data.paused, canResume: data.canResume !== false,
      speed: 0, lastBytes: 0, lastTime: Date.now(), startedAt: Date.now(), finishedAt: 0,
    });
    if (downloads.length > 200) downloads.length = 200;
    scheduleSave();
    if (downloadsOpen) renderDownloadsPanel();
    if (downloadsPageOpen) renderDownloadsPage();
    updateDownloadIndicators();
    if (!downloadsOpen && !downloadsPageOpen) toast(`Загрузка началась: ${data.filename || 'файл'}`, 'info', 'download');
  }

  function handleDownloadProgress(data) {
    if (!data || !data.id) return;
    const entry = downloads.find((d) => d.id === data.id);
    if (!entry) return;
    const wasPaused = !!entry.paused;
    entry.receivedBytes = Number(data.receivedBytes) || 0;
    if (Number(data.totalBytes)) entry.totalBytes = Number(data.totalBytes);
    if (data.state) entry.state = data.state === 'progressing' ? 'progressing' : entry.state;
    if (typeof data.paused === 'boolean') entry.paused = data.paused;
    if (typeof data.canResume === 'boolean') entry.canResume = data.canResume;
    // Скорость считаем по приросту байт за время между событиями и слегка сглаживаем.
    const now = Date.now();
    if (entry.paused) {
      entry.speed = 0;
      entry.lastBytes = entry.receivedBytes;
      entry.lastTime = now;
    } else {
      if (!entry.lastTime) { entry.lastTime = now - 1; entry.lastBytes = Math.min(entry.receivedBytes, entry.lastBytes || 0); }
      const dt = (now - entry.lastTime) / 1000;
      if (dt >= 0.2) {
        const deltaBytes = Math.max(0, entry.receivedBytes - (entry.lastBytes || 0));
        const instant = deltaBytes / dt;
        entry.speed = entry.speed ? entry.speed * 0.55 + instant * 0.45 : instant;
        entry.lastBytes = entry.receivedBytes;
        entry.lastTime = now;
      }
    }
    updateDownloadIndicators();
    scheduleSave();
    if (!downloadsOpen && !downloadsPageOpen) return;
    // Пауза/продолжение меняют набор кнопок (пауза ↔ продолжить) — перерисовываем список целиком.
    if (wasPaused !== !!entry.paused) {
      if (downloadsPageOpen) renderDownloadsPage(); else renderDownloadsPanel();
      return;
    }
    cancelAnimationFrame(downloadsRaf);
    downloadsRaf = requestAnimationFrame(() => updateDownloadItemView(entry));
  }

  function handleDownloadDone(data) {
    if (!data || !data.id) return;
    const entry = downloads.find((d) => d.id === data.id);
    if (!entry) return;
    entry.receivedBytes = Number(data.receivedBytes) || entry.receivedBytes;
    if (Number(data.totalBytes)) entry.totalBytes = Number(data.totalBytes);
    entry.state = data.state === 'completed' ? 'done' : data.state === 'cancelled' ? 'cancelled' : 'failed';
    entry.paused = false;
    entry.speed = 0;
    entry.finishedAt = Date.now();
    scheduleSave();
    if (downloadsOpen) renderDownloadsPanel();
    if (downloadsPageOpen) renderDownloadsPage();
    updateDownloadIndicators();
    if (entry.state === 'done') toast(`Скачано: ${entry.filename}`, 'success', 'check');
    else if (entry.state === 'cancelled') toast(`Загрузка отменена: ${entry.filename}`, 'warn', 'x');
    else toast(`Не удалось скачать: ${entry.filename}`, 'error', 'alert');
  }

  /* ------------------------------------------------------------------ */
  /*  История посещений                                                  */
  /* ------------------------------------------------------------------ */

  const historyPad = (n) => String(n).padStart(2, '0');

  function historyDayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${historyPad(d.getMonth() + 1)}-${historyPad(d.getDate())}`;
  }

  function historyDayLabel(ts) {
    const d = new Date(ts);
    const now = new Date();
    const startOfDay = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((startOfDay(now) - startOfDay(d)) / 86400000);
    if (diff === 0) return 'Сегодня';
    if (diff === 1) return 'Вчера';
    const sameYear = d.getFullYear() === now.getFullYear();
    try {
      return d.toLocaleDateString('ru-RU', sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
    } catch {
      return d.toLocaleDateString();
    }
  }

  function historyTime(ts) {
    const d = new Date(ts);
    return `${historyPad(d.getHours())}:${historyPad(d.getMinutes())}`;
  }

  function filteredHistory() {
    const q = historyState.query.trim().toLowerCase();
    if (!q) return state.history;
    return state.history.filter((h) => String(h.title || '').toLowerCase().includes(q) || String(h.url || '').toLowerCase().includes(q));
  }

  function renderHistoryResults() {
    const results = $('.hist-results', el.historyPanel);
    if (!results) return;
    if (IS_PRIVATE) {
      results.innerHTML = `<div class="hist-empty"><div class="hist-empty-art">${icon('incognito', 24)}</div><div class="hist-empty-title">В приватном окне история не ведётся</div><div class="hist-empty-text">Посещённые здесь страницы не сохраняются ни на диске, ни в памяти.</div></div>`;
      return;
    }
    const items = filteredHistory();
    if (!items.length) {
      const q = historyState.query.trim();
      results.innerHTML = `<div class="hist-empty"><div class="hist-empty-art">${icon(q ? 'search' : 'history', 24)}</div><div class="hist-empty-title">${q ? 'Ничего не найдено' : 'История пока пуста'}</div><div class="hist-empty-text">${q ? `По запросу «${esc(q)}» записей нет.` : 'Открывайте сайты — здесь появится список посещённых страниц с поиском по названию и адресу.'}</div></div>`;
      return;
    }
    let html = '';
    let currentDay = '';
    for (const item of items) {
      const day = historyDayKey(item.visitedAt);
      if (day !== currentDay) {
        currentDay = day;
        html += `<div class="hist-day">${esc(historyDayLabel(item.visitedAt))}</div>`;
      }
      const title = item.title || hostOf(item.url);
      const fav = faviconHtml({ favicon: item.favicon, url: item.url }, false, 16);
      html += `<div class="hist-item" data-history-url="${esc(item.url)}" data-history-ts="${Number(item.visitedAt) || 0}">
        <button type="button" class="hist-main" data-hist-action="open" title="Открыть ${esc(title)}">
          <span class="hist-fav">${fav}</span>
          <span class="hist-text"><span class="hist-title">${esc(title)}</span><span class="hist-url">${esc(displayUrl(item.url))}</span></span>
          <span class="hist-time">${esc(historyTime(item.visitedAt))}</span>
        </button>
        <span class="hist-actions">
          <button type="button" class="hist-act" data-hist-action="newtab" title="Открыть в новой вкладке" aria-label="Открыть в новой вкладке">${icon('external', 14)}</button>
          <button type="button" class="hist-act danger" data-hist-action="remove" title="Удалить из истории" aria-label="Удалить из истории">${icon('x', 14)}</button>
        </span>
      </div>`;
    }
    results.innerHTML = html;
  }

  function renderHistoryPanel() {
    if (!historyState.open) { el.historyPanel.hidden = true; return; }
    el.historyPanel.hidden = false;
    const total = state.history.length;
    el.historyPanel.innerHTML = `<div class="panel-head">
        <div class="panel-title">История${!IS_PRIVATE ? ` <span class="count-pill">${total}</span>` : ''}</div>
        <div class="panel-head-actions">
          ${!IS_PRIVATE ? `<button type="button" class="panel-icon-btn" data-hist-action="import" title="Импортировать историю из другого браузера (CSV, JSON)" aria-label="Импортировать историю">${icon('upload', 15)}</button>` : ''}
          ${!IS_PRIVATE && total ? `<button type="button" class="panel-icon-btn danger" data-hist-action="clear" title="Очистить историю" aria-label="Очистить историю">${icon('trash', 15)}</button>` : ''}
          <button type="button" class="panel-close" data-hist-action="close" title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button>
        </div>
      </div>
      ${IS_PRIVATE ? '' : `<div class="hist-search-wrap">
        <span class="hist-search-icon">${icon('search', 15)}</span>
        <input id="hist-search" class="hist-search" type="text" placeholder="Поиск по истории" spellcheck="false" autocomplete="off" value="${esc(historyState.query)}" aria-label="Поиск по истории">
        <button type="button" class="hist-search-clear" data-hist-action="clear-query" title="Очистить поиск" aria-label="Очистить поиск"${historyState.query ? '' : ' hidden'}>${icon('x', 13)}</button>
      </div>`}
      <div class="hist-results"></div>`;
    renderHistoryResults();
  }

  function toggleHistory(force) {
    const open = typeof force === 'boolean' ? force : !historyState.open;
    if (open) {
      closeVaultIfOpen();
      if (studioOpen) closeStudio();
      if (musicPanelOpen) toggleMusicPanel(false);
      if (downloadsOpen) toggleDownloads(false);
      closeBookmarksPage();
      closeDownloadsPage();
      if (readingListState.open) toggleReadingPanel(false);
      hideOmniboxPanel();
      closeTabMenu();
      historyState.open = true;
      historyState.query = '';
      renderHistoryPanel();
      const search = $('#hist-search', el.historyPanel);
      if (search) { try { search.focus(); } catch { /* ignore */ } }
    } else {
      historyState.open = false;
      el.historyPanel.hidden = true;
    }
  }

  function removeHistoryEntry(url, ts) {
    const before = state.history.length;
    state.history = state.history.filter((h) => !(h.url === url && (Number(h.visitedAt) || 0) === ts));
    if (state.history.length === before) return;
    hideOmniboxPanel();
    scheduleSave();
    if (historyState.open) {
      renderHistoryPanel();
      const search = $('#hist-search', el.historyPanel);
      if (search) { try { search.focus(); } catch { /* ignore */ } }
    }
  }

  function onHistoryPanelClick(event) {
    const actionEl = event.target.closest('[data-hist-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.histAction;
    if (action === 'close') { toggleHistory(false); return; }
    if (action === 'clear-query') {
      historyState.query = '';
      renderHistoryPanel();
      const search = $('#hist-search', el.historyPanel);
      if (search) search.focus();
      return;
    }
    if (action === 'clear') { clearHistory(); return; }
    if (action === 'import') { importHistoryFromFile(); return; }
    const itemEl = actionEl.closest('.hist-item');
    if (!itemEl) return;
    const url = itemEl.dataset.historyUrl;
    const ts = Number(itemEl.dataset.historyTs) || 0;
    if (action === 'remove') { removeHistoryEntry(url, ts); return; }
    if (action === 'open' || action === 'newtab') {
      const inNew = action === 'newtab' || event.ctrlKey || event.metaKey;
      toggleHistory(false);
      if (inNew) newTab({ url, focusWeb: true });
      else navigateActive(url, { focus: true });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Режим чтения и список для чтения                                   */
  /* ------------------------------------------------------------------ */

  function readerPrefs() {
    const r = state.settings.reader || {};
    return normalizeReaderSettings(r);
  }

  function updateReaderButton() {
    if (!el.btnReader) return;
    const tab = activeTab();
    const show = !!(tab && tab.webview && tab.url && /^https?:\/\//i.test(tab.url));
    el.btnReader.hidden = !show;
    const active = !!(tab && tab.readerState && tab.readerState.active);
    el.btnReader.classList.toggle('active', active);
    el.btnReader.setAttribute('aria-pressed', String(active));
    el.btnReader.setAttribute('aria-busy', String(!!(tab && tab.readerPending)));
    const label = active ? 'Выйти из режима чтения (F9)' : 'Режим чтения (F9)';
    el.btnReader.title = label;
    el.btnReader.setAttribute('aria-label', label);
  }

  function requestReaderExtract(tab, purpose = 'reader') {
    if (!tab || !tab.webview || !tab.ready) {
      if (purpose === 'reader') toast('Откройте страницу, чтобы включить режим чтения', 'info', 'book');
      else toast('Откройте страницу, чтобы добавить её в список для чтения', 'info', 'bookmark-plus');
      return;
    }
    if (!/^https?:\/\//i.test(tab.url || '')) {
      toast(purpose === 'reader' ? 'Режим чтения доступен только для веб-страниц' : 'В список для чтения можно добавить только веб-страницу', 'info', 'book');
      return;
    }
    if (tab.readerPending) return;
    tab.readerPending = true;
    if (activeTabId === tab.id) updateReaderButton();
    try { tab.webview.send('lume:reader', { action: 'extract', purpose }); }
    catch { tab.readerPending = false; if (activeTabId === tab.id) updateReaderButton(); return; }
    setTimeout(() => {
      if (tab.readerPending) {
        tab.readerPending = false;
        if (activeTabId === tab.id) updateReaderButton();
      }
    }, 6000);
  }

  function toggleReaderMode() {
    const tab = activeTab();
    if (!tab) return;
    if (tab.readerState && tab.readerState.active) { closeReaderMode(); return; }
    requestReaderExtract(tab, 'reader');
  }

  function closeReaderMode() {
    const tab = activeTab();
    if (tab) { tab.readerState = null; tab.readerPending = false; }
    readerViewKey = '';
    if (el.readerPage) { el.readerPage.hidden = true; el.readerPage.innerHTML = ''; }
    updateReaderButton();
    if (tab && tab.webview && tab.ready) { try { tab.webview.focus(); } catch { /* ignore */ } }
  }

  function handleReaderData(tab, payload) {
    if (!tab || !payload || typeof payload !== 'object') return;
    if (payload.purpose === 'save') {
      if (!payload.ok) { toast(payload.error || 'Не удалось сохранить страницу в список для чтения', 'error', 'alert'); return; }
      addToReadingList(payload);
      return;
    }
    tab.readerPending = false;
    if (!payload.ok) {
      if (activeTabId === tab.id) {
        updateReaderButton();
        toast(payload.error || 'Не удалось выделить статью на этой странице', 'warn', 'book');
      }
      return;
    }
    tab.readerState = {
      active: true,
      url: String(payload.url || tab.url || ''),
      title: String(payload.title || tabTitle(tab) || 'Статья'),
      byline: String(payload.byline || ''),
      site: String(payload.site || hostOf(tab.url || '')),
      excerpt: String(payload.excerpt || ''),
      contentHtml: String(payload.contentHtml || ''),
      wordCount: Number(payload.wordCount) || 0,
      minutes: Number(payload.minutes) || 1,
      favicon: isSafeFavicon(tab.favicon) ? tab.favicon : '',
    };
    if (activeTabId === tab.id) { readerViewKey = ''; renderReaderPage(); }
    updateReaderButton();
  }

  function renderReaderPage({ force = false } = {}) {
    if (!el.readerPage) return;
    const tab = activeTab();
    const st = tab && tab.readerState && tab.readerState.active ? tab.readerState : null;
    if (!st) {
      el.readerPage.hidden = true;
      if (readerViewKey) el.readerPage.innerHTML = '';
      readerViewKey = '';
      return;
    }
    const prefs = readerPrefs();
    const key = `${tab.id}|${st.url}|${prefs.theme}|${prefs.fontSize}|${st.title}`;
    if (!force && key === readerViewKey) { el.readerPage.hidden = false; return; }
    readerViewKey = key;
    const prevScroll = $('.reader-scroll', el.readerPage)?.scrollTop || 0;
    const themeLabel = prefs.theme === 'light' ? 'Светлая' : prefs.theme === 'dark' ? 'Тёмная' : 'Сепия';
    const site = st.site || hostOf(st.url);
    const title = st.title || tabTitle(tab);
    const meta = [];
    if (st.byline) meta.push(`<span>${esc(st.byline)}</span>`);
    meta.push(`<span>${esc(site)}</span>`);
    if (st.minutes) meta.push(`<span>${esc(readingMinutesLabel(st.minutes))} чтения</span>`);
    el.readerPage.dataset.readerTheme = prefs.theme;
    el.readerPage.innerHTML = `
      <div class="reader-bar">
        <button type="button" class="reader-bar-btn" data-reader-action="close" title="Вернуться к странице (Esc)">${icon('arrow-left', 15)}<span>К странице</span></button>
        <span class="reader-bar-site">${faviconHtml({ favicon: st.favicon, url: st.url, title }, false, 16)}<span>${esc(title)}</span></span>
        <span class="reader-bar-spacer"></span>
        <button type="button" class="reader-bar-btn" data-reader-action="font-dec" title="Меньше шрифт" aria-label="Меньше шрифт">A−</button>
        <button type="button" class="reader-bar-btn" data-reader-action="font-inc" title="Больше шрифт" aria-label="Больше шрифт">A+</button>
        <button type="button" class="reader-bar-btn" data-reader-action="theme" title="Сменить тему читалки">${icon(prefs.theme === 'dark' ? 'moon' : 'sun', 14)}<span>${esc(themeLabel)}</span></button>
        <button type="button" class="reader-bar-btn primary" data-reader-action="save" title="Сохранить статью в список для чтения">${icon('bookmark-plus', 14)}<span>В список для чтения</span></button>
      </div>
      <div class="reader-scroll">
        <article class="reader-article" data-reader-theme="${esc(prefs.theme)}" style="--reader-size:${prefs.fontSize}px">
          <h1 class="reader-title">${esc(title)}</h1>
          <div class="reader-meta">${meta.join('')}</div>
          <div class="reader-content" id="reader-content">${st.contentHtml}</div>
          <div class="reader-end">Конец статьи · ${esc(site)}</div>
        </article>
      </div>`;
    el.readerPage.hidden = false;
    const scrollEl = $('.reader-scroll', el.readerPage);
    if (scrollEl) scrollEl.scrollTop = prevScroll;
  }

  function onReaderPageClick(event) {
    const link = event.target.closest('a[href]');
    if (link && el.readerPage.contains(link)) {
      const href = link.getAttribute('href') || '';
      if (/^https?:\/\//i.test(href)) {
        event.preventDefault();
        if (href !== (activeTab()?.readerState?.url || '')) newTab({ url: href, focusWeb: true });
      }
      return;
    }
    const actionEl = event.target.closest('[data-reader-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.readerAction;
    const tab = activeTab();
    const st = tab && tab.readerState;
    if (action === 'close') { closeReaderMode(); return; }
    if (action === 'save') {
      if (st && st.active) addToReadingList(st);
      return;
    }
    const prefs = normalizeReaderSettings(state.settings.reader);
    if (action === 'font-dec' || action === 'font-inc') {
      prefs.fontSize = clamp(prefs.fontSize + (action === 'font-inc' ? 1 : -1), 16, 26);
    } else if (action === 'theme') {
      prefs.theme = prefs.theme === 'sepia' ? 'light' : prefs.theme === 'light' ? 'dark' : 'sepia';
    } else return;
    state.settings.reader = prefs;
    scheduleSave();
    renderReaderPage();
    if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
  }

  function addToReadingList(article) {
    const url = String((article && article.url) || '').trim();
    if (!/^https?:\/\//i.test(url)) return;
    const now = Date.now();
    const title = String(article.title || hostOf(url)).replace(/\s+/g, ' ').trim().slice(0, 300) || hostOf(url);
    const excerpt = String(article.excerpt || '').replace(/\s+/g, ' ').trim().slice(0, 400);
    const site = String(article.site || '').trim().slice(0, 120) || hostOf(url);
    const favicon = isSafeFavicon(article.favicon) ? article.favicon : '';
    const minutes = clamp(Math.round(Number(article.minutes) || 0), 0, 600);
    const existing = state.readingList.find((item) => item.url === url);
    if (existing) {
      Object.assign(existing, { title, excerpt: excerpt || existing.excerpt, site, favicon: favicon || existing.favicon, minutes: minutes || existing.minutes, addedAt: now });
      toast('Статья обновлена в списке для чтения', 'success', 'bookmark-plus');
    } else {
      state.readingList.unshift({ id: uid('rl'), url, title, excerpt, site, favicon, minutes, addedAt: now });
      if (state.readingList.length > 200) state.readingList.length = 200;
      toast('Добавлено в список для чтения', 'success', 'bookmark-plus');
    }
    scheduleSave();
    if (readingListState.open) renderReadingPanel();
  }

  function removeReadingListItem(id) {
    const before = state.readingList.length;
    state.readingList = state.readingList.filter((item) => item.id !== id);
    if (state.readingList.length === before) return;
    scheduleSave();
    if (readingListState.open) renderReadingPanel();
    toast('Удалено из списка для чтения', 'info', 'trash');
  }

  function clearReadingList() {
    if (!state.readingList.length) return;
    openConfirmModal({
      iconName: 'bookmark-plus',
      title: 'Очистить список для чтения?',
      sub: 'Сохранённые статьи удалятся из списка',
      text: 'Сами страницы в интернете останутся на месте — Lume просто забудет сохранённые статьи. Это действие нельзя отменить.',
      confirmLabel: 'Очистить список',
      danger: true,
      onConfirm: () => {
        state.readingList = [];
        scheduleSave();
        if (readingListState.open) renderReadingPanel();
        toast('Список для чтения очищен', 'success', 'check');
      },
    });
  }

  function renderReadingPanel() {
    if (!el.readingPanel) return;
    if (!readingListState.open) { el.readingPanel.hidden = true; el.readingPanel.innerHTML = ''; return; }
    el.readingPanel.hidden = false;
    const total = state.readingList.length;
    el.readingPanel.innerHTML = `<div class="panel-head">
        <div class="panel-title">Список для чтения${total ? ` <span class="count-pill">${total}</span>` : ''}</div>
        <div class="panel-head-actions">
          ${total ? `<button type="button" class="panel-icon-btn danger" data-rl-action="clear" title="Очистить список" aria-label="Очистить список">${icon('trash', 15)}</button>` : ''}
          <button type="button" class="panel-close" data-rl-action="close" title="Закрыть" aria-label="Закрыть">${icon('x', 15)}</button>
        </div>
      </div>
      <div class="hist-results rl-results"></div>`;
    const results = $('.hist-results', el.readingPanel);
    if (!results) return;
    if (!total) {
      results.innerHTML = `<div class="hist-empty"><div class="hist-empty-art">${icon('bookmark-plus', 24)}</div><div class="hist-empty-title">Список для чтения пуст</div><div class="hist-empty-text">Откройте статью и нажмите книгу на панели (или F9), затем «В список для чтения» — сохранённые статьи появятся здесь и откроются в читалке одним кликом.</div></div>`;
      return;
    }
    results.innerHTML = state.readingList.map((item) => {
      const fav = faviconHtml({ favicon: item.favicon, url: item.url, title: item.title }, false, 16);
      const min = item.minutes ? `<span class="rl-min">${esc(readingMinutesLabel(item.minutes))}</span>` : '';
      return `<div class="hist-item rl-item" data-rl-id="${esc(item.id)}">
        <button type="button" class="hist-main rl-main" data-rl-action="read" title="Читать в режиме чтения">
          <span class="hist-fav">${fav}</span>
          <span class="hist-text">
            <span class="hist-title rl-title">${esc(item.title)}</span>
            <span class="hist-url rl-site"><span>${esc(item.site || hostOf(item.url))}</span>${min}</span>
            ${item.excerpt ? `<span class="rl-excerpt">${esc(item.excerpt)}</span>` : ''}
          </span>
        </button>
        <span class="hist-actions">
          <button type="button" class="hist-act" data-rl-action="open" title="Открыть страницу в новой вкладке" aria-label="Открыть страницу в новой вкладке">${icon('external', 14)}</button>
          <button type="button" class="hist-act danger" data-rl-action="remove" title="Удалить из списка для чтения" aria-label="Удалить из списка для чтения">${icon('x', 14)}</button>
        </span>
      </div>`;
    }).join('');
  }

  function toggleReadingPanel(force) {
    const open = typeof force === 'boolean' ? force : !readingListState.open;
    if (open) {
      closeVaultIfOpen();
      if (studioOpen) closeStudio();
      if (musicPanelOpen) toggleMusicPanel(false);
      if (downloadsOpen) toggleDownloads(false);
      if (historyState.open) toggleHistory(false);
      closeBookmarksPage();
      closeDownloadsPage();
      hideOmniboxPanel();
      closeTabMenu();
      readingListState.open = true;
      renderReadingPanel();
      if (el.btnReading) el.btnReading.classList.add('active');
      if (el.sidebarReading) el.sidebarReading.classList.add('active');
    } else {
      readingListState.open = false;
      if (el.readingPanel) { el.readingPanel.hidden = true; el.readingPanel.innerHTML = ''; }
      if (el.btnReading) el.btnReading.classList.remove('active');
      if (el.sidebarReading) el.sidebarReading.classList.remove('active');
    }
  }

  function openReadingItem(id, mode) {
    const item = state.readingList.find((entry) => entry.id === id);
    if (!item) return;
    toggleReadingPanel(false);
    const current = activeTab();
    if (current && !current.url) {
      if (mode === 'read') current.autoReader = true;
      navigateTab(current, item.url, { focus: true });
      return;
    }
    const tab = newTab({ url: item.url, focusWeb: true });
    if (mode === 'read' && tab) tab.autoReader = true;
  }

  function onReadingPanelClick(event) {
    const actionEl = event.target.closest('[data-rl-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.rlAction;
    if (action === 'close') { toggleReadingPanel(false); return; }
    if (action === 'clear') { clearReadingList(); return; }
    const itemEl = actionEl.closest('.rl-item');
    if (!itemEl) return;
    const id = itemEl.dataset.rlId;
    if (action === 'remove') { removeReadingListItem(id); return; }
    if (action === 'read' || action === 'open') openReadingItem(id, action === 'read' ? 'read' : 'open');
  }

  function saveActiveToReadingList() {
    const tab = activeTab();
    if (!tab) return;
    if (tab.readerState && tab.readerState.active) { addToReadingList(tab.readerState); return; }
    requestReaderExtract(tab, 'save');
  }

  /* ------------------------------------------------------------------ */
  /*  Встроенный переводчик: страница целиком и выделенный текст         */
  /* ------------------------------------------------------------------ */

  let translateSeq = 0;

  function updateTranslateButton() {
    if (!el.btnTranslate) return;
    const tab = activeTab();
    const prefs = translatePrefs();
    const show = !!(prefs.showButton && tab && tab.webview && tab.url && /^https?:\/\//i.test(tab.url));
    el.btnTranslate.hidden = !show;
    const active = !!(tab && tab.translateState && tab.translateState.active);
    el.btnTranslate.classList.toggle('active', active);
    el.btnTranslate.setAttribute('aria-pressed', String(active));
    el.btnTranslate.setAttribute('aria-busy', String(!!(tab && tab.translatePending)));
    const label = active ? 'Показать оригинал страницы' : `Перевести страницу на ${translateLangName(prefs.targetLang)}`;
    el.btnTranslate.title = label;
    el.btnTranslate.setAttribute('aria-label', label);
  }

  function renderTranslateBar() {
    if (!el.translateBar) return;
    const tab = activeTab();
    const st = tab && tab.translateState && tab.translateState.active ? tab.translateState : null;
    const show = !!(st && tab.webview && tab.url && /^https?:\/\//i.test(tab.url));
    el.translateBar.hidden = !show;
    if (!show) {
      if (el.translateBar.dataset.key) { el.translateBar.dataset.key = ''; el.translateBar.innerHTML = ''; }
      return;
    }
    const key = `${tab.id}|${st.lang}|${st.count}|${st.nodes}|${st.detected || ''}`;
    if (el.translateBar.dataset.key === key) return;
    el.translateBar.dataset.key = key;
    const parts = [`Переведено: ${esc(translateLangName(st.lang))}`];
    if (st.count) parts.push(`${Number(st.count).toLocaleString('ru-RU')} фрагм.`);
    if (st.detected && st.detected.split('-')[0] !== String(st.lang).split('-')[0]) parts.push(`исходный: ${esc(translateLangName(st.detected))}`);
    el.translateBar.innerHTML = `<span class="translate-bar-icon">${icon('languages', 15)}</span><span class="translate-bar-text">${parts.join(' · ')}</span><span class="translate-bar-spacer"></span><button type="button" class="translate-bar-btn" data-translate-action="restore" title="Вернуть исходный текст страницы">Оригинал</button><button type="button" class="translate-bar-btn icon" data-translate-action="close" title="Скрыть панель и показать оригинал" aria-label="Показать оригинал">${icon('x', 14)}</button>`;
  }

  function hideTranslatePopup() {
    if (!el.translatePopup) return;
    el.translatePopup.hidden = true;
    el.translatePopup.dataset.key = '';
    el.translatePopup.innerHTML = '';
  }

  function renderTranslatePopup(state) {
    if (!el.translatePopup) return;
    if (!state) { hideTranslatePopup(); return; }
    const target = translatePrefs().targetLang;
    el.translatePopup.hidden = false;
    const key = JSON.stringify(state);
    if (el.translatePopup.dataset.key === key) return;
    el.translatePopup.dataset.key = key;
    const closeBtn = `<button type="button" class="translate-popup-close" data-translate-action="close" title="Закрыть (Esc)" aria-label="Закрыть">${icon('x', 14)}</button>`;
    if (state.loading) {
      el.translatePopup.innerHTML = `<div class="translate-popup-head"><span class="translate-popup-title">${icon('languages', 15)}<span>Перевод на ${esc(translateLangName(target))}</span></span>${closeBtn}</div><div class="translate-popup-loading"><span class="translate-popup-spinner" aria-hidden="true"></span>Перевод…</div><div class="translate-popup-original">${esc(state.original || '')}</div>`;
      return;
    }
    if (state.error) {
      el.translatePopup.innerHTML = `<div class="translate-popup-head"><span class="translate-popup-title">${icon('languages', 15)}<span>Перевод</span></span>${closeBtn}</div><div class="translate-popup-error">${esc(state.error)}</div><div class="translate-popup-original">${esc(state.original || '')}</div>`;
      return;
    }
    const to = state.to || target;
    const detected = String(state.detected || '');
    const fromLabel = detected && detected.split('-')[0] !== String(to).split('-')[0] ? `${esc(translateLangName(detected))} → ` : '';
    el.translatePopup.innerHTML = `<div class="translate-popup-head"><span class="translate-popup-title">${icon('languages', 15)}<span>${fromLabel}${esc(translateLangName(to))}</span></span><span class="translate-popup-actions"><button type="button" class="btn small" data-translate-action="copy">${icon('copy', 13)}<span>Копировать</span></button>${closeBtn}</span></div><div class="translate-popup-translation" data-translate-translation>${esc(state.translation || '')}</div><div class="translate-popup-original">${esc(state.original || '')}</div>`;
  }

  function showTranslatePopup(state) {
    renderTranslatePopup(state);
  }

  function requestTranslatePage(tab) {
    tab = tab || activeTab();
    if (!tab || !tab.webview || !tab.ready) { toast('Откройте страницу, чтобы перевести её', 'info', 'languages'); return; }
    if (!/^https?:\/\//i.test(tab.url || '')) { toast('Перевод доступен только для веб-страниц', 'info', 'languages'); return; }
    if (tab.translatePending) return;
    const id = (translateSeq += 1);
    tab.translatePending = true;
    tab.translateRequestId = id;
    if (activeTabId === tab.id) updateTranslateButton();
    try { tab.webview.send('lume:translate', { action: 'collect', id }); }
    catch { tab.translatePending = false; if (activeTabId === tab.id) updateTranslateButton(); return; }
    setTimeout(() => {
      if (tab.translatePending && tab.translateRequestId === id) {
        tab.translatePending = false;
        if (activeTabId === tab.id) updateTranslateButton();
      }
    }, 15000);
  }

  function restoreTranslatePage(tab) {
    tab = tab || activeTab();
    if (!tab) return false;
    const wasActive = !!(tab.translateState && tab.translateState.active);
    tab.translateState = null;
    tab.translatePending = false;
    tab.translateRequestId = 0;
    try { if (tab.webview) tab.webview.send('lume:translate', { action: 'restore', id: (translateSeq += 1) }); } catch { /* ignore */ }
    if (activeTabId === tab.id) { renderTranslateBar(); updateTranslateButton(); }
    return wasActive;
  }

  function togglePageTranslation() {
    const tab = activeTab();
    if (!tab) return;
    if (tab.translateState && tab.translateState.active) {
      restoreTranslatePage(tab);
      toast('Показан оригинал страницы', 'info', 'languages');
      return;
    }
    requestTranslatePage(tab);
  }

  async function handleTranslatePage(tab, payload) {
    if (!tab || !payload || typeof payload !== 'object') return;
    const phase = payload.phase;
    if (phase === 'collected') {
      if (tab.translateRequestId !== payload.id) return;
      const prefs = translatePrefs();
      const to = prefs.targetLang;
      const lang = String(payload.lang || '').toLowerCase();
      if (lang && lang.split(/[-_]/)[0] === to.split('-')[0]) {
        tab.translatePending = false;
        if (activeTabId === tab.id) updateTranslateButton();
        toast(`Страница уже на языке «${translateLangName(to)}»`, 'info', 'languages');
        return;
      }
      const texts = Array.isArray(payload.texts) ? payload.texts : [];
      if (!texts.length) {
        tab.translatePending = false;
        if (activeTabId === tab.id) updateTranslateButton();
        toast('На странице не найден текст для перевода', 'info', 'languages');
        return;
      }
      let result;
      try { result = await api.translate.text({ texts, to }); }
      catch (error) { result = { ok: false, error: (error && error.message) || 'Не удалось перевести страницу' }; }
      if (tab.translateRequestId !== payload.id || !tab.webview) return;
      if (!result || !result.ok) {
        tab.translatePending = false;
        if (activeTabId === tab.id) updateTranslateButton();
        toast((result && result.error) || 'Не удалось перевести страницу', 'error', 'languages');
        return;
      }
      try { tab.webview.send('lume:translate', { action: 'apply', id: payload.id, translations: result.translations || [] }); }
      catch {
        tab.translatePending = false;
        if (activeTabId === tab.id) updateTranslateButton();
        toast('Не удалось применить перевод к странице', 'error', 'languages');
      }
      return;
    }
    if (phase === 'applied') {
      if (tab.translateRequestId !== payload.id) return;
      tab.translatePending = false;
      if (!payload.ok) {
        if (activeTabId === tab.id) updateTranslateButton();
        toast(payload.error || 'Не удалось перевести страницу', 'error', 'languages');
        return;
      }
      const to = translatePrefs().targetLang;
      tab.translateState = { active: true, lang: to, detected: '', count: Number(payload.translated) || 0, nodes: Number(payload.nodes) || 0 };
      if (activeTabId === tab.id) { renderTranslateBar(); updateTranslateButton(); }
      return;
    }
    if (phase === 'restored') {
      tab.translatePending = false;
      if (activeTabId === tab.id) { renderTranslateBar(); updateTranslateButton(); }
      return;
    }
    if (phase === 'error') {
      tab.translatePending = false;
      if (activeTabId === tab.id) updateTranslateButton();
      toast(payload.error || 'Не удалось перевести страницу', 'error', 'languages');
    }
  }

  async function translateSelection() {
    const tab = activeTab();
    if (!tab || !tab.webview || !tab.ready || !/^https?:\/\//i.test(tab.url || '')) { toast('Откройте страницу и выделите текст', 'info', 'languages'); return; }
    let text = '';
    try { text = String(await tab.webview.executeJavaScript('(function(){var s=window.getSelection&&window.getSelection();return s?s.toString():"";})()', false) || '').trim(); }
    catch { text = ''; }
    if (!text) { toast('Выделите текст на странице, чтобы перевести', 'info', 'languages'); return; }
    text = text.slice(0, 6000);
    const to = translatePrefs().targetLang;
    showTranslatePopup({ loading: true, original: text });
    let result;
    try { result = await api.translate.text({ texts: [text], to }); }
    catch (error) { result = { ok: false, error: (error && error.message) || 'Не удалось перевести текст' }; }
    if (!result || !result.ok) { showTranslatePopup({ error: (result && result.error) || 'Не удалось перевести текст', original: text }); return; }
    const translation = result.translations && result.translations[0] ? String(result.translations[0]) : '';
    if (!translation.trim()) { showTranslatePopup({ error: 'Сервис перевода вернул пустой ответ', original: text }); return; }
    showTranslatePopup({ original: text, translation, detected: result.detected || '', to });
  }

  async function copyTextToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(text); return true; }
    } catch { /* запасной путь ниже */ }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch { return false; }
  }

  function onTranslateUiClick(event) {
    const btn = event.target && event.target.closest ? event.target.closest('[data-translate-action]') : null;
    if (!btn) return;
    const action = btn.dataset.translateAction;
    if (action === 'restore' || action === 'close') {
      const tab = activeTab();
      if (tab && tab.translateState && tab.translateState.active) restoreTranslatePage(tab);
      else { renderTranslateBar(); updateTranslateButton(); }
      return;
    }
    if (action === 'copy') {
      const node = el.translatePopup ? $('[data-translate-translation]', el.translatePopup) : null;
      const text = node ? node.textContent || '' : '';
      if (!text) return;
      copyTextToClipboard(text).then((ok) => { if (ok) toast('Перевод скопирован', 'success', 'copy'); else toast('Не удалось скопировать текст', 'error', 'alert'); });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Музыка: плееры в боковой панели и выезжающая панель                */
  /* ------------------------------------------------------------------ */

  const MUSIC_CUSTOM_COLORS = ['#8b5cf6', '#ec4899', '#22c55e', '#f97316', '#38bdf8', '#eab308', '#ef4444', '#14b8a6'];

  const pluralRu = (n, one, few, many) => {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  };

  function radioExtension() {
    if (IS_PRIVATE) return null;
    return extensionsState.items.find((ext) => ext.builtinId === 'lume-radio' && ext.enabled && ext.loaded) || null;
  }

  function enabledMusicPlayers() {
    const s = state.settings.music;
    const players = MUSIC_PLAYERS
      .filter((p) => s.players && s.players[p.id])
      .map((p) => ({
        id: p.id, name: p.name, url: p.url, emoji: p.emoji, color: p.color,
        hosts: p.hosts, paths: p.paths || null, custom: false, sub: hostOf(p.url),
      }));
    const custom = (s.custom || []).map((p) => ({
      id: p.id, name: p.name, url: p.url, emoji: p.emoji,
      color: MUSIC_CUSTOM_COLORS[hashHue(p.id) % MUSIC_CUSTOM_COLORS.length],
      hosts: [hostOf(p.url)], paths: null, custom: true, sub: 'Свой плеер',
    }));
    const builtin = radioExtension()
      ? [{ id: 'lume-radio', name: 'Lume Радио', url: '', emoji: '📻', color: '#22d3ee', hosts: [], paths: null, custom: false, builtin: 'radio', sub: 'Встроенное радио' }]
      : [];
    return [...builtin, ...players, ...custom];
  }

  function musicPlayerMatches(player, rawUrl) {
    let parsed;
    try { parsed = new URL(rawUrl); } catch { return false; }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    const hosts = (player.hosts || []).map((h) => String(h).toLowerCase());
    if (!hosts.some((h) => host === h || host.endsWith(`.${h}`))) return false;
    if (player.paths && player.paths.length) {
      const pathName = (parsed.pathname || '/').toLowerCase();
      return player.paths.some((prefix) => pathName === prefix || pathName.startsWith(`${prefix}/`));
    }
    return true;
  }

  function musicIconStyle(player, kind) {
    const alpha = kind === 'sidebar' ? 0.16 : 0.2;
    return `background:${rgba(player.color, alpha)};border-color:${rgba(player.color, 0.34)}`;
  }

  function renderSidebarMusic() {
    const s = state.settings;
    const players = enabledMusicPlayers();
    const show = !!(s.music && s.music.showInSidebar) && players.length > 0;
    el.sidebarMusic.hidden = !show;
    if (!show) { el.sidebarMusic.innerHTML = ''; return; }
    el.sidebarMusic.innerHTML = `<div class="sidebar-music-head">
        <span class="sidebar-music-title">${icon('music', 13)}<span class="sidebar-label">Музыка</span></span>
        <button type="button" class="sidebar-music-all" data-music-all title="Все плееры" aria-label="Открыть панель «Музыка»">${icon('chevron-right', 14)}</button>
      </div>
      <div class="sidebar-music-list">${players.map((p) => `<button type="button" class="sidebar-player" data-music-id="${esc(p.id)}" title="${esc(p.name)}">
          <span class="sidebar-player-icon" style="${musicIconStyle(p, 'sidebar')}">${esc(p.emoji)}</span>
          <span class="sidebar-player-name">${esc(p.name)}</span>
          <span class="sidebar-player-go">${icon('chevron-right', 13)}</span>
        </button>`).join('')}</div>`;
  }

  function renderMusicPanel() {
    const players = enabledMusicPlayers();
    const hasRadio = players.some((p) => p.builtin === 'radio');
    const countLabel = players.length
      ? `${players.length} ${pluralRu(players.length, 'плеер', 'плеера', 'плееров')} · ${hasRadio ? 'сайты и радио' : 'клик открывает сайт'}`
      : 'Плееры в один клик';
    const cards = players.map((p) => `<div class="music-card-wrap">
        <button type="button" class="music-card${p.builtin ? ' music-card-builtin' : ''}" data-music-id="${esc(p.id)}" title="Открыть «${esc(p.name)}»">
          <span class="music-card-icon" style="${musicIconStyle(p, 'card')}">${esc(p.emoji)}</span>
          <span class="music-card-text"><span class="music-card-name">${esc(p.name)}</span><span class="music-card-sub">${esc(p.sub)}</span></span>
        </button>
        ${p.custom ? `<span class="music-card-tools">
          <button type="button" class="music-card-tool" data-music-action="edit" data-id="${esc(p.id)}" title="Изменить плеер" aria-label="Изменить плеер">${icon('edit', 11)}</button>
          <button type="button" class="music-card-tool danger" data-music-action="delete" data-id="${esc(p.id)}" title="Удалить плеер" aria-label="Удалить плеер">${icon('trash', 11)}</button>
        </span>` : ''}
      </div>`).join('');
    const empty = players.length ? '' : `<div class="music-empty">${icon('music', 28)}<b>Плееров пока нет</b><span>Включите встроенные плееры в «Студии» или добавьте свой сайт кнопкой ниже.</span></div>`;
    el.musicPanel.innerHTML = `<div class="music-head">
        <div class="music-title-row">
          <div class="music-badge">${icon('music', 18)}</div>
          <div class="music-heading">
            <h2 class="music-title">Музыка</h2>
            <p class="music-sub">${esc(countLabel)}</p>
          </div>
          <div class="music-head-tools">
            <button type="button" class="music-head-btn accent" data-music-action="settings" title="Настроить плееры в Студии" aria-label="Настроить плееры">${icon('sliders', 16)}</button>
            <button type="button" class="music-head-btn" data-music-action="close" title="Закрыть" aria-label="Закрыть">${icon('x', 16)}</button>
          </div>
        </div>
      </div>
      <div class="music-body">
        <div class="music-section-head"><span class="music-section-title">${icon('music', 14)}<span>Плееры</span></span></div>
        <div class="music-grid">
          ${cards}
          <button type="button" class="music-card music-card-add" data-music-action="add" title="Добавить свой плеер">
            <span class="music-card-icon">${icon('plus', 18)}</span>
            <span class="music-card-text"><span class="music-card-name">Свой плеер</span><span class="music-card-sub">Любой музыкальный сайт</span></span>
          </button>
        </div>
        ${empty}
        <div class="music-hint">${icon('info', 14)}<span>Если плеер уже открыт во вкладке, Lume переключится на неё. Включить или скрыть плееры можно в «Студии → Своё → Музыка в боковом меню».</span></div>
      </div>`;
  }

  function syncMusicUI() {
    const s = state.settings;
    if (!s.layout.showMusicButton && musicPanelOpen) toggleMusicPanel(false);
    const key = JSON.stringify([s.music.showInSidebar, s.music.players, s.music.custom, !!radioExtension()]);
    if (key === prevMusicKey) return;
    prevMusicKey = key;
    renderSidebarMusic();
    if (musicPanelOpen) renderMusicPanel();
  }

  function closeVaultIfOpen() {
    if (vaultUI && vaultUI.isOpen()) vaultUI.close();
  }

  function toggleMusicPanel(force) {
    const open = typeof force === 'boolean' ? force : !musicPanelOpen;
    if (open === musicPanelOpen) {
      if (open) renderMusicPanel();
      return;
    }
    musicPanelOpen = open;
    el.musicPanel.classList.toggle('open', open);
    el.musicPanel.setAttribute('aria-hidden', String(!open));
    el.btnMusic.classList.toggle('active', open);
    if (open) {
      closeVaultIfOpen();
      if (studioOpen) closeStudio();
      if (downloadsOpen) toggleDownloads(false);
      closeBookmarksPage();
      closeDownloadsPage();
      hideOmniboxPanel();
      renderMusicPanel();
    }
  }

  function openMusicPlayer(id) {
    const player = enabledMusicPlayers().find((p) => p.id === id);
    if (!player) return;
    toggleMusicPanel(false);
    if (player.builtin === 'radio') {
      const ext = radioExtension();
      if (!ext) {
        toast('Включите «Lume Радио» в «Студия → Дополнения»', 'info', 'puzzle');
        return;
      }
      openExtensionPage(ext.path, 'popup');
      return;
    }
    const existing = tabs.find((tab) => tab.url && musicPlayerMatches(player, tab.url));
    if (existing) {
      linksEditing = false;
      setActiveTab(existing.id, { focusWeb: true });
      return;
    }
    const tab = activeTab();
    if (tab && !tab.url) {
      linksEditing = false;
      navigateActive(player.url, { focus: true });
    } else {
      newTab({ url: player.url, focusWeb: true });
    }
  }

  function openMusicPlayerModal(playerId) {
    const custom = state.settings.music.custom;
    const existing = playerId ? custom.find((p) => p.id === playerId) : null;
    if (playerId && !existing) return;
    const emojis = ['🎵', '🎶', '🎧', '🎤', '🎸', '🎹', '🥁', '📻', '💿', '🔊', '🎷', '🎺'];
    const body = `<form id="mp-form" novalidate>
      <div class="field">
        <label class="field-label" for="mp-name">Название</label>
        <input class="field-input" id="mp-name" data-select-on-focus="true" maxlength="32" placeholder="Например, Моя фонотека" value="${esc(existing ? existing.name : '')}" autocomplete="off" spellcheck="false" autofocus>
      </div>
      <div class="field">
        <label class="field-label" for="mp-url">Адрес плеера</label>
        <input class="field-input" id="mp-url" maxlength="2048" placeholder="https://example.com/music" value="${esc(existing ? existing.url : '')}" autocomplete="off" spellcheck="false">
        <div class="field-hint">Можно без https:// — Lume подставит его сам.</div>
      </div>
      <div class="field">
        <label class="field-label" for="mp-emoji">Эмодзи</label>
        <input class="field-input" id="mp-emoji" maxlength="8" placeholder="🎵" value="${esc(existing ? existing.emoji : '🎵')}" autocomplete="off" spellcheck="false" style="width:96px; text-align:center; font-size:17px;">
        <div class="emoji-row">${emojis.map((e) => `<button type="button" class="emoji-chip" data-emoji="${e}" title="Выбрать ${e}">${e}</button>`).join('')}</div>
      </div>
    </form>`;
    const actions = `${existing ? `<button type="button" class="btn danger small" data-mp-delete>${icon('trash', 15)}<span>Удалить</span></button><span class="spacer"></span>` : ''}
      <button type="button" class="btn" data-modal-close>Отмена</button>
      <button type="submit" form="mp-form" class="btn primary">${icon('check', 16)}<span>${existing ? 'Сохранить' : 'Добавить'}</span></button>`;
    showModal(modalShell({
      iconName: existing ? 'edit' : 'plus',
      title: existing ? 'Изменить плеер' : 'Свой плеер',
      sub: 'Название, адрес и эмодзи — плеер появится в боковом меню и панели «Музыка».',
      body,
      actions,
    }), (modal) => {
      const form = $('#mp-form', modal);
      const nameInput = $('#mp-name', modal);
      const urlInput = $('#mp-url', modal);
      const emojiInput = $('#mp-emoji', modal);
      const errEl = $('#modal-error', modal);
      $$('[data-emoji]', modal).forEach((btn) => btn.addEventListener('click', () => {
        emojiInput.value = btn.dataset.emoji;
        emojiInput.focus();
      }));
      if (existing) {
        $('[data-mp-delete]', modal).addEventListener('click', () => {
          closeModal();
          confirmRemoveMusicPlayer(existing.id);
        });
      }
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        errEl.textContent = '';
        const name = nameInput.value.trim();
        const rawUrl = urlInput.value.trim();
        const emoji = firstGrapheme(emojiInput.value.trim()) || '🎵';
        if (!name) {
          errEl.textContent = 'Придумайте короткое название для плеера.';
          nameInput.focus();
          return;
        }
        const parsed = normalizeInput(rawUrl);
        if (!rawUrl || !parsed || parsed.type !== 'url') {
          errEl.textContent = 'Укажите адрес сайта, например https://example.com/music.';
          urlInput.focus();
          return;
        }
        if (existing) {
          existing.name = name;
          existing.url = parsed.url;
          existing.emoji = emoji;
        } else {
          if (custom.length >= 16) {
            errEl.textContent = 'Уже 16 своих плееров — удалите пару старых.';
            return;
          }
          custom.push({ id: uid('mc'), name, url: parsed.url, emoji });
        }
        closeModal();
        applySettings();
        scheduleSave();
        if (studioOpen) renderStudioSection({ keepScroll: true });
        toast(existing ? 'Плеер обновлён' : `Плеер «${name}» добавлен`, 'success', existing ? 'edit' : 'plus');
      });
    });
  }

  function removeMusicPlayer(id) {
    const custom = state.settings.music.custom;
    const index = custom.findIndex((p) => p.id === id);
    if (index < 0) return;
    const [removed] = custom.splice(index, 1);
    applySettings();
    scheduleSave();
    if (studioOpen) renderStudioSection({ keepScroll: true });
    toast(`Плеер «${removed.name}» удалён`, 'info', 'trash');
  }

  function confirmRemoveMusicPlayer(id) {
    const player = state.settings.music.custom.find((p) => p.id === id);
    if (!player) return;
    openConfirmModal({
      iconName: 'trash',
      title: 'Удалить плеер?',
      sub: 'Свой плеер',
      text: `«${player.name}» исчезнет из бокового меню и панели «Музыка».`,
      confirmLabel: 'Удалить',
      danger: true,
      onConfirm: () => removeMusicPlayer(id),
    });
  }

  /* ------------------------------------------------------------------ */
  /*  Дополнения (расширения Chrome)                                      */
  /* ------------------------------------------------------------------ */

  function syncStudioEntryButtons() {
    if (!el.btnExtensions) return;
    el.btnExtensions.hidden = IS_PRIVATE;
    const active = !IS_PRIVATE && !!(studioOpen && studioSection === 'extensions');
    el.btnExtensions.classList.toggle('active', active);
    el.btnExtensions.setAttribute('aria-pressed', active ? 'true' : 'false');
  }

  function toggleExtensionsStudio() {
    if (IS_PRIVATE) return;
    if (studioOpen && studioSection === 'extensions') {
      closeStudio();
      return;
    }
    openStudio('extensions');
  }

  async function refreshExtensions() {
    if (IS_PRIVATE || !api.extensions || extensionsState.loading) return;
    extensionsState.loading = true;
    try {
      const res = await api.extensions.list();
      if (res && res.ok && Array.isArray(res.extensions)) extensionsState.items = res.extensions;
      extensionsState.loaded = true;
    } catch (error) {
      console.warn('[Lume] Не удалось получить список дополнений', error);
    } finally {
      extensionsState.loading = false;
      syncExtensionsUI();
    }
  }

  function syncExtensionsUI() {
    if (studioOpen && studioSection === 'extensions') renderStudioSection({ keepScroll: true });
    syncStudioEntryButtons();
    syncMusicUI();
  }

  function extensionByPath(extPath) {
    return extensionsState.items.find((ext) => ext.path === extPath) || null;
  }

  function applyExtensionsPayload(payload) {
    if (payload && Array.isArray(payload.extensions)) {
      extensionsState.items = payload.extensions;
      extensionsState.loaded = true;
    }
    syncExtensionsUI();
  }

  function renderExtensionsListHtml() {
    if (!extensionsState.loaded && !extensionsState.items.length) {
      return `<div class="ext-list"><div class="ext-empty">
        <div class="ext-empty-art">${icon('puzzle', 26)}</div>
        <b>Загружаем список дополнений…</b>
      </div></div>`;
    }
    const items = extensionsState.items;
    if (!items.length) {
      return `<div class="ext-list"><div class="ext-empty">
        <div class="ext-empty-art">${icon('puzzle', 26)}</div>
        <b>Дополнений пока нет</b>
        <span>Нажмите «Выбрать папку» ниже и укажите папку с распакованным дополнением — внутри должен лежать <code>manifest.json</code>.</span>
      </div></div>`;
    }
    const cards = items.map((ext) => {
      const hasError = !!ext.error;
      const status = hasError ? 'error' : ext.loaded ? 'on' : 'off';
      const statusText = hasError ? 'Ошибка' : ext.loaded ? 'Включено' : 'Выключено';
      const isBuiltin = !!ext.builtin;
      const isRadio = ext.builtinId === 'lume-radio';
      const iconHtml = ext.icon ? `<img src="${esc(ext.icon)}" alt="">` : icon('puzzle', 20);
      const version = ext.version ? `<span class="ext-ver">v${esc(ext.version)}</span>` : '';
      const builtinTag = isBuiltin ? '<span class="ext-tag ext-tag-builtin">Встроено</span>' : '';
      const manifestTag = ext.manifestVersion ? `<span class="ext-tag">Manifest V${ext.manifestVersion}</span>` : '';
      const description = ext.description ? esc(ext.description) : '<span class="ext-muted">Без описания</span>';
      const extPath = esc(ext.path);
      const pageLabel = isRadio ? 'Плеер' : 'Панель';
      const pageButtons = [
        ext.hasPopup ? `<button type="button" class="ext-btn" data-action="ext-page" data-ext-kind="popup" data-ext-path="${extPath}" title="${isRadio ? 'Открыть плеер Lume Радио' : 'Открыть всплывающую панель дополнения'}">${icon(isRadio ? 'music' : 'layout', 13)}<span>${pageLabel}</span></button>` : '',
        ext.hasOptions ? `<button type="button" class="ext-btn" data-action="ext-page" data-ext-kind="options" data-ext-path="${extPath}" title="Открыть страницу настроек дополнения">${icon('sliders', 13)}<span>Настройки</span></button>` : '',
      ].join('');
      return `<article class="ext-card${ext.loaded ? '' : ' is-off'}${hasError ? ' has-error' : ''}${isBuiltin ? ' is-builtin' : ''}" data-ext-path="${extPath}"${isBuiltin ? ' data-builtin="true"' : ''}>
        <div class="ext-head">
          <div class="ext-icon">${iconHtml}</div>
          <div class="ext-main">
            <div class="ext-title-row"><span class="ext-name">${esc(ext.name)}</span>${version}${builtinTag}${manifestTag}</div>
            <div class="ext-desc">${description}</div>
            <div class="ext-path" title="${extPath}">${extPath}</div>
          </div>
          <div class="ext-side">
            <span class="ext-status ${status}">${statusText}</span>
            <label class="s-switch" title="${ext.enabled ? 'Выключить дополнение' : 'Включить дополнение'}">
              <input type="checkbox" data-control="ext-toggle" data-ext-path="${extPath}" aria-label="Дополнение ${esc(ext.name)}"${ext.enabled ? ' checked' : ''}>
              <span class="s-switch-track"></span>
            </label>
          </div>
        </div>
        ${hasError ? `<div class="ext-error">${icon('alert', 14)}<span>${esc(ext.error)}</span></div>` : ''}
        <div class="ext-foot">
          ${pageButtons || '<span class="ext-muted ext-nopages">Без панели и страницы настроек</span>'}
          <span class="ext-spacer"></span>
          <button type="button" class="ext-icon-btn" data-action="ext-folder" data-ext-path="${extPath}" title="Открыть папку дополнения" aria-label="Открыть папку дополнения">${icon('folder', 14)}</button>
          ${ext.enabled ? `<button type="button" class="ext-icon-btn" data-action="ext-reload" data-ext-path="${extPath}" title="Перезагрузить дополнение" aria-label="Перезагрузить дополнение">${icon('refresh', 14)}</button>` : ''}
          ${isBuiltin ? '' : `<button type="button" class="ext-icon-btn danger" data-action="ext-delete" data-ext-path="${extPath}" title="Удалить дополнение из Lume" aria-label="Удалить дополнение из Lume">${icon('trash', 14)}</button>`}
        </div>
      </article>`;
    }).join('');
    return `<div class="ext-list" data-ext-list>${cards}</div>`;
  }

  function renderExtensionsStoreHtml() {
    const st = extensionsState.store;
    return `<div class="ext-store">
      <div class="ext-store-head">${icon('globe', 15)}<span><b>Chrome Web Store</b> — вставьте ссылку на страницу дополнения или его ID</span></div>
      <div class="ext-store-row">
        <input type="text" class="s-input ext-store-input" id="ext-store-input" placeholder="https://chromewebstore.google.com/detail/…/id" spellcheck="false" autocomplete="off" value="${esc(st.input || '')}" aria-label="Ссылка или ID дополнения в Chrome Web Store"${st.busy ? ' disabled' : ''}>
        <button type="button" class="btn small primary" data-action="ext-store-install"${st.busy ? ' disabled' : ''}>${st.busy ? 'Скачиваем…' : 'Установить'}</button>
      </div>
      ${st.busy ? `<div class="ext-store-status">${icon('refresh', 13)}<span>Скачиваем и распаковываем дополнение из Chrome Web Store…</span></div>` : ''}
      ${st.error ? `<div class="ext-store-status error">${icon('alert', 13)}<span>${esc(st.error)}</span></div>` : ''}
      ${st.message && !st.busy ? `<div class="ext-store-status ok">${icon('circle-check', 13)}<span>${esc(st.message)}</span></div>` : ''}
    </div>`;
  }

  async function installStoreExtensionFromInput() {
    if (!api.extensions || !api.extensions.installStore) return;
    const st = extensionsState.store;
    if (st.busy) return;
    const input = String(st.input || '').trim();
    st.error = '';
    st.message = '';
    if (!input) {
      st.error = 'Вставьте ссылку на дополнение в Chrome Web Store или его ID.';
      syncExtensionsUI();
      return;
    }
    st.busy = true;
    syncExtensionsUI();
    let res;
    try { res = await api.extensions.installStore(input); } catch (error) { res = { ok: false, error: error.message }; }
    st.busy = false;
    if (res && Array.isArray(res.extensions)) {
      extensionsState.items = res.extensions;
      extensionsState.loaded = true;
    }
    if (res && res.ok) {
      st.input = '';
      const name = (res.extension && res.extension.name) || 'Дополнение';
      st.message = `«${name}» установлено из Chrome Web Store.`;
      toast(`«${name}» установлено из Chrome Web Store`, 'success', 'puzzle');
    } else {
      st.error = (res && res.error) || 'Не удалось установить дополнение из Chrome Web Store.';
      toast(st.error, 'error', 'alert');
    }
    syncExtensionsUI();
  }

  function storeExtensionIdFromPath(p) {
    const base = String(p || '').split(/[\\/]/).pop() || '';
    return /^[a-p]{32}$/.test(base) ? base : '';
  }

  function isStoreExtensionInstalled(id) {
    return !!id && extensionsState.items.some((ext) => storeExtensionIdFromPath(ext.path) === id);
  }

  function storePageMatches(wv, id) {
    if (!/^[a-p]{32}$/.test(String(id || '')) || !wv.isConnected) return false;
    try {
      const url = new URL(wv.getURL());
      const store = url.protocol === 'https:' && (url.hostname === 'chromewebstore.google.com'
        || (url.hostname === 'chrome.google.com' && url.pathname.startsWith('/webstore/')));
      const match = /\/detail\/(?:[^/?#]+\/)?([a-p]{32})(?=$|[/?#])/.exec(url.pathname);
      return store && !!match && match[1] === id;
    } catch { return false; }
  }

  async function handleStoreQuery(wv, id) {
    if (!storePageMatches(wv, id) || storePagePending.has(wv)) return;
    if (!extensionsState.loaded && !IS_PRIVATE && api.extensions) {
      try {
        const res = await api.extensions.list();
        if (res && res.ok && Array.isArray(res.extensions)) {
          extensionsState.items = res.extensions;
          extensionsState.loaded = true;
        }
      } catch { /* ignore */ }
    }
    if (!storePageMatches(wv, id) || storePagePending.has(wv)) return;
    const state = isStoreExtensionInstalled(id) ? 'installed' : 'idle';
    try { wv.send('lume:store-state', { id, state }); } catch { /* ignore */ }
  }

  async function installStoreFromPage(wv, id, name) {
    if (!storePageMatches(wv, id) || !api.extensions || !api.extensions.installStore || storePagePending.has(wv)) return;
    const notify = (state, extra = {}) => {
      try { wv.send('lume:store-state', { id, state, ...extra }); } catch { /* ignore */ }
    };
    if (IS_PRIVATE) {
      notify('error');
      toast('В приватном окне дополнения не устанавливаются — откройте магазин в основном окне Lume', 'info', 'incognito');
      return;
    }
    if (isStoreExtensionInstalled(id)) {
      notify('installed');
      toast('Это дополнение уже установлено в Lume', 'info', 'puzzle');
      return;
    }
    if (activeTab()?.webview !== wv || el.modalRoot.classList.contains('open')) {
      notify('idle');
      return;
    }
    storePagePending.add(wv);
    try {
      const confirmed = await new Promise((resolve) => openConfirmModal({
        iconName: 'puzzle', title: 'Установить расширение в Lume?',
        sub: String(name || id).slice(0, 200),
        text: 'Lume скачает расширение из Chrome Web Store и подключит его к браузеру. Расширения могут читать и изменять данные на сайтах в пределах своих разрешений. Устанавливайте только те, которым доверяете. Некоторые API Chrome в Lume не поддерживаются.',
        confirmLabel: 'Установить', danger: false,
        onConfirm: () => resolve(true), onCancel: () => resolve(false),
      }));
      if (!confirmed || !storePageMatches(wv, id) || activeTab()?.webview !== wv) {
        notify('idle');
        return;
      }
      notify('busy');
      toast('Скачиваем дополнение из Chrome Web Store…', 'info', 'puzzle');
      let res;
      try { res = await api.extensions.installStore(id); } catch (error) { res = { ok: false, error: error.message }; }
      if (res && Array.isArray(res.extensions)) {
        extensionsState.items = res.extensions;
        extensionsState.loaded = true;
        syncExtensionsUI();
      }
      if (res && res.ok) {
        const name = (res.extension && res.extension.name) || 'Дополнение';
        notify('installed');
        toast(`«${name}» установлено. Обновите страницу (Ctrl+R), чтобы дополнение заработало на ней.`, 'success', 'puzzle');
      } else {
        const error = (res && res.error) || 'Не удалось установить дополнение';
        notify('error', { message: error });
        toast(error, 'error', 'alert');
      }
    } finally {
      storePagePending.delete(wv);
      // Если пользователь сменил страницу во время подтверждения/загрузки,
      // обновляем состояние уже нового расширения, а не старого ID.
      if (!storePageMatches(wv, id)) {
        try { wv.send('lume:store-refresh'); } catch { /* ignore */ }
      }
    }
  }

  function renderExtensionsNoteHtml() {
    return `<div class="ext-note">${icon('info', 15)}<div>
      <b>Что важно знать</b>
      <p><strong>Lume Радио:</strong> предустановленное дополнение для бесплатных интернет-станций и открытой музыки. Открывается кнопкой «Плеер» здесь или карточкой «Lume Радио» в панели «Музыка». Его можно выключить, но нельзя удалить — файлы встроенной копии обновляются вместе с Lume.</p>
      <p><strong>Chrome Web Store:</strong> Lume скачивает файл <code>.crx</code> по ссылке или ID, распаковывает его в папку данных Lume и подключает как обычное дополнение. Обновления из магазина автоматически не приходят — чтобы обновить дополнение, удалите его из списка и установите заново.</p>
      <p><strong>Совместимость:</strong> Electron поддерживает только часть <code>chrome.*</code> API (runtime, storage, tabs/windows и некоторые другие). Дополнения на content-скриптах, с панелью и настройками обычно работают; блокировщики рекламы, расширения с входом через Google, боковыми панелями и нативными модулями — нет или частично. Если дополнение не удалось загрузить, оно останется в списке с ошибкой.</p>
      <p><strong>Из папки:</strong> по-прежнему можно подключить распакованное дополнение (папка с <code>manifest.json</code>) — файлы останутся на месте. Всплывающая панель и страница настроек открываются в отдельном окне кнопками на карточке.</p>
      <p>Дополнения работают на открытых сайтах и видят их содержимое — устанавливайте только те, которым доверяете. В приватном окне дополнения не запускаются.</p>
    </div></div>`;
  }

  /* ------------------------------------------------------------------ */
  /*  Блокировка рекламы                                                 */
  /* ------------------------------------------------------------------ */

  function activeSiteHost() {
    const tab = activeTab();
    if (!tab || !tab.url) return '';
    try {
      const url = new URL(tab.url);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.hostname.toLowerCase() : '';
    } catch {
      return '';
    }
  }

  function adblockExcluded(host) {
    const list = (state.settings.privacy && state.settings.privacy.adblockAllowlist) || [];
    const h = String(host || '').toLowerCase();
    return !!h && list.some((site) => {
      const s = String(site || '').toLowerCase();
      return !!s && (h === s || h.endsWith(`.${s}`));
    });
  }

  function loadAdblockInfo() {
    if (!api.adblock || !api.adblock.info) return;
    Promise.resolve(api.adblock.info()).then((info) => {
      if (!info || !info.domains) return;
      adblockInfo = info;
      if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
    }).catch(() => { /* ignore */ });
  }

  function syncAdblockConfig() {
    const p = state.settings.privacy || { blockAds: false, adblockAllowlist: [] };
    if (api.adblock && api.adblock.configure) {
      try { api.adblock.configure({ enabled: !!p.blockAds, allowlist: p.adblockAllowlist || [] }); } catch { /* ignore */ }
    }
    updateAdblockButton();
  }

  // Встроенный помощник Яндекс Музыки: передаём состояние в главный процесс.
  function syncMusicHelperConfig() {
    const enabled = !state.settings.music || state.settings.music.helper !== false;
    if (api.musicHelper && api.musicHelper.configure) {
      try { api.musicHelper.configure({ enabled }); } catch { /* ignore */ }
    }
  }

  function musicHelperConfigPayload() {
    return { enabled: !state.settings.music || state.settings.music.helper !== false };
  }

  function broadcastMusicHelper() {
    const payload = musicHelperConfigPayload();
    for (const tab of tabs) {
      if (tab.webview && tab.ready) {
        try { tab.webview.send('lume:music-helper', payload); } catch { /* вкладка уже закрывается */ }
      }
    }
  }

  function updateAdblockButton() {
    if (!el.btnAdblock) return;
    if (IS_PRIVATE) { el.btnAdblock.hidden = true; return; }
    el.btnAdblock.hidden = false;
    const p = state.settings.privacy || { blockAds: false, adblockAllowlist: [] };
    const on = !!p.blockAds;
    const host = activeSiteHost();
    const excluded = on && adblockExcluded(host);
    el.btnAdblock.classList.toggle('active', on && !excluded);
    el.btnAdblock.classList.toggle('site-off', excluded);
    el.btnAdblock.classList.toggle('off', !on);
    el.btnAdblock.setAttribute('aria-pressed', on && !excluded ? 'true' : 'false');
    el.btnAdblock.title = !on
      ? 'Блокировка рекламы выключена — включить можно в «Студия → Своё → Блокировка рекламы»'
      : excluded
        ? `Реклама на ${host} не блокируется — нажмите, чтобы включить`
        : host
          ? `Реклама блокируется — нажмите, чтобы выключить для ${host}`
          : 'Реклама блокируется';
  }

  // Кнопка VPN в тулбаре: показывает текущее состояние (вкл/выкл/недоступно) и по
  // клику открывает раздел «Своё → VPN» в Studio, где выбирается и включается сервер.
  function updateVpnButton() {
    if (!el.btnVpn) return;
    const st = vpnState.status;
    const usable = !!(st && st.supported && st.available);
    const on = !!(st && st.enabled && st.state === 'on');
    const connecting = !!(st && (st.state === 'starting' || st.state === 'stopping'));
    el.btnVpn.hidden = !!(st && st.supported === false);
    el.btnVpn.classList.toggle('active', on);
    el.btnVpn.classList.toggle('connecting', connecting);
    el.btnVpn.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.btnVpn.title = !usable
      ? 'VPN — настроить в «Студия → Своё → VPN»'
      : (st && st.message) || (on ? 'VPN включён' : 'VPN выключен — нажмите, чтобы настроить');
  }

  function openVpnSettings() {
    openStudio('custom', 'network');
  }

  function refreshAdblockUI() {
    syncAdblockConfig();
    scheduleSave();
    if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
  }

  function toggleAdblockForSite() {
    if (IS_PRIVATE) return;
    const p = state.settings.privacy;
    if (!p.blockAds) {
      toast('Блокировка рекламы выключена. Включите её в «Студия → Своё → Блокировка рекламы»', 'info', 'shield');
      return;
    }
    const host = activeSiteHost();
    if (!host) {
      toast('Откройте сайт, чтобы выключить блокировку для него', 'info', 'shield');
      return;
    }
    const list = p.adblockAllowlist;
    const idx = list.findIndex((site) => {
      const s = String(site || '').toLowerCase();
      return !!s && (host === s || host.endsWith(`.${s}`));
    });
    if (idx >= 0) {
      const removed = list.splice(idx, 1)[0];
      toast(`Реклама на ${removed} снова блокируется`, 'success', 'shield');
    } else {
      list.push(host);
      toast(`Реклама на ${host} больше не блокируется — обновите страницу (Ctrl+R)`, 'info', 'shield');
    }
    refreshAdblockUI();
  }

  function removeAdblockException(host) {
    const p = state.settings.privacy;
    if (!host || !p) return;
    const idx = p.adblockAllowlist.indexOf(host);
    if (idx < 0) return;
    p.adblockAllowlist.splice(idx, 1);
    toast(`Реклама на ${host} снова блокируется`, 'success', 'shield');
    refreshAdblockUI();
  }

  function renderAdblockSitesHtml() {
    const p = state.settings.privacy || { blockAds: false, adblockAllowlist: [] };
    const host = activeSiteHost();
    const list = p.adblockAllowlist || [];
    const excluded = adblockExcluded(host);
    const siteRow = host
      ? `<div class="ab-site">
          <span class="ab-site-main"><span class="ab-site-label">Текущий сайт</span><span class="ab-site-host">${esc(host)}</span></span>
          <span class="ab-site-state ${excluded ? 'off' : 'on'}">${excluded ? 'Не блокируется' : 'Блокируется'}</span>
          <button type="button" class="btn small" data-action="adblock-site-toggle">${esc(excluded ? 'Включить блокировку' : 'Выключить для сайта')}</button>
        </div>`
      : '<div class="ab-empty">Откройте сайт, чтобы выключить для него блокировку.</div>';
    const items = list.length
      ? `<div class="ab-list"><div class="ab-list-title">Исключения <span class="s-badge-count">${list.length}</span></div>${list.map((h) => `<div class="ab-item"><span class="ab-item-host">${esc(h)}</span><button type="button" class="s-mini-btn danger" data-action="adblock-site-remove" data-host="${esc(h)}" title="Включить блокировку на этом сайте" aria-label="Убрать ${esc(h)} из исключений">${icon('x', 14)}</button></div>`).join('')}</div>`
      : '<div class="ab-empty">Исключений нет: блокировка действует на всех сайтах. Кнопка со щитом на панели инструментов выключает её для открытого сайта.</div>';
    const snapshot = adblockInfo && adblockInfo.snapshot
      ? String(adblockInfo.snapshot).split('-').reverse().join('.')
      : '';
    const infoLine = adblockInfo && adblockInfo.domains
      ? `<div class="ab-info">Фильтр EasyList + RU AdList: ${Number(adblockInfo.domains).toLocaleString('ru-RU')} доменов и ${Number(adblockInfo.rules).toLocaleString('ru-RU')} сетевых правил${snapshot ? ` (снимок ${esc(snapshot)})` : ''}. Баннеры и рекламные блоки дополнительно скрываются на странице.</div>`
      : '';
    return `<div class="ab-panel" data-adblock-sites>${siteRow}${infoLine}${items}</div>`;
  }

  /* ------------------------------------------------------------------ */
  /*  Разрешённые сайты и папка загрузок                                 */
  /* ------------------------------------------------------------------ */

  const PERMISSION_TITLES = {
    geolocation: 'Геолокация',
    media: 'Камера и микрофон',
    audioCapture: 'Микрофон',
    videoCapture: 'Камера',
    notifications: 'Уведомления',
    midi: 'MIDI-устройства',
    midiSysex: 'MIDI-устройства',
    'clipboard-read': 'Чтение буфера обмена',
    'display-capture': 'Захват экрана',
    'window-management': 'Управление окнами',
    idleDetection: 'Отслеживание активности',
  };

  function renderPermissionsHtml() {
    if (IS_PRIVATE) {
      return `<div class="perm-empty">${icon('incognito', 16)}<span>В приватном окне разрешения не запоминаются: каждый сайт спросит заново, а после закрытия окна выбор забудется.</span></div>`;
    }
    const items = permissionsState.items;
    if (!permissionsState.loaded && !items.length) {
      return `<div class="perm-empty">${icon('lock', 16)}<span>Загружаем сохранённые разрешения…</span></div>`;
    }
    if (!items.length) {
      return `<div class="perm-empty">${icon('lock', 16)}<span>Пока нет запомненных разрешений. Когда сайт попросит геолокацию, камеру или уведомления, ваш выбор появится здесь — и Lume больше не будет спрашивать этот сайт о том же самом.</span></div>`;
    }
    const rows = items.map((grant) => {
      let host = grant.origin;
      try { host = new URL(grant.origin).host; } catch { /* ignore */ }
      const title = PERMISSION_TITLES[grant.permission] || grant.permission;
      const allow = grant.decision === 'allow';
      return `<div class="perm-item" data-perm-key="${esc(grant.key)}">
        <span class="perm-icon ${allow ? 'allow' : 'deny'}">${icon(allow ? 'circle-check' : 'x', 15)}</span>
        <span class="perm-main"><span class="perm-host" title="${esc(grant.origin)}">${esc(host)}</span><span class="perm-kind">${esc(title)}</span></span>
        <span class="perm-state ${allow ? 'allow' : 'deny'}">${allow ? 'Разрешено' : 'Запрещено'}</span>
        <button type="button" class="s-mini-btn danger" data-action="permission-forget" data-perm-key="${esc(grant.key)}" title="Забыть это разрешение" aria-label="Забыть это разрешение">${icon('x', 14)}</button>
      </div>`;
    }).join('');
    return `<div class="perm-list">
      <div class="perm-head"><span class="perm-count">Сохранено: ${items.length}</span><button type="button" class="btn small danger" data-action="permissions-reset">${icon('trash', 14)}<span>Забыть все</span></button></div>
      ${rows}
    </div>`;
  }

  async function refreshPermissions() {
    if (!api.permissions || permissionsState.loading) return;
    permissionsState.loading = true;
    try {
      const res = await api.permissions.list();
      if (res && res.ok && Array.isArray(res.grants)) permissionsState.items = res.grants;
      permissionsState.loaded = true;
    } catch (error) {
      console.warn('[Lume] Не удалось получить разрешения', error);
    } finally {
      permissionsState.loading = false;
      if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
    }
  }

  async function forgetPermission(key) {
    if (!api.permissions || !key) return;
    let res;
    try { res = await api.permissions.forget(key); } catch (error) { res = { ok: false, error: error.message }; }
    if (res && res.ok) {
      permissionsState.items = Array.isArray(res.grants) ? res.grants : permissionsState.items.filter((grant) => grant.key !== key);
      if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
      toast('Разрешение забыто — сайт спросит заново', 'success', 'check');
    } else {
      toast((res && res.error) || 'Не удалось удалить разрешение', 'error', 'alert');
    }
  }

  function confirmResetPermissions() {
    openConfirmModal({
      iconName: 'lock',
      title: 'Забыть все разрешения сайтов?',
      sub: 'Геолокация, камера, микрофон, уведомления',
      text: 'Lume снова начнёт спрашивать разрешения для всех сайтов. Куки, история и закладки останутся на месте.',
      confirmLabel: 'Забыть все',
      danger: true,
      onConfirm: async () => {
        let res;
        try { res = await api.permissions.reset(); } catch (error) { res = { ok: false, error: error.message }; }
        permissionsState.items = [];
        if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
        const ok = !!(res && res.ok);
        toast(ok ? 'Разрешения сайтов сброшены' : ((res && res.error) || 'Не удалось сбросить разрешения'), ok ? 'success' : 'error', ok ? 'check' : 'alert');
      },
    });
  }

  async function chooseDownloadsFolder() {
    if (!api.downloads || !api.downloads.pickDir) return;
    if (IS_PRIVATE) {
      toast('В приватном окне настройки не сохраняются — смените папку загрузок в основном окне', 'info', 'folder');
      return;
    }
    let res;
    try { res = await api.downloads.pickDir(); } catch (error) { res = { ok: false, error: error.message }; }
    if (!res || res.canceled) return;
    if (!res.ok) { toast(res.error || 'Не удалось выбрать папку', 'error', 'alert'); return; }
    state.settings.downloads.dir = res.dir;
    downloadsDirPath = res.dir;
    scheduleSave();
    if (studioOpen) renderStudioSection({ keepScroll: true });
    toast(`Загрузки будут сохраняться в: ${res.dir}`, 'success', 'folder');
  }

  function resetDownloadsFolder() {
    state.settings.downloads.dir = '';
    downloadsDirPath = downloadsDefaultDir || downloadsDirPath;
    scheduleSave();
    if (studioOpen) renderStudioSection({ keepScroll: true });
    toast('Папка загрузок возвращена по умолчанию', 'success', 'undo');
  }

  async function addExtensionFromPicker() {
    if (!api.extensions) return;
    let res;
    try { res = await api.extensions.pick(); } catch (error) { res = { ok: false, error: error.message }; }
    if (!res || res.canceled) return;
    applyExtensionsPayload(res);
    if (res.ok) toast(`Дополнение «${(res.extension && res.extension.name) || 'без названия'}» добавлено`, 'success', 'puzzle');
    else toast(res.error || 'Не удалось добавить дополнение', 'error', 'alert');
  }

  async function setExtensionEnabled(extPath, enabled) {
    if (!api.extensions) return;
    let res;
    try { res = await api.extensions.setEnabled(extPath, enabled); } catch (error) { res = { ok: false, error: error.message }; }
    applyExtensionsPayload(res);
    if (!res || !res.ok) {
      toast((res && res.error) || 'Не удалось изменить дополнение', 'error', 'alert');
      return;
    }
    const ext = extensionByPath(extPath);
    const name = ext ? ext.name : 'Без названия';
    toast(enabled ? `Дополнение «${name}» включено` : `Дополнение «${name}» выключено`, enabled ? 'success' : 'info', enabled ? 'check' : 'puzzle');
  }

  async function reloadExtensionByPath(extPath) {
    if (!api.extensions) return;
    const ext = extensionByPath(extPath);
    let res;
    try { res = await api.extensions.reload(extPath); } catch (error) { res = { ok: false, error: error.message }; }
    applyExtensionsPayload(res);
    if (res && res.ok) toast(`Дополнение «${ext ? ext.name : 'Без названия'}» перезагружено`, 'success', 'refresh');
    else toast((res && res.error) || 'Не удалось перезагрузить дополнение', 'error', 'alert');
  }

  async function removeExtensionByPath(extPath) {
    if (!api.extensions) return;
    const ext = extensionByPath(extPath);
    let res;
    try { res = await api.extensions.remove(extPath); } catch (error) { res = { ok: false, error: error.message }; }
    applyExtensionsPayload(res);
    if (res && res.ok) toast(`Дополнение «${ext ? ext.name : 'Без названия'}» удалено из Lume`, 'info', 'trash');
    else toast((res && res.error) || 'Не удалось удалить дополнение', 'error', 'alert');
  }

  function confirmRemoveExtension(extPath) {
    const ext = extensionByPath(extPath);
    if (!ext) return;
    openConfirmModal({
      iconName: 'puzzle',
      title: 'Удалить дополнение?',
      sub: ext.name,
      text: `Дополнение будет выключено и убрано из списка Lume. Файлы в папке «${ext.path}» останутся на месте.`,
      confirmLabel: 'Удалить',
      danger: true,
      onConfirm: () => removeExtensionByPath(extPath),
    });
  }

  async function openExtensionPage(extPath, kind) {
    if (!api.extensions) return;
    let res;
    try { res = await api.extensions.openPage(extPath, kind === 'popup' ? 'popup' : 'options'); } catch (error) { res = { ok: false, error: error.message }; }
    if (!res || !res.ok) toast((res && res.error) || 'Не удалось открыть страницу дополнения', 'error', 'alert');
  }

  async function openExtensionFolder(extPath) {
    if (!api.extensions) return;
    let res;
    try { res = await api.extensions.showFolder(extPath); } catch (error) { res = { ok: false, error: error.message }; }
    if (!res || !res.ok) toast((res && res.error) || 'Не удалось открыть папку дополнения', 'error', 'alert');
  }

  /* ------------------------------------------------------------------ */
  /*  Горячие клавиши                                                    */
  /* ------------------------------------------------------------------ */

  function handleShortcut(combo) {
    if (el.modalRoot.classList.contains('open')) return;
    switch (combo) {
      case 'new-tab':
        linksEditing = false;
        newTab({ focusStart: true });
        break;
      case 'close-tab': closeActiveTab(); break;
      case 'close-window':
        saveNow();
        api.window.close();
        break;
      case 'private-window':
        api.window.openPrivate();
        break;
      case 'reopen-tab': reopenClosedTab(); break;
      case 'next-tab': switchTabByOffset(1); break;
      case 'prev-tab': switchTabByOffset(-1); break;
      case 'focus-omnibox': focusOmnibox(); break;
      case 'back': goBack(); break;
      case 'forward': goForward(); break;
      case 'reload': reloadActive(false); break;
      case 'hard-reload': reloadActive(true); break;
      case 'bookmark': toggleBookmark(); break;
      case 'toggle-bookmarks-bar':
        state.settings.layout.showBookmarksBar = !state.settings.layout.showBookmarksBar;
        applySettings();
        if (studioOpen) renderStudioSection();
        scheduleSave();
        toast(state.settings.layout.showBookmarksBar ? 'Панель закладок показана' : 'Панель закладок скрыта', 'info', 'bookmark');
        break;
      case 'toggle-studio': toggleStudio(); break;
      case 'zoom-in': changeZoom(0.1); break;
      case 'zoom-out': changeZoom(-0.1); break;
      case 'zoom-reset': resetZoom(); break;
      case 'find': openFindBar(); break;
      case 'find-next':
        if (findState.open) runFind(true, true); else openFindBar();
        break;
      case 'find-prev':
        if (findState.open) runFind(false, true); else openFindBar();
        break;
      case 'history': toggleHistory(); break;
      case 'open-file': openFileDialog(); break;
      case 'toggle-split': toggleSplitView(); break;
      case 'reader': toggleReaderMode(); break;
      case 'fill-login': autofillFromVault(); break;
      case 'command-palette': openCommandPalette('commands'); break;
      case 'tab-search': openCommandPalette('tabs'); break;
      case 'devtools': {
        const tab = activeTab();
        if (tab && tab.webview && tab.ready) {
          try { tab.webview.openDevTools(); } catch { /* ignore */ }
        } else {
          toast('DevTools откроются на странице сайта', 'info', 'code');
        }
        break;
      }
      default:
        if (/^tab-[1-9]$/.test(combo)) selectTabByNumber(Number(combo.slice(4)));
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Обработчики событий                                                */
  /* ------------------------------------------------------------------ */

  function bindTabStrip(container) {
    const isVertical = () => container.id === 'sidebar-tabs';
    const canAnimate = () => !state.settings.performance.lite && !!state.settings.theme.animations;
    let pending = null;

    container.addEventListener('click', (event) => {
      if (tabDrag || tabDragSuppressClick) return;
      const audioBtn = event.target.closest('[data-action="toggle-audio"]');
      if (audioBtn) {
        event.stopPropagation();
        const tabEl = audioBtn.closest('.tab');
        if (tabEl) toggleTabMute(tabEl.dataset.tabId);
        return;
      }
      const closeBtn = event.target.closest('[data-action="close-tab"]');
      if (closeBtn) {
        event.stopPropagation();
        const tabEl = closeBtn.closest('.tab');
        if (tabEl) closeTab(tabEl.dataset.tabId);
        return;
      }
      const tabEl = event.target.closest('.tab');
      if (tabEl) setActiveTab(tabEl.dataset.tabId);
    });
    container.addEventListener('auxclick', (event) => {
      if (event.button !== 1 || tabDrag) return;
      const tabEl = event.target.closest('.tab');
      if (!tabEl) return;
      event.preventDefault();
      closeTab(tabEl.dataset.tabId);
    });
    container.addEventListener('contextmenu', (event) => {
      if (tabDrag) { event.preventDefault(); return; }
      const tabEl = event.target.closest('.tab');
      if (!tabEl) return;
      event.preventDefault();
      openTabMenu(tabEl.dataset.tabId, event.clientX, event.clientY);
    });
    // Нативный drag-and-drop отключён: вкладки тянем сами — плавающая копия летит за курсором,
    // остальные плавно расступаются (FLIP) и сверху, и в боковой панели.
    container.addEventListener('dragstart', (event) => event.preventDefault());

    const placeFloat = (drag, clientX, clientY) => {
      const dx = clientX - drag.lastX;
      const dy = clientY - drag.lastY;
      drag.lastX = clientX;
      drag.lastY = clientY;
      // Лёгкий наклон по инерции: вкладка «чувствует» движение, но не улетает.
      drag.tilt += (clamp((isVertical() ? dy : dx) * 0.32, -2.6, 2.6) - drag.tilt) * 0.28;
      const scale = drag.lifted ? 1.045 : 1;
      const x = clientX - drag.grabX;
      const y = clientY - drag.grabY;
      drag.floatEl.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${scale}) rotate(${drag.tilt.toFixed(2)}deg)`;
    };

    const animateReorder = (mutate) => {
      const nodes = $$('.tab', container).filter((node) => node !== tabDrag.placeholder);
      const before = new Map();
      for (const node of nodes) {
        if (typeof node.getAnimations === 'function') {
          for (const anim of node.getAnimations()) { try { anim.cancel(); } catch { /* ignore */ } }
        }
        before.set(node, node.getBoundingClientRect());
      }
      mutate();
      if (!canAnimate() || typeof Element.prototype.animate !== 'function') return;
      for (const node of nodes) {
        const after = node.getBoundingClientRect();
        const prev = before.get(node);
        const dx = prev.left - after.left;
        const dy = prev.top - after.top;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
        try {
          node.animate(
            [{ transform: `translate3d(${dx}px, ${dy}px, 0)` }, { transform: 'translate3d(0, 0, 0)' }],
            { duration: 210, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' }
          );
        } catch { /* ignore */ }
      }
    };

    const reorderByPointer = (drag, clientX, clientY) => {
      const placeholder = drag.placeholder;
      if (!placeholder || !placeholder.parentNode) return;
      const cursor = isVertical() ? clientY : clientX;
      const pinned = placeholder.classList.contains('is-pinned');
      const siblings = $$('.tab', container).filter((node) => node !== placeholder);
      const sameGroup = siblings.filter((node) => node.classList.contains('is-pinned') === pinned);
      if (!sameGroup.length) return;
      let ref = null;
      for (const node of sameGroup) {
        const rect = node.getBoundingClientRect();
        const center = isVertical() ? rect.top + rect.height / 2 : rect.left + rect.width / 2;
        if (center > cursor) { ref = node; break; }
      }
      if (!ref) {
        // Курсор правее (ниже) всех вкладок своей группы — встаём после последней из них,
        // но не перескакиваем в чужую группу (закреплённые всегда идут первыми).
        let next = sameGroup[sameGroup.length - 1].nextElementSibling;
        while (next && next.classList.contains('tab') && next.classList.contains('is-pinned') === pinned) next = next.nextElementSibling;
        ref = next;
      }
      if (ref ? placeholder.nextElementSibling === ref : placeholder === container.lastElementChild) return;
      animateReorder(() => {
        if (ref) container.insertBefore(placeholder, ref);
        else container.appendChild(placeholder);
      });
      drag.changed = true;
    };

    const cleanupActiveDrag = () => {
      const drag = tabDrag;
      if (!drag) return;
      if (drag.floatEl) { try { drag.floatEl.remove(); } catch { /* ignore */ } }
      if (drag.placeholder) drag.placeholder.classList.remove('drag-placeholder');
      container.classList.remove('tabs-dragging');
      document.body.classList.remove('tabs-dragging');
      if (drag.keyHandler) window.removeEventListener('keydown', drag.keyHandler, true);
      if (drag.blurHandler) window.removeEventListener('blur', drag.blurHandler);
      tabDrag = null;
    };

    const finishActiveDrag = (cancelled) => {
      const drag = tabDrag;
      if (!drag || drag.container !== container) return;
      detachWindow();
      cleanupActiveDrag();
      // Клик, который браузер шлёт сразу после mouseup, не должен переключать вкладку.
      tabDragSuppressClick = true;
      setTimeout(() => { tabDragSuppressClick = false; }, 80);
      if (!cancelled) {
        const order = $$('.tab', container).map((node) => node.dataset.tabId).filter(Boolean);
        const byId = new Map(tabs.map((tab) => [tab.id, tab]));
        const ordered = order.map((id) => byId.get(id)).filter(Boolean);
        const changed = ordered.length === tabs.length && ordered.some((tab, index) => tab.id !== tabs[index].id);
        if (changed) {
          // Закреплённые вкладки всегда остаются первыми, порядок внутри групп сохраняется.
          tabs = [...ordered.filter((tab) => tab.pinned), ...ordered.filter((tab) => !tab.pinned)];
          renderTabs();
          scheduleSave();
          return;
        }
      }
      // Перерисовка снимает placeholder-классы и применяет рендеры, отложенные во время перетаскивания.
      renderTabs();
    };

    const beginDrag = (press, event) => {
      if (tabDrag) return;
      const tabEl = press.tabEl;
      if (!tabEl || !tabEl.isConnected) return;
      const rect = tabEl.getBoundingClientRect();
      const floatEl = tabEl.cloneNode(true);
      floatEl.removeAttribute('data-tab-id');
      floatEl.classList.remove('active');
      floatEl.classList.add('tab-float');
      floatEl.style.left = '0px';
      floatEl.style.top = '0px';
      floatEl.style.width = `${rect.width}px`;
      floatEl.style.height = `${rect.height}px`;
      floatEl.style.transform = `translate3d(${rect.left}px, ${rect.top}px, 0)`;
      document.body.appendChild(floatEl);
      tabEl.classList.add('drag-placeholder');
      container.classList.add('tabs-dragging');
      document.body.classList.add('tabs-dragging');
      const drag = {
        container,
        id: press.tabId,
        placeholder: tabEl,
        floatEl,
        pointerId: press.pointerId,
        grabX: press.startX - rect.left,
        grabY: press.startY - rect.top,
        lastX: press.startX,
        lastY: press.startY,
        tilt: 0,
        lifted: false,
        changed: false,
        needsRender: false,
        keyHandler: null,
        blurHandler: null,
      };
      // Масштабируем вокруг точки захвата, чтобы вкладка «росла» под курсором.
      floatEl.style.transformOrigin = `${drag.grabX}px ${drag.grabY}px`;
      tabDrag = drag;
      drag.keyHandler = (ev) => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        ev.stopPropagation();
        finishActiveDrag(true);
      };
      drag.blurHandler = () => finishActiveDrag(true);
      window.addEventListener('keydown', drag.keyHandler, true);
      window.addEventListener('blur', drag.blurHandler);
      requestAnimationFrame(() => {
        if (tabDrag !== drag) return;
        drag.lifted = true;
        floatEl.classList.add('is-lifted');
        placeFloat(drag, drag.lastX, drag.lastY);
      });
      placeFloat(drag, event.clientX, event.clientY);
    };

    const onPointerMove = (event) => {
      if (pending && event.pointerId === pending.pointerId) {
        const dx = event.clientX - pending.startX;
        const dy = event.clientY - pending.startY;
        if (!tabDrag && Math.hypot(dx, dy) < 5) return;
        const press = pending;
        pending = null;
        beginDrag(press, event);
      }
      const drag = tabDrag;
      if (!drag || drag.container !== container || event.pointerId !== drag.pointerId) return;
      if (event.cancelable) event.preventDefault();
      placeFloat(drag, event.clientX, event.clientY);
      reorderByPointer(drag, event.clientX, event.clientY);
    };

    const onPointerUp = (event) => {
      if (pending && event.pointerId === pending.pointerId) {
        pending = null;
        detachWindow();
        return;
      }
      if (tabDrag && tabDrag.container === container && event.pointerId === tabDrag.pointerId) {
        finishActiveDrag(false);
      }
    };

    const onPointerCancel = (event) => {
      if (pending && event.pointerId === pending.pointerId) {
        pending = null;
        detachWindow();
        return;
      }
      if (tabDrag && tabDrag.container === container && event.pointerId === tabDrag.pointerId) {
        finishActiveDrag(true);
      }
    };

    const detachWindow = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };

    container.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || tabDrag || pending) return;
      // Кнопки закрытия и звука работают как обычные клики, с них перетаскивание не начинаем.
      if (event.target.closest('[data-action], button')) return;
      const tabEl = event.target.closest('.tab');
      if (!tabEl || !container.contains(tabEl)) return;
      pending = {
        tabId: tabEl.dataset.tabId,
        tabEl,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
      };
      window.addEventListener('pointermove', onPointerMove, { passive: false });
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
    });
  }

  function bindTopTabScroll() {
    if (!el.topTabsLeft || !el.topTabsRight) return;
    el.topTabsLeft.addEventListener('click', () => scrollTabsBy(-1));
    el.topTabsRight.addEventListener('click', () => scrollTabsBy(1));
    el.topTabs.addEventListener('scroll', scheduleTabScrollUpdate, { passive: true });
    el.topTabs.addEventListener('wheel', (event) => {
      if (state.settings.layout.tabPosition !== 'top') return;
      if (el.topTabs.scrollWidth <= el.topTabs.clientWidth + 2) return;
      if (event.ctrlKey) return;
      let delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      if (event.deltaMode === 1) delta *= 32;
      else if (event.deltaMode === 2) delta *= el.topTabs.clientWidth;
      if (!delta) return;
      event.preventDefault();
      el.topTabs.scrollLeft += delta;
      scheduleTabScrollUpdate();
    }, { passive: false });
    if (typeof ResizeObserver !== 'undefined') {
      tabsResizeObserver = new ResizeObserver(scheduleTabScrollUpdate);
      tabsResizeObserver.observe(el.topTabs);
      if (el.topTabsShell) tabsResizeObserver.observe(el.topTabsShell);
    }
    window.addEventListener('resize', scheduleTabScrollUpdate, { passive: true });
    scheduleTabScrollUpdate();
  }

  function bindOmnibox() {
    el.omniboxInput.addEventListener('focus', () => {
      const tab = activeTab();
      const raw = tab && tab.url ? tab.url : '';
      omniboxState.editing = true;
      omniboxState.mode = 'nav';
      omniboxState.initialUrl = raw;
      el.omniboxInput.value = raw;
      setTimeout(() => { try { el.omniboxInput.select(); } catch { /* ignore */ } }, 0);
      openOmniboxPanel();
    });

    el.omniboxInput.addEventListener('input', () => {
      omniboxState.editing = true;
      omniboxState.mode = 'query';
      openOmniboxPanel();
    });

    el.omniboxInput.addEventListener('blur', () => {
      setTimeout(() => {
        if (document.activeElement === el.omniboxInput) return;
        if (omniboxState.editing) {
          omniboxState.editing = false;
          omniboxState.mode = 'nav';
          hideOmniboxPanel();
          syncOmniboxFromTab();
        }
      }, 90);
    });

    el.omniboxInput.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (el.omniboxPanel.hidden) openOmniboxPanel();
        if (el.omniboxPanel.hidden) return;
        event.preventDefault();
        event.stopPropagation();
        const count = omniboxState.items.length;
        if (!count) return;
        const dir = event.key === 'ArrowDown' ? 1 : -1;
        omniboxState.activeIndex = (omniboxState.activeIndex + dir + count) % count;
        omniboxState.moved = true;
        $$('.sug-item', el.omniboxPanel).forEach((node, idx) => {
          node.classList.toggle('active', idx === omniboxState.activeIndex);
          if (idx === omniboxState.activeIndex) node.scrollIntoView({ block: 'nearest' });
        });
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        const openInNew = event.ctrlKey || event.metaKey;
        const value = el.omniboxInput.value.trim();
        const navUnchanged = omniboxState.mode === 'nav' && !omniboxState.moved && value === (omniboxState.initialUrl || '').trim();
        if (!el.omniboxPanel.hidden && omniboxState.activeIndex >= 0 && !navUnchanged) {
          executeSuggestion(omniboxState.items[omniboxState.activeIndex], { newTab: openInNew });
        } else if (navUnchanged) {
          hideOmniboxPanel();
          omniboxState.editing = false;
          try { el.omniboxInput.blur(); } catch { /* ignore */ }
          syncOmniboxFromTab();
        } else {
          submitOmnibox({ newTab: openInNew });
        }
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        if (!el.omniboxPanel.hidden) {
          hideOmniboxPanel();
          // Возвращаем адрес текущей страницы и снимаем фокус.
          omniboxState.editing = false;
          omniboxState.mode = 'nav';
          try { el.omniboxInput.blur(); } catch { /* ignore */ }
          syncOmniboxFromTab();
        } else {
          closeOmniboxAndRevert();
        }
        return;
      }
      if (event.key === 'Tab') {
        hideOmniboxPanel();
      }
    });

    el.omniboxPanel.addEventListener('mousedown', (event) => event.preventDefault());
    el.omniboxPanel.addEventListener('click', (event) => {
      const itemEl = event.target.closest('[data-sug-index]');
      if (!itemEl) return;
      const index = Number(itemEl.dataset.sugIndex);
      executeSuggestion(omniboxState.items[index], { newTab: event.ctrlKey || event.metaKey });
    });
    el.omniboxPanel.addEventListener('mousemove', (event) => {
      const itemEl = event.target.closest('[data-sug-index]');
      if (!itemEl) return;
      const index = Number(itemEl.dataset.sugIndex);
      if (index === omniboxState.activeIndex) return;
      omniboxState.activeIndex = index;
      omniboxState.moved = true;
      $$('.sug-item', el.omniboxPanel).forEach((node, idx) => node.classList.toggle('active', idx === index));
    });

    el.zoomBadge.addEventListener('click', resetZoom);
  }

  function bindStartPage() {
    el.startPage.addEventListener('click', (event) => {
      const sugEl = event.target.closest('#start-suggest .sug-item');
      if (sugEl) {
        event.preventDefault();
        const item = startSuggestState.items[Number(sugEl.dataset.sugIndex)];
        chooseStartSuggestion(item, { newTab: event.ctrlKey || event.metaKey });
        return;
      }
      const editBtn = event.target.closest('#start-edit-btn');
      if (editBtn) {
        linksEditing = !linksEditing;
        renderStartPage();
        if (linksEditing) {
          const first = $('.ql-tile:not(.ql-add)', el.startPage);
          if (first) first.focus();
        }
        return;
      }
      const actionEl = event.target.closest('[data-action]');
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      const id = actionEl.dataset.id;
      const openInNew = event.ctrlKey || event.metaKey;
      if (action === 'open-private') {
        api.window.openPrivate();
      } else if (action === 'quick-add') {
        openQuickLinkModal(null);
      } else if (action === 'quick-remove') {
        event.stopPropagation();
        if (removeQuickLink(id)) toast('Ссылка удалена', 'info', 'trash');
      } else if (action === 'quick-open') {
        const link = state.settings.start.quickLinks.find((l) => l.id === id);
        if (!link) return;
        if (linksEditing) {
          openQuickLinkModal(id);
        } else if (openInNew) {
          newTab({ url: link.url, focusWeb: true });
        } else {
          linksEditing = false;
          navigateActive(link.url, { focus: true });
        }
      }
    });

    el.startPage.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const actionEl = event.target.closest('[data-action="quick-open"]');
      if (!actionEl || linksEditing) return;
      event.preventDefault();
      const link = state.settings.start.quickLinks.find((l) => l.id === actionEl.dataset.id);
      if (link) newTab({ url: link.url, focusWeb: true });
    });

    el.startPage.addEventListener('input', (event) => {
      if (event.target.id === 'start-search-input') onStartSearchInput();
    });
    el.startPage.addEventListener('keydown', (event) => {
      if (event.target.id === 'start-search-input') onStartSearchKeydown(event);
    });
    el.startPage.addEventListener('focusin', onStartSearchFocus);
    el.startPage.addEventListener('focusout', onStartSearchBlur);
    el.startPage.addEventListener('mousedown', (event) => {
      // Клик по подсказке не должен уводить фокус из поля поиска.
      if (event.target.closest('#start-suggest')) event.preventDefault();
    });

    el.startPage.addEventListener('submit', (event) => {
      const form = event.target.closest('#start-search');
      if (!form) return;
      event.preventDefault();
      closeStartSuggestions();
      const input = $('#start-search-input', form);
      const raw = input ? input.value.trim() : '';
      if (!raw) return;
      if (input) { input.value = ''; input.blur(); }
      linksEditing = false;
      const parsed = normalizeInput(raw);
      if (!parsed) return;
      if (parsed.type === 'url') navigateActive(parsed.url, { focus: true });
      else if (parsed.type === 'search') navigateActive(searchUrl(parsed.query), { focus: true });
      else renderStartPage();
    });
  }

  function bindEvents() {
    // Окно
    el.winMin.addEventListener('click', () => api.window.minimize());
    el.winMax.addEventListener('click', () => api.window.toggleMaximize());
    el.winClose.addEventListener('click', () => { saveNow(); api.window.close(); });

    // Вкладки
    el.topNewtab.addEventListener('click', () => { linksEditing = false; newTab({ focusStart: true }); });
    el.sidebarNewtab.addEventListener('click', () => { linksEditing = false; newTab({ focusStart: true }); });
    el.sidebarCollapse.addEventListener('click', () => {
      state.settings.layout.sidebarCollapsed = !state.settings.layout.sidebarCollapsed;
      applySettings();
      scheduleSave();
    });
    bindTabStrip(el.topTabs);
    bindTabStrip(el.sidebarTabs);
    bindTopTabScroll();

    // Панель инструментов
    el.navBack.addEventListener('click', goBack);
    el.navForward.addEventListener('click', goForward);
    el.navReload.addEventListener('click', () => reloadActive(false));
    el.navHome.addEventListener('click', homeAction);
    el.bookmarkBtn.addEventListener('click', toggleBookmark);
    el.btnMusic.addEventListener('click', () => toggleMusicPanel());
    el.sidebarMusic.addEventListener('click', (event) => {
      if (event.target.closest('[data-music-all]')) {
        toggleMusicPanel(true);
        return;
      }
      const playerBtn = event.target.closest('[data-music-id]');
      if (playerBtn) openMusicPlayer(playerBtn.dataset.musicId);
    });
    el.musicPanel.addEventListener('click', (event) => {
      const actionEl = event.target.closest('[data-music-action]');
      if (actionEl) {
        const action = actionEl.dataset.musicAction;
        if (action === 'close') toggleMusicPanel(false);
        else if (action === 'settings') {
          toggleMusicPanel(false);
          openStudio('custom', 'music');
          setTimeout(() => {
            const anchor = studioBody ? $('[data-path="music.showInSidebar"]', studioBody) : null;
            const group = anchor ? anchor.closest('.s-group') : null;
            if (group) {
              try { group.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch { group.scrollIntoView(); }
            }
          }, 80);
        } else if (action === 'add') openMusicPlayerModal();
        else if (action === 'edit') openMusicPlayerModal(actionEl.dataset.id);
        else if (action === 'delete') confirmRemoveMusicPlayer(actionEl.dataset.id);
        return;
      }
      const card = event.target.closest('[data-music-id]');
      if (card) openMusicPlayer(card.dataset.musicId);
    });
    el.btnDownloads.addEventListener('click', () => toggleDownloads());
    el.sidebarDownloads.addEventListener('click', () => toggleDownloads());
    el.btnStudio.addEventListener('click', toggleStudio);
    el.sidebarStudio.addEventListener('click', toggleStudio);
    if (el.btnExtensions) el.btnExtensions.addEventListener('click', toggleExtensionsStudio);
    if (el.btnVault) el.btnVault.addEventListener('click', () => { if (vaultUI) vaultUI.toggle(); });
    if (el.credentialPrompt) el.credentialPrompt.addEventListener('click', (event) => {
      const button = event.target.closest('[data-cred-action]');
      if (!button) return;
      if (button.dataset.credAction === 'dismiss') hideCredentialPrompt();
      else if (button.dataset.credAction === 'save') saveCapturedCredential();
    });
    if (el.commandPalette && el.paletteInput && el.paletteResults) {
      el.paletteInput.addEventListener('input', () => {
        paletteState.query = el.paletteInput.value;
        paletteState.active = 0;
        renderPalette();
      });
      el.paletteInput.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') {
          if (!paletteState.items.length) return;
          event.preventDefault();
          updatePaletteActive(paletteState.active + 1);
        } else if (event.key === 'ArrowUp') {
          if (!paletteState.items.length) return;
          event.preventDefault();
          updatePaletteActive(paletteState.active - 1);
        } else if (event.key === 'Enter') {
          event.preventDefault();
          runPaletteItem(paletteState.active, event.shiftKey);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeCommandPalette(true);
        }
      });
      el.paletteResults.addEventListener('click', (event) => {
        const item = event.target.closest('[data-palette-index]');
        if (!item) return;
        runPaletteItem(Number(item.dataset.paletteIndex), event.shiftKey);
      });
      el.paletteResults.addEventListener('mousemove', (event) => {
        const item = event.target.closest('[data-palette-index]');
        if (!item) return;
        const index = Number(item.dataset.paletteIndex);
        if (Number.isInteger(index) && index !== paletteState.active) updatePaletteActive(index);
      });
      el.commandPalette.addEventListener('mousedown', (event) => {
        if (event.target === el.commandPalette) { event.preventDefault(); closeCommandPalette(true); }
      });
    }
    if (el.btnPrivate) el.btnPrivate.addEventListener('click', () => api.window.openPrivate());
    if (el.btnPip) el.btnPip.addEventListener('click', () => { toggleActivePictureInPicture(); });
    bindSplitPane();
    if (el.btnAdblock) el.btnAdblock.addEventListener('click', toggleAdblockForSite);
    if (el.btnVpn) el.btnVpn.addEventListener('click', openVpnSettings);
    if (el.btnHistory) el.btnHistory.addEventListener('click', () => toggleHistory());
    if (el.sidebarHistory) el.sidebarHistory.addEventListener('click', () => toggleHistory());
    if (el.btnBookmarks) el.btnBookmarks.addEventListener('click', toggleBookmarksPage);
    if (el.sidebarBookmarks) el.sidebarBookmarks.addEventListener('click', toggleBookmarksPage);
    bindOmnibox();

    // Стартовая
    bindStartPage();

    // Студия
    el.studio.addEventListener('click', onStudioClick);
    el.studio.addEventListener('input', onStudioInput);
    el.studio.addEventListener('change', onStudioChange);

    // Закладки
    const openBookmark = (event) => {
      const chip = event.target.closest('[data-bookmark-url]');
      if (!chip) return;
      const url = chip.dataset.bookmarkUrl;
      if (!url) return;
      if (event.ctrlKey || event.metaKey) newTab({ url, focusWeb: true });
      else navigateActive(url, { focus: true });
    };
    el.bookmarksBar.addEventListener('click', openBookmark);
    el.bookmarksBar.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const chip = event.target.closest('[data-bookmark-url]');
      if (!chip) return;
      event.preventDefault();
      newTab({ url: chip.dataset.bookmarkUrl, focusWeb: true });
    });

    // Экран ошибки
    el.errorPage.addEventListener('click', (event) => {
      const actionEl = event.target.closest('[data-error-action]');
      if (!actionEl) return;
      if (actionEl.dataset.errorAction === 'retry') reloadActive(false);
      else if (actionEl.dataset.errorAction === 'home') homeAction();
    });

    // Поиск по странице
    el.findInput.addEventListener('input', () => runFind(true, false));
    el.findInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        runFind(!event.shiftKey, true);
      } else if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeFindBar();
      }
    });
    el.findNext.addEventListener('click', () => runFind(true, true));
    el.findPrev.addEventListener('click', () => runFind(false, true));
    el.findClose.addEventListener('click', () => closeFindBar());

    // Загрузки: панель и страница загрузок
    el.downloadsPanel.addEventListener('click', async (event) => {
      if (event.target.closest('[data-panel-close]')) {
        toggleDownloads(false);
        return;
      }
      if (event.target.closest('[data-dl-open-page]')) {
        openDownloadsPage();
        return;
      }
      if (event.target.closest('[data-dl-open-folder]')) {
        const res = await api.downloads.openFolder();
        if (res && res.ok === false) toast(res.error || 'Не удалось открыть папку загрузок', 'error', 'alert');
        return;
      }
      const actionEl = event.target.closest('[data-dl-action]');
      if (actionEl) handleDownloadAction(actionEl.dataset.dlAction, actionEl.dataset.id);
    });
    el.downloadsPage.addEventListener('click', async (event) => {
      const pageAction = event.target.closest('[data-dl-page-action]');
      if (pageAction) {
        const action = pageAction.dataset.dlPageAction;
        if (action === 'close') { closeDownloadsPage(); return; }
        if (action === 'open-folder') {
          const res = await api.downloads.openFolder();
          if (res && res.ok === false) toast(res.error || 'Не удалось открыть папку загрузок', 'error', 'alert');
          return;
        }
        if (action === 'clear-finished') {
          const before = downloads.length;
          downloads = downloads.filter((d) => d.state === 'progressing');
          if (downloads.length !== before) { scheduleSave(); renderDownloadsPage(); updateDownloadIndicators(); toast('История загрузок очищена', 'info', 'trash'); }
          return;
        }
      }
      const actionEl = event.target.closest('[data-dl-action]');
      if (actionEl) handleDownloadAction(actionEl.dataset.dlAction, actionEl.dataset.id);
    });

    // Менеджер закладок
    el.bookmarksPage.addEventListener('click', onBookmarksPageClick);
    el.bookmarksPage.addEventListener('input', (event) => {
      if (event.target.id !== 'bm-search') return;
      bookmarksState.query = event.target.value;
      const clearBtn = $('.page-search-clear', el.bookmarksPage);
      if (clearBtn) clearBtn.hidden = !bookmarksState.query;
      const list = $('[data-bm-list]', el.bookmarksPage);
      const focused = document.activeElement === event.target;
      let caret = 0;
      try { caret = event.target.selectionStart || 0; } catch { /* ignore */ }
      renderBookmarksPage();
      if (focused) {
        const search = $('#bm-search', el.bookmarksPage);
        if (search) { try { search.focus(); search.setSelectionRange(caret, caret); } catch { /* ignore */ } }
      }
    });

    // История
    el.historyPanel.addEventListener('click', onHistoryPanelClick);
    el.historyPanel.addEventListener('input', (event) => {
      if (event.target.id !== 'hist-search') return;
      historyState.query = event.target.value;
      const clearBtn = $('.hist-search-clear', el.historyPanel);
      if (clearBtn) clearBtn.hidden = !historyState.query;
      renderHistoryResults();
    });
    el.historyPanel.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const itemEl = event.target.closest('.hist-item');
      if (!itemEl) return;
      event.preventDefault();
      toggleHistory(false);
      newTab({ url: itemEl.dataset.historyUrl, focusWeb: true });
    });

    // Читалка и список для чтения
    if (el.btnReader) el.btnReader.addEventListener('click', toggleReaderMode);
    if (el.readerPage) el.readerPage.addEventListener('click', onReaderPageClick);
    // Переводчик
    if (el.btnTranslate) el.btnTranslate.addEventListener('click', togglePageTranslation);
    if (el.translateBar) el.translateBar.addEventListener('click', onTranslateUiClick);
    if (el.translatePopup) el.translatePopup.addEventListener('click', onTranslateUiClick);
    if (el.btnReading) el.btnReading.addEventListener('click', () => toggleReadingPanel());
    if (el.sidebarReading) el.sidebarReading.addEventListener('click', () => toggleReadingPanel());
    if (el.readingPanel) {
      el.readingPanel.addEventListener('click', onReadingPanelClick);
      el.readingPanel.addEventListener('auxclick', (event) => {
        if (event.button !== 1) return;
        const itemEl = event.target.closest('.rl-item');
        if (!itemEl) return;
        event.preventDefault();
        const item = state.readingList.find((entry) => entry.id === itemEl.dataset.rlId);
        if (item) { toggleReadingPanel(false); newTab({ url: item.url, focusWeb: true }); }
      });
    }

    // Контекстные меню закрываются кликом мимо, прокруткой, потерей фокуса и Esc
    document.addEventListener('mousedown', (event) => {
      if (tabMenuEl && !event.target.closest('.tab-menu')) closeTabMenu();
      if (editMenuEl && !event.target.closest('.edit-menu')) closeEditMenu();
      if (el.translatePopup && !el.translatePopup.hidden && !event.target.closest('#translate-popup')) hideTranslatePopup();
    }, true);
    window.addEventListener('blur', () => { closeTabMenu(); closeEditMenu(); });
    window.addEventListener('focus', () => {
      if (studioOpen && studioSection === 'custom' && api.defaultBrowser) refreshDefaultBrowser();
    });
    window.addEventListener('resize', () => { closeTabMenu(); closeEditMenu(); });
    document.addEventListener('scroll', closeEditMenu, true);
    window.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || !editMenuEl) return;
      event.preventDefault();
      event.stopPropagation();
      closeEditMenu();
    }, true);
    if (api.contextMenu && api.contextMenu.onRequest) api.contextMenu.onRequest(openEditMenu);

    // Модальные окна
    el.modalRoot.addEventListener('click', (event) => {
      if (event.target.matches('[data-modal-backdrop]')) {
        closeModal();
        return;
      }
      if (event.target.closest('[data-modal-close]')) {
        event.preventDefault();
        closeModal();
      }
    });

    // Фон
    el.bgFileInput.addEventListener('change', async () => {
      const file = el.bgFileInput.files && el.bgFileInput.files[0];
      if (file) await handleBgFile(file);
    });

    // Глобальный Escape
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (paletteState.open) {
        event.preventDefault();
        closeCommandPalette(true);
        return;
      }
      if (el.modalRoot.classList.contains('open')) {
        event.preventDefault();
        closeModal();
        return;
      }
      if (tabMenuEl) {
        event.preventDefault();
        closeTabMenu();
        return;
      }
      if (el.translatePopup && !el.translatePopup.hidden) {
        event.preventDefault();
        hideTranslatePopup();
        return;
      }
      if (findState.open) {
        event.preventDefault();
        closeFindBar();
        return;
      }
      if (historyState.open) {
        event.preventDefault();
        toggleHistory(false);
        return;
      }
      if (readingListState.open) {
        event.preventDefault();
        toggleReadingPanel(false);
        return;
      }
      if (vaultUI && vaultUI.isOpen()) {
        event.preventDefault();
        vaultUI.close();
        return;
      }
      if (musicPanelOpen) {
        event.preventDefault();
        toggleMusicPanel(false);
        return;
      }
      if (downloadsOpen) {
        event.preventDefault();
        toggleDownloads(false);
        return;
      }
      if (downloadsPageOpen) {
        event.preventDefault();
        closeDownloadsPage();
        return;
      }
      if (bookmarksState.open) {
        event.preventDefault();
        closeBookmarksPage();
        return;
      }
      if (studioOpen) {
        event.preventDefault();
        closeStudio();
        return;
      }
      if (el.readerPage && !el.readerPage.hidden) {
        event.preventDefault();
        closeReaderMode();
        return;
      }
      if (linksEditing) {
        event.preventDefault();
        linksEditing = false;
        renderStartPage();
      }
    });

    // Сохранение при закрытии (в приватном окне ничего не сохраняем)
    window.addEventListener('beforeunload', () => {
      if (IS_PRIVATE) return;
      try {
        // «Очищать историю при выходе»: перед сохранением обнуляем историю,
        // чтобы на диске она не осталась.
        if (state.settings.privacy && state.settings.privacy.clearHistoryOnExit === true) state.history = [];
        api.store.saveSync(serializeStore());
      } catch { /* ignore */ }
    });

    // События главного процесса
    api.onShortcut((combo) => handleShortcut(combo));
    api.onNewTab((payload) => {
      const url = payload && typeof payload.url === 'string' ? payload.url : '';
      if (url && /^https?:\/\//i.test(url)) newTab({ url, focusWeb: true });
      else { linksEditing = false; newTab({ focusStart: true }); }
    });
    api.onSearchRequest((payload) => {
      const text = payload && payload.text ? String(payload.text).trim() : '';
      if (!text) return;
      newTab({ url: searchUrl(text), focusWeb: true });
    });
    if (api.translate) {
      if (api.translate.onTranslatePage) api.translate.onTranslatePage(() => togglePageTranslation());
      if (api.translate.onTranslateSelection) api.translate.onTranslateSelection(() => translateSelection());
    }
    api.onCrashed(() => {
      const tab = activeTab();
      if (tab && tab.webview) {
        tab.error = { code: 0, description: 'RENDER_PROCESS_GONE', url: tab.url };
        tab.loading = false;
        if (activeTabId === tab.id) { renderErrorPage(); updateToolbar(); }
      }
    });

    api.downloads.onStarted(handleDownloadStarted);
    api.downloads.onProgress(handleDownloadProgress);
    api.downloads.onDone(handleDownloadDone);
    if (api.page && api.page.onViewSource) api.page.onViewSource((payload) => { if (payload && payload.url) openViewSource(payload.url); });
    if (api.page && api.page.onActionResult) api.page.onActionResult((payload) => { if (payload && payload.action) finishPageAction(payload, payload.action); });
    if (api.extensions && api.extensions.onChanged) {
      api.extensions.onChanged((payload) => {
        if (payload && Array.isArray(payload.extensions)) {
          extensionsState.items = payload.extensions;
          extensionsState.loaded = true;
          syncExtensionsUI();
          for (const tab of tabs) {
            if (tab.webview && tab.ready) {
              try { tab.webview.send('lume:store-refresh'); } catch { /* ignore */ }
            }
          }
        }
      });
    }
    if (api.permissions && api.permissions.onChanged) {
      api.permissions.onChanged((payload) => {
        if (payload && Array.isArray(payload.grants)) {
          permissionsState.items = payload.grants;
          permissionsState.loaded = true;
          if (studioOpen && studioSection === 'custom') renderStudioSection({ keepScroll: true });
        }
      });
    }

    api.window.onMaximized((value) => setMaximized(!!value));
    api.window.onFullscreen((value) => document.body.classList.toggle('is-fullscreen', !!value));
    api.window.onActive((value) => {
      windowFocused = !!value;
      syncWindowActivity();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) document.body.classList.add('window-inactive');
      else { syncWindowActivity(); updateClock(); }
    });
  }

  function setMaximized(value) {
    isMaximized = !!value;
    el.winMax.innerHTML = icon(isMaximized ? 'restore' : 'maximize', 15);
    el.winMax.title = isMaximized ? 'Восстановить' : 'Развернуть';
    el.winMax.setAttribute('aria-label', isMaximized ? 'Восстановить' : 'Развернуть');
  }

  /* ------------------------------------------------------------------ */
  /*  Командная палитра и поиск по вкладкам (F2 / Ctrl+Shift+A)          */
  /* ------------------------------------------------------------------ */

  function paletteCommands() {
    const tab = activeTab();
    const commands = [
      { id: 'new-tab', label: 'Новая вкладка', hint: 'Ctrl+T', icon: 'plus', keywords: 'new tab вкладка создать', run: () => { linksEditing = false; newTab({ focusStart: true }); } },
      { id: 'open-file', label: 'Открыть файл…', hint: 'Ctrl+O', icon: 'file', keywords: 'open file html локальный файл открыть ctrl+o', run: () => openFileDialog() },
      { id: 'split', label: tab && tab.split ? 'Закрыть разделение экрана' : 'Разделить экран: вторая страница рядом', hint: 'Ctrl+Shift+S', icon: 'split', keywords: 'split view разделить экран рядом две страницы половина', run: () => toggleSplitView() },
      { id: 'tab-search', label: 'Поиск по вкладкам', hint: 'Ctrl+Shift+A', icon: 'search', keywords: 'tabs вкладки переключить поиск', run: () => openCommandPalette('tabs') },
      { id: 'private', label: 'Приватное окно', hint: 'Ctrl+Shift+N', icon: 'incognito', keywords: 'private инкогнито', run: () => api.window.openPrivate() },
      { id: 'history', label: 'История посещений', hint: 'Ctrl+H', icon: 'history', keywords: 'history история', run: () => toggleHistory(true) },
      { id: 'reader', label: 'Режим чтения', hint: 'F9', icon: 'book', keywords: 'reader читалка чтение статья', run: () => toggleReaderMode() },
      { id: 'translate-page', label: 'Перевести страницу', icon: 'languages', keywords: 'translate перевести перевод страница язык', run: () => togglePageTranslation() },
      { id: 'translate-selection', label: 'Перевести выделенное', icon: 'languages', keywords: 'translate перевести перевод выделенное текст', run: () => translateSelection() },
      { id: 'reading-list', label: 'Список для чтения', icon: 'bookmark-plus', keywords: 'reading list читать позже статья', run: () => toggleReadingPanel(true) },
      { id: 'reading-add', label: 'Добавить страницу в список для чтения', icon: 'bookmark-plus', keywords: 'reading list читать позже сохранить статья', run: () => saveActiveToReadingList() },
      { id: 'downloads', label: 'Загрузки', icon: 'download', keywords: 'downloads загрузки скачать', run: () => toggleDownloads(true) },
      { id: 'downloads-page', label: 'Страница загрузок', icon: 'layers', keywords: 'downloads загрузки докачка пауза история страница', run: () => openDownloadsPage() },
      { id: 'vault', label: 'Пароли', icon: 'key', keywords: 'passwords vault пароли хранилище', run: () => { if (vaultUI) vaultUI.open(true); } },
      { id: 'fill-login', label: 'Заполнить логин и пароль', hint: 'Ctrl+Shift+L', icon: 'log-in', keywords: 'autofill fill login пароль вход автозаполнение подставить', run: () => autofillFromVault() },
      { id: 'music', label: 'Музыка', icon: 'music', keywords: 'music музыка радио', run: () => toggleMusicPanel(true) },
      { id: 'extensions', label: 'Дополнения', icon: 'puzzle', keywords: 'extensions дополнения расширения', run: () => openStudio('extensions') },
      { id: 'studio', label: 'Студия настроек', hint: 'Ctrl+,', icon: 'sliders', keywords: 'settings настройки студия', run: () => openStudio() },
      { id: 'studio-theme', label: 'Студия: темы', icon: 'palette', keywords: 'theme темы студия', run: () => openStudio('theme') },
      { id: 'studio-style', label: 'Студия: шрифты и стиль', icon: 'type', keywords: 'style стиль шрифт', run: () => openStudio('style') },
      { id: 'studio-layout', label: 'Студия: макет и вкладки', icon: 'layout', keywords: 'layout макет вкладки', run: () => openStudio('layout') },
      { id: 'studio-custom', label: 'Студия: свои настройки', icon: 'code', keywords: 'custom своё настройки', run: () => openStudio('custom') },
      { id: 'studio-updates', label: 'Студия: обновления', icon: 'download', keywords: 'updates обновления ota выпуск версия', run: () => openStudio('updates') },
      { id: 'lite', label: 'Переключить лёгкий режим', icon: 'zap', keywords: 'lite лёгкий производительность', run: () => { state.settings.performance.lite = !state.settings.performance.lite; applySettings(); scheduleSave(); toast(state.settings.performance.lite ? 'Лёгкий режим включён' : 'Лёгкий режим выключен', 'info', 'zap'); } },
      { id: 'find', label: 'Найти на странице', hint: 'Ctrl+F', icon: 'search', keywords: 'find поиск страница', run: () => openFindBar() },
      { id: 'reload', label: 'Обновить страницу', hint: 'Ctrl+R', icon: 'refresh', keywords: 'reload обновить', run: () => reloadActive(false) },
      { id: 'bookmark', label: 'Добавить или убрать закладку', hint: 'Ctrl+D', icon: 'star', keywords: 'bookmark закладка', run: () => toggleBookmark() },
      { id: 'bookmarks-manager', label: 'Менеджер закладок', icon: 'bookmark', keywords: 'bookmarks закладки папки импорт экспорт менеджер', run: () => openBookmarksPage() },
      { id: 'screenshot', label: 'Снимок страницы', icon: 'camera', keywords: 'screenshot снимок скриншот страницы', run: () => screenshotActivePage('visible') },
      { id: 'screenshot-full', label: 'Снимок страницы целиком', icon: 'camera', keywords: 'screenshot full снимок скриншот вся страница целиком', run: () => screenshotActivePage('full') },
      { id: 'save-mhtml', label: 'Сохранить страницу (MHTML)', icon: 'file', keywords: 'save mhtml сохранить страницу архив веб', run: () => saveActivePageMhtml() },
      { id: 'view-source', label: 'Посмотреть исходный код страницы', icon: 'code', keywords: 'source view-source исходный код html', run: () => viewSourceActivePage() },
      { id: 'pin-tab', label: tab && tab.pinned ? 'Открепить активную вкладку' : 'Закрепить активную вкладку', icon: 'pin', keywords: 'pin закрепить вкладку', run: () => { const current = activeTab(); if (current) togglePinTab(current.id); } },
      { id: 'rename-tab', label: 'Переименовать активную вкладку', icon: 'edit', keywords: 'rename переименовать вкладку', run: () => { const current = activeTab(); if (current) openRenameTabModal(current.id); } },
      { id: 'mute-tab', label: tab && tab.muted ? 'Включить звук активной вкладки' : 'Выключить звук активной вкладки', icon: tab && tab.muted ? 'volume' : 'volume-x', keywords: 'mute звук вкладки', run: () => { const current = activeTab(); if (current) toggleTabMute(current.id); } },
      { id: 'duplicate-tab', label: 'Дублировать активную вкладку', icon: 'copy', keywords: 'duplicate дублировать вкладку', run: () => { const current = activeTab(); if (current && current.url) newTab({ url: current.url, zoomFactor: current.zoom, focusWeb: true, pinned: current.pinned, titleOverride: current.titleOverride, muted: current.muted }); } },
      { id: 'close-tab', label: 'Закрыть активную вкладку', hint: 'Ctrl+W', icon: 'x', keywords: 'close закрыть вкладку', run: () => closeActiveTab() },
      { id: 'session-snapshot-save', label: 'Сохранить снимок сессии', icon: 'layers', keywords: 'session snapshot снимок сессия сохранить вкладки сессии', run: () => openSessionSnapshotModal() },
      { id: 'session-snapshot-open', label: 'Снимки сессии', icon: 'layers', keywords: 'session snapshot снимок сессия открыть восстановить вкладки', run: () => openSessionSnapshotsListModal() },
    ];
    return IS_PRIVATE ? commands.filter((command) => !['private', 'vault', 'extensions'].includes(command.id)) : commands;
  }

  function paletteTabItems() {
    return tabs.map((tab) => ({
      type: 'tab',
      tabId: tab.id,
      label: tabTitle(tab),
      sub: tab.url ? displayUrl(tab.url) : 'Новая вкладка',
      faviconHtml: faviconHtml(tab, !tab.url, 16),
      keywords: `${tabTitle(tab)} ${tab.url || ''}`.toLowerCase(),
      pinned: !!tab.pinned,
      muted: !!tab.muted,
    }));
  }

  function renderPalette() {
    if (!paletteState.open || !el.commandPalette) return;
    const query = paletteState.query.trim().toLowerCase();
    let items = paletteState.mode === 'tabs'
      ? paletteTabItems()
      : paletteCommands().map((command) => ({ type: 'command', ...command, keywords: `${command.label} ${command.keywords || ''}`.toLowerCase() }));
    if (query) items = items.filter((item) => `${item.label} ${item.sub || ''} ${item.keywords || ''}`.toLowerCase().includes(query));
    paletteState.items = items;
    paletteState.active = clamp(paletteState.active, 0, Math.max(0, items.length - 1));
    if (!items.length) {
      el.paletteResults.innerHTML = `<div class="palette-empty">${icon('search', 20)}<span>Ничего не найдено</span></div>`;
    } else {
      el.paletteResults.innerHTML = items.map((item, index) => {
        const selected = index === paletteState.active;
        const ic = item.type === 'tab' ? item.faviconHtml : icon(item.icon, 16);
        const current = item.type === 'tab' && item.tabId === activeTabId ? '<span class="palette-tag">текущая</span>' : '';
        return `<button type="button" class="palette-item${selected ? ' active' : ''}" data-palette-index="${index}" role="option" aria-selected="${selected}">
          <span class="palette-item-icon">${ic}</span>
          <span class="palette-item-text"><span class="palette-item-label">${esc(item.label)}${current}</span>${item.sub ? `<span class="palette-item-sub">${esc(item.sub)}</span>` : ''}</span>
          ${item.hint ? `<span class="palette-item-hint">${esc(item.hint)}</span>` : ''}
        </button>`;
      }).join('');
    }
    if (el.paletteFoot) {
      el.paletteFoot.innerHTML = paletteState.mode === 'tabs'
        ? `<span>Вкладок: ${items.length} · Enter — перейти · Shift+Enter — закрыть</span><span>Esc — назад</span>`
        : `<span>Команд: ${items.length} · ↑↓ — выбрать · Enter — выполнить</span><span>Ctrl+Shift+A — поиск по вкладкам</span>`;
    }
    const activeEl = $('.palette-item.active', el.paletteResults);
    if (activeEl) { try { activeEl.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ } }
  }

  function updatePaletteActive(index) {
    if (!paletteState.items.length) return;
    paletteState.active = (index + paletteState.items.length) % paletteState.items.length;
    $$('.palette-item', el.paletteResults).forEach((node, idx) => {
      const active = idx === paletteState.active;
      node.classList.toggle('active', active);
      node.setAttribute('aria-selected', String(active));
    });
    const activeEl = $('.palette-item.active', el.paletteResults);
    if (activeEl) { try { activeEl.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ } }
  }

  function openCommandPalette(mode = 'commands') {
    if (!el.commandPalette || el.modalRoot.classList.contains('open')) return;
    paletteState.mode = mode === 'tabs' ? 'tabs' : 'commands';
    paletteState.query = '';
    paletteState.active = 0;
    paletteState.items = [];
    paletteState.open = true;
    hideOmniboxPanel();
    closeTabMenu();
    if (el.paletteInput) {
      el.paletteInput.value = '';
      el.paletteInput.placeholder = paletteState.mode === 'tabs' ? 'Поиск по открытым вкладкам…' : 'Команда или действие…';
      el.paletteInput.setAttribute('aria-label', paletteState.mode === 'tabs' ? 'Поиск по открытым вкладкам' : 'Поиск команд');
    }
    el.commandPalette.hidden = false;
    renderPalette();
    requestAnimationFrame(() => { try { el.paletteInput.focus(); } catch { /* ignore */ } });
  }

  function closeCommandPalette(restoreFocus = false) {
    if (!paletteState.open || !el.commandPalette) return;
    paletteState.open = false;
    paletteState.items = [];
    el.commandPalette.hidden = true;
    el.paletteResults.innerHTML = '';
    if (restoreFocus) {
      const tab = activeTab();
      if (tab && tab.webview && tab.ready) focusWebview(tab);
    }
  }

  function runPaletteItem(index, closeTab = false) {
    const item = paletteState.items[index];
    if (!item) return;
    if (item.type === 'tab') {
      const tabId = item.tabId;
      closeCommandPalette(false);
      if (closeTab) { closeTab(tabId); return; }
      const target = tabs.find((tab) => tab.id === tabId);
      if (target) {
        linksEditing = false;
        setActiveTab(tabId, { focusWeb: true });
      }
      return;
    }
    closeCommandPalette(false);
    try { if (typeof item.run === 'function') item.run(); }
    catch (error) { toast(error.message || 'Не удалось выполнить команду', 'error', 'alert'); }
  }

  /* ------------------------------------------------------------------ */
  /*  Автозаполнение входа из хранилища паролей                          */
  /* ------------------------------------------------------------------ */

  function handleVaultFillResult(payload) {
    if (!payload || typeof payload.requestId !== 'string') return;
    const waiter = vaultFillWaiters.get(payload.requestId);
    if (!waiter) return;
    vaultFillWaiters.delete(payload.requestId);
    waiter(payload);
  }

  function fillTabWithEntry(tab, data) {
    return new Promise((resolve) => {
      if (!tab || !tab.webview || !tab.ready) { resolve({ ok: false, error: 'Страница ещё не готова к заполнению' }); return; }
      const requestId = `vf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
      const timer = setTimeout(() => {
        vaultFillWaiters.delete(requestId);
        resolve({ ok: false, error: 'Страница не ответила — возможно, форма входа внутри iframe' });
      }, 1800);
      vaultFillWaiters.set(requestId, (result) => { clearTimeout(timer); resolve(result); });
      try {
        tab.webview.send('lume:vault-fill', {
          requestId,
          username: data.username || '',
          password: data.password || '',
          totp: data.totp || '',
        });
      } catch {
        clearTimeout(timer);
        vaultFillWaiters.delete(requestId);
        resolve({ ok: false, error: 'Не удалось связаться со страницей' });
      }
    });
  }

  async function fillVaultEntry(entry) {
    if (IS_PRIVATE || !entry) return;
    const tab = activeTab();
    if (!tab || !tab.url || !tab.webview || !/^https?:\/\//i.test(tab.url)) {
      toast('Откройте страницу с формой входа', 'info', 'key');
      return;
    }
    let totpCode = '';
    let totpSeconds = 0;
    if (entry.totp) {
      try {
        const res = await api.vault.totp(entry.totp);
        if (res && res.ok) { totpCode = res.code; totpSeconds = res.remaining; }
      } catch { /* поле 2FA просто не заполним */ }
    }
    const result = await fillTabWithEntry(tab, { username: entry.username || '', password: entry.password || '', totp: totpCode });
    if (!result || !result.ok) {
      toast((result && result.error) || 'Не удалось подставить данные', 'error', 'alert');
      return;
    }
    const parts = [];
    if (result.usernameFilled) parts.push('логин');
    if (result.passwordFilled) parts.push('пароль');
    if (result.totpFilled) parts.push('код 2FA');
    if (entry.totp && totpCode && !result.totpFilled) {
      // На странице нет поля для кода — кладём его в буфер, чтобы можно было вставить вручную.
      try {
        const copied = await api.vault.copy(totpCode);
        if (copied && copied.ok) parts.push(`код 2FA — в буфере (${totpSeconds} с)`);
      } catch { /* ignore */ }
    }
    try { api.vault.touch(); } catch { /* ignore */ }
    if (parts.length) toast(`Подставлено: ${parts.join(', ')}`, 'success', 'key');
    else toast('Поля входа заполнены', 'success', 'key');
  }

  function openVaultFillChooser(entries, host) {
    if (vaultUI && vaultUI.isOpen()) vaultUI.close();
    const rows = entries.map((entry, index) => `<button type="button" class="vault-fill-option" data-fill-index="${index}">
        <span class="vault-fill-option-main"><span class="vault-fill-option-title">${esc(entry.title || hostOf(entry.url) || 'Без названия')}</span><span class="vault-fill-option-sub">${esc(entry.username || 'Без логина')}${entry.totp ? ' · 2FA' : ''}</span></span>
        <span class="vault-fill-option-go">${icon('log-in', 15)}</span>
      </button>`).join('');
    showModal(modalShell({
      iconName: 'key',
      title: 'Заполнить вход',
      sub: `Сохранённые данные для ${host || 'этого сайта'}`,
      body: `<div class="vault-fill-list">${rows}</div>`,
      actions: '<span class="spacer"></span><button type="button" class="btn" data-modal-close>Отмена</button>',
    }), (modal) => {
      modal.addEventListener('click', (event) => {
        const option = event.target.closest('[data-fill-index]');
        if (!option) return;
        const entry = entries[Number(option.dataset.fillIndex)];
        closeModal();
        if (entry) fillVaultEntry(entry);
      });
    });
  }

  async function autofillFromVault() {
    if (IS_PRIVATE) return;
    const tab = activeTab();
    if (!tab || !tab.url || !tab.webview || !/^https?:\/\//i.test(tab.url)) {
      toast('Откройте страницу с формой входа', 'info', 'key');
      return;
    }
    let list;
    try { list = await api.vault.list(); } catch { list = null; }
    if (!list || !list.ok) {
      const locked = !!(list && list.locked);
      if (vaultUI) vaultUI.open(true);
      toast(locked ? 'Разблокируйте хранилище и повторите Ctrl+Shift+L' : 'Создайте хранилище паролей, чтобы подставлять вход', 'info', 'lock');
      return;
    }
    const host = hostOf(tab.url).toLowerCase().replace(/^www\./, '');
    const matches = (list.entries || []).filter((entry) => {
      const entryHost = hostOf(entry.url).toLowerCase().replace(/^www\./, '');
      if (!entryHost || !host) return false;
      return entryHost === host || host.endsWith(`.${entryHost}`) || entryHost.endsWith(`.${host}`);
    });
    if (!matches.length) {
      toast(`Для ${host || 'этого сайта'} нет сохранённых паролей`, 'info', 'key');
      return;
    }
    if (matches.length === 1) { await fillVaultEntry(matches[0]); return; }
    openVaultFillChooser(matches, host);
  }

  /* ------------------------------------------------------------------ */
  /*  Предложение сохранить пароль после входа на сайт                   */
  /* ------------------------------------------------------------------ */

  function hideCredentialPrompt() {
    if (credentialPromptTimer) { clearTimeout(credentialPromptTimer); credentialPromptTimer = null; }
    credentialPromptData = null;
    if (el.credentialPrompt) {
      el.credentialPrompt.hidden = true;
      el.credentialPrompt.innerHTML = '';
    }
  }

  function renderCredentialPrompt() {
    if (!el.credentialPrompt || !credentialPromptData) return;
    const credential = credentialPromptData;
    const sub = [credential.host, credential.username].filter(Boolean).join(' · ');
    el.credentialPrompt.innerHTML = `<span class="cred-prompt-icon">${icon('key', 18)}</span>
      <span class="cred-prompt-text"><span class="cred-prompt-title">Сохранить пароль?</span><span class="cred-prompt-sub" title="${esc(sub)}">${esc(sub || 'Вход на сайт')}</span></span>
      <span class="cred-prompt-actions"><button type="button" class="btn" data-cred-action="dismiss">Не сейчас</button><button type="button" class="btn primary" data-cred-action="save">Сохранить</button></span>`;
    el.credentialPrompt.hidden = false;
    if (credentialPromptTimer) clearTimeout(credentialPromptTimer);
    credentialPromptTimer = setTimeout(hideCredentialPrompt, 60000);
  }

  function handleCredentialCapture(payload) {
    if (IS_PRIVATE || !el.credentialPrompt || !payload || typeof payload !== 'object') return;
    let urlObj;
    try { urlObj = new URL(String(payload.url || '')); } catch { return; }
    if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') return;
    const password = typeof payload.password === 'string' ? payload.password.slice(0, 2048) : '';
    if (!password) return;
    const credential = {
      origin: urlObj.origin,
      host: (typeof payload.host === 'string' && payload.host ? payload.host : urlObj.hostname).toLowerCase().slice(0, 255),
      url: urlObj.href.slice(0, 2048),
      username: typeof payload.username === 'string' ? payload.username.slice(0, 512) : '',
      password,
      title: typeof payload.title === 'string' ? payload.title.slice(0, 200) : '',
    };
    const key = `${credential.origin}\u0000${credential.username}\u0000${credential.password}`;
    const now = Date.now();
    if (key === lastCredentialKey && now - lastCredentialAt < 15000) return;
    lastCredentialKey = key;
    lastCredentialAt = now;
    credentialPromptData = credential;
    renderCredentialPrompt();
  }

  async function saveCapturedCredential() {
    const credential = credentialPromptData;
    hideCredentialPrompt();
    if (!credential || !vaultUI || typeof vaultUI.saveCredential !== 'function') return;
    try { await vaultUI.saveCredential(credential); }
    catch (error) { toast(error.message || 'Не удалось сохранить пароль', 'error', 'alert'); }
  }

  /* ------------------------------------------------------------------ */
  /*  Старт                                                              */
  /* ------------------------------------------------------------------ */

  function hydrateStatic() {
    $$('[data-icon]').forEach((node) => { node.innerHTML = icon(node.dataset.icon, Number(node.dataset.size) || 18); });
    $$('[data-logo]').forEach((node) => { node.innerHTML = logo(Number(node.dataset.logo) || 22); });
    setMaximized(false);
  }

  function applyPrivateChrome() {
    if (!IS_PRIVATE) return;
    document.body.classList.add('private-mode');
    const note = $('#titlebar-note');
    if (note) note.hidden = true;
    const divider = $('.brand-divider');
    if (divider) divider.hidden = true;
    const badge = $('#private-badge');
    if (badge) {
      badge.innerHTML = `${icon('incognito', 13)}<span>Приватное окно</span>`;
      badge.hidden = false;
    }
    if (el.tabrowHintText) el.tabrowHintText.textContent = 'Приватный режим';
    if (el.btnVault) el.btnVault.hidden = true;
  }

  function createInitialTabs() {
    const s = state.settings;
    const savedTabs = s.behavior.startup === 'restore' && storeSession && Array.isArray(storeSession.tabs) ? storeSession.tabs : null;
    if (savedTabs && savedTabs.length) {
      const slice = savedTabs.slice(0, 500);
      const activeIndex = clamp(Number.isInteger(storeSession.activeIndex) ? storeSession.activeIndex : 0, 0, slice.length - 1);
      // Ленивое восстановление: сразу загружается только активная вкладка,
      // остальные ждут в памяти в виде адреса и заголовка и откроются при клике.
      slice.forEach((saved, index) => {
        if (saved && typeof saved.url === 'string' && isOpenableUrl(saved.url) && saved.url !== 'about:blank') {
          const zoom = Number.isFinite(saved.zoom) && saved.zoom >= 0.5 && saved.zoom <= 2 ? saved.zoom : null;
          const isActive = index === activeIndex;
          const record = newTabRecord({
            url: saved.url, zoomFactor: zoom, title: typeof saved.title === 'string' ? saved.title : '',
            favicon: isSafeFavicon(saved.favicon) ? saved.favicon : '',
            suspended: !isActive,
            pinned: saved.pinned === true,
            titleOverride: typeof saved.titleOverride === 'string' ? saved.titleOverride : '',
            muted: saved.muted === true,
          });
          if (!isActive) record.lastActiveAt = Date.now() - (slice.length - index) * 1000;
        } else {
          newTabRecord({
            pinned: saved && saved.pinned === true,
            titleOverride: saved && typeof saved.titleOverride === 'string' ? saved.titleOverride : '',
            muted: saved && saved.muted === true,
          });
        }
      });
      if (!tabs.length) newTabRecord({});
      const target = tabs[clamp(activeIndex, 0, tabs.length - 1)];
      setActiveTab(target.id, { initial: true });
    } else {
      newTabRecord({});
      setActiveTab(tabs[0].id, { initial: true });
    }
  }

  async function boot() {
    hydrateStatic();
    applyPrivateChrome();
    initStudioShell();
    let saved = {};
    try {
      [saved, appInfo] = await Promise.all([api.store.load(), api.app.info()]);
    } catch (error) {
      console.warn('[Lume] Не удалось загрузить состояние', error);
      saved = {};
    }
    const hadPerformance = !!(saved && saved.settings && typeof saved.settings === 'object' && saved.settings.performance);
    downloadsDirPath = (appInfo && appInfo.downloads) || '';
    downloadsDefaultDir = (appInfo && appInfo.defaultDownloads) || downloadsDirPath;
    applyLoadedStore(saved);
    if (!hadPerformance && appInfo && appInfo.lowEnd) {
      state.settings.performance.lite = true;
      state.settings.performance.maxLiveTabs = 3;
    }
    applySeasonalTheme({ silent: true });
    bindEvents();
    bindStaticMisc();
    bindFileDrop();
    applySettings({ initial: true });
    createInitialTabs();
    renderAll();
    // Lume запущен как браузер по умолчанию со ссылкой: открываем её вкладкой.
    const launchUrls = appInfo && appInfo.launchedWith && Array.isArray(appInfo.launchedWith.urls) ? appInfo.launchedWith.urls : [];
    if (!IS_PRIVATE && launchUrls.length) {
      const first = launchUrls[0];
      const current = activeTab();
      if (current && !current.url) navigateActive(first, { focus: true });
      else newTab({ url: first, focusWeb: true });
      for (const extra of launchUrls.slice(1)) newTab({ url: extra, focusWeb: true });
    }
    try { setMaximized(await api.window.isMaximized()); } catch { /* ignore */ }
    updateClock();
    setInterval(updateClock, 15000);
    setInterval(maybeSuspendTabs, 30000);
    setInterval(syncAudioIndicators, 1000);
    syncWindowActivity();
    // Список дополнений подтягиваем после отрисовки, чтобы не задерживать старт.
    if (!IS_PRIVATE) { refreshExtensions(); refreshPermissions(); }
    loadAdblockInfo();
    if (api.byedpi && api.byedpi.onChanged) api.byedpi.onChanged(applyByedpiStatus);
    if (api.tor && api.tor.onChanged) api.tor.onChanged(applyTorStatus);
    if (api.vpn && api.vpn.onChanged) api.vpn.onChanged(applyVpnStatus);
    if (!IS_PRIVATE) refreshVpn();
    if (api.autostart && api.autostart.onChanged) api.autostart.onChanged(applyAutostartStatus);
    if (api.updater && api.updater.onChanged) api.updater.onChanged(applyUpdaterStatus);
    if (api.defaultBrowser && api.defaultBrowser.onChanged) api.defaultBrowser.onChanged(applyDefaultBrowserStatus);
    if (appInfo && appInfo.launchedWith && appInfo.launchedWith.updated) {
      toast(`Lume обновлён до версии ${appInfo.version}`, 'success', 'sparkles');
    }
    // После старта сохраняем актуальную сессию.
    scheduleSave();
  }

  function bindStaticMisc() {
    // Двойной клик по пустому месту панели вкладок — новая вкладка (как в больших браузерах).
    $('#top-tabrow').addEventListener('dblclick', (event) => {
      if (event.target.closest('.tab') || event.target.closest('button')) return;
      linksEditing = false;
      newTab({ focusStart: true });
    });
  }

  if (!IS_PRIVATE && window.LumeVaultUI && api.vault) {
    vaultUI = window.LumeVaultUI.create({
      api, icon, esc, toast, modalShell, showModal, closeModal, openConfirmModal,
      fillEntry: (entry) => fillVaultEntry(entry),
      onBeforeOpen: () => {
        if (studioOpen) closeStudio();
        if (musicPanelOpen) toggleMusicPanel(false);
        if (downloadsOpen) toggleDownloads(false);
        if (historyState.open) toggleHistory(false);
        closeBookmarksPage();
        closeDownloadsPage();
        hideOmniboxPanel();
        closeTabMenu();
      },
      onOpenChange: (isOpen) => {
        if (!el.btnVault) return;
        el.btnVault.classList.toggle('active', !!isOpen);
        el.btnVault.setAttribute('aria-pressed', String(!!isOpen));
      },
    });
    vaultUI.init();
  } else {
    vaultUI = { toggle() {}, open() {}, close() {}, isOpen() { return false; }, init() {} };
  }

  boot().catch((error) => {
    console.error('[Lume] Ошибка запуска', error);
    el.toasts.innerHTML = `<div class="toast error"><span class="toast-icon">${icon('alert', 14)}</span><span>Не удалось запустить Lume: ${esc(error.message || error)}</span></div>`;
  });

  /* ------------------------------------------------------------------ */
  /*  Декоративные эффекты фона: параллакс от курсора и плавающие частицы */
  /* ------------------------------------------------------------------ */
  (function initAmbientFx() {
    const ambient = document.querySelector('.ambient');
    const backdrop = document.getElementById('backdrop');
    if (!ambient || !backdrop) return;

    let targetX = 0, targetY = 0, curX = 0, curY = 0;
    let rafId = null;

    function onPointerMove(e) {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      targetX = (e.clientX / w - 0.5) * 2;
      targetY = (e.clientY / h - 0.5) * 2;
      if (!rafId) rafId = requestAnimationFrame(tick);
    }

    function tick() {
      curX += (targetX - curX) * 0.06;
      curY += (targetY - curY) * 0.06;
      ambient.style.transform = `translate3d(${(-curX * 18).toFixed(2)}px, ${(-curY * 14).toFixed(2)}px, 0)`;
      if (Math.abs(targetX - curX) > 0.001 || Math.abs(targetY - curY) > 0.001) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    }

    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Лёгкий слой плавающих частиц-звёзд поверх фона.
    const particleLayer = document.createElement('div');
    particleLayer.className = 'ambient-particles';
    particleLayer.setAttribute('aria-hidden', 'true');
    const COUNT = 36;
    for (let i = 0; i < COUNT; i++) {
      const p = document.createElement('span');
      p.className = 'ambient-particle';
      const size = (Math.random() * 2.2 + 1).toFixed(2);
      p.style.left = `${(Math.random() * 100).toFixed(2)}%`;
      p.style.top = `${(Math.random() * 100).toFixed(2)}%`;
      p.style.width = `${size}px`;
      p.style.height = `${size}px`;
      p.style.animationDuration = `${(Math.random() * 14 + 10).toFixed(2)}s`;
      p.style.animationDelay = `-${(Math.random() * 18).toFixed(2)}s`;
      p.style.opacity = (Math.random() * 0.5 + 0.25).toFixed(2);
      particleLayer.appendChild(p);
    }
    backdrop.appendChild(particleLayer);
  })();
})();
