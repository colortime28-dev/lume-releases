/* Lume · конфигурация: шрифты, поисковики, темы, настройки по умолчанию и схема Студии */
(function () {
  const clone = (value) => JSON.parse(JSON.stringify(value));

  const isPlainObject = (v) => v && typeof v === 'object' && !Array.isArray(v);

  function mergeDeep(base, patch) {
    if (!isPlainObject(patch)) return patch === undefined ? clone(base) : clone(patch);
    const out = isPlainObject(base) ? { ...base } : {};
    for (const key of Object.keys(patch)) {
      const value = patch[key];
      if (isPlainObject(value) && isPlainObject(out[key])) out[key] = mergeDeep(out[key], value);
      else out[key] = clone(value);
    }
    return out;
  }

  const FONTS = {
    manrope: { name: 'Manrope', stack: "'Manrope', 'Segoe UI', sans-serif" },
    unbounded: { name: 'Unbounded', stack: "'Unbounded', 'Manrope', sans-serif" },
    segoe: { name: 'Segoe UI', stack: "'Segoe UI', 'Manrope', sans-serif" },
    georgia: { name: 'Georgia', stack: "Georgia, 'Times New Roman', serif" },
    bahnschrift: { name: 'Bahnschrift', stack: "Bahnschrift, 'Segoe UI', sans-serif" },
    trebuchet: { name: 'Trebuchet MS', stack: "'Trebuchet MS', 'Segoe UI', sans-serif" },
    cascadia: { name: 'Cascadia Mono', stack: "'Cascadia Mono', Consolas, monospace" },
    comic: { name: 'Comic Sans MS', stack: "'Comic Sans MS', 'Segoe UI', cursive" },
  };

  const ENGINES = {
    google: { name: 'Google', url: 'https://www.google.com/search?q=%s', glyph: 'G', color: '#4285F4' },
    yandex: { name: 'Яндекс', url: 'https://yandex.ru/search/?text=%s', glyph: 'Я', color: '#FC3F1D' },
    duckduckgo: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=%s', glyph: 'D', color: '#DE5833' },
    bing: { name: 'Bing', url: 'https://www.bing.com/search?q=%s', glyph: 'b', color: '#008373' },
    custom: { name: 'Свой поиск', url: '', glyph: '?', color: '' },
  };

  const MUSIC_PLAYERS = [
    { id: 'yandex', name: 'Яндекс Музыка', url: 'https://music.yandex.ru/', emoji: '🎵', color: '#ffdb4d', hosts: ['music.yandex.ru', 'music.yandex.com', 'music.yandex.by', 'music.yandex.kz', 'music.yandex.uz'] },
    { id: 'vk', name: 'VK Музыка', url: 'https://vk.com/music', emoji: '🎶', color: '#3b82f6', hosts: ['vk.com', 'vk.ru', 'm.vk.com', 'm.vk.ru'], paths: ['/music', '/audio', '/audios'] },
    { id: 'youtube', name: 'YouTube Music', url: 'https://music.youtube.com/', emoji: '▶️', color: '#ff3b4e', hosts: ['music.youtube.com'] },
    { id: 'spotify', name: 'Spotify', url: 'https://open.spotify.com/', emoji: '🟢', color: '#1db954', hosts: ['open.spotify.com', 'spotify.com'] },
    { id: 'soundcloud', name: 'SoundCloud', url: 'https://soundcloud.com/', emoji: '☁️', color: '#ff6a1a', hosts: ['soundcloud.com', 'm.soundcloud.com'] },
    { id: 'zvuk', name: 'Звук', url: 'https://zvuk.com/', emoji: '🔊', color: '#8b5cf6', hosts: ['zvuk.com'] },
    { id: 'deezer', name: 'Deezer', url: 'https://www.deezer.com/', emoji: '🎧', color: '#a855f7', hosts: ['deezer.com'] },
    { id: 'apple', name: 'Apple Music', url: 'https://music.apple.com/', emoji: '🍎', color: '#fa2d48', hosts: ['music.apple.com'] },
  ];

  const MUSIC_DEFAULT_ENABLED = ['yandex', 'vk', 'youtube', 'spotify', 'soundcloud', 'zvuk'];

  // Языки, на которые умеет переводить встроенный переводчик Lume.
  const TRANSLATE_LANGS = [
    { id: 'ru', label: 'Русский' },
    { id: 'en', label: 'English' },
    { id: 'uk', label: 'Українська' },
    { id: 'de', label: 'Deutsch' },
    { id: 'fr', label: 'Français' },
    { id: 'es', label: 'Español' },
    { id: 'it', label: 'Italiano' },
    { id: 'pl', label: 'Polski' },
    { id: 'tr', label: 'Türkçe' },
    { id: 'kk', label: 'Қазақша' },
    { id: 'zh-CN', label: '中文（简体）' },
    { id: 'ja', label: '日本語' },
    { id: 'ko', label: '한국어' },
  ];

  const QUICK_LINKS = [
    { id: 'ql-youtube', title: 'YouTube', url: 'https://www.youtube.com', emoji: '▶️' },
    { id: 'ql-github', title: 'GitHub', url: 'https://github.com', emoji: '🐙' },
    { id: 'ql-wiki', title: 'Википедия', url: 'https://ru.wikipedia.org', emoji: '🌐' },
    { id: 'ql-telegram', title: 'Telegram', url: 'https://web.telegram.org', emoji: '✈️' },
    { id: 'ql-habr', title: 'Хабр', url: 'https://habr.com', emoji: '💡' },
    { id: 'ql-music', title: 'Музыка', url: 'https://music.yandex.ru', emoji: '🎧' },
  ];

  const DEFAULT_THEME = {
    accent: '#7c6cff',
    accent2: '#22d3ee',
    onAccent: '#ffffff',
    windowBg: '#070b16',
    windowBg2: '#11132b',
    bgAngle: 135,
    backgroundType: 'aurora', // aurora | gradient | solid | image
    bgImage: '',
    bgDim: 30,
    bgBlur: 0,
    surface: '#141c31',
    surfaceOpacity: 0.72,
    text: '#f2f5ff',
    muted: '#94a3b8',
    border: '#ffffff',
    borderOpacity: 0.1,
    activeTabBg: '#ffffff',
    activeTabOpacity: 0.12,
    activeTabText: '#ffffff',
    radius: 18,
    buttonRadius: 12,
    borderWidth: 1,
    blur: 26,
    shadow: 55,
    iconStroke: 1.8,
    fontUi: 'manrope',
    fontDisplay: 'unbounded',
    fontSize: 14,
    letterSpacing: 0,
    uppercaseTabs: false,
    density: 'comfortable', // compact | comfortable | spacious
    noise: true,
    glow: true,
    glowStrength: 75,
    animations: true,
    orbAnimation: false, // движение цветных пятен (заметно нагружает GPU)
    decor: '', // тематические украшения: '' | auto | newyear | winter | halloween
    seasonal: false, // при запуске включать праздничную тему по календарю
    opacity: 100,
  };

  const THEME_PRESETS = [
    {
      id: 'aurora',
      name: 'Аврора',
      tagline: 'Неоновая классика',
      theme: {
        accent: '#7c6cff', accent2: '#22d3ee', onAccent: '#ffffff',
        windowBg: '#070b16', windowBg2: '#11132b', bgAngle: 135, backgroundType: 'aurora', glowStrength: 75,
        surface: '#141c31', surfaceOpacity: 0.72,
        text: '#f2f5ff', muted: '#94a3b8', border: '#ffffff', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.12, activeTabText: '#ffffff', radius: 18,
      },
    },
    {
      id: 'midnight',
      name: 'Полночь',
      tagline: 'Глубокий синий',
      theme: {
        accent: '#4f8cff', accent2: '#7dd3fc', onAccent: '#061024',
        windowBg: '#04070f', windowBg2: '#0b1628', bgAngle: 140, backgroundType: 'aurora', glowStrength: 55,
        surface: '#0d1729', surfaceOpacity: 0.74,
        text: '#edf4ff', muted: '#8fa3c0', border: '#cfe3ff', borderOpacity: 0.11,
        activeTabBg: '#ffffff', activeTabOpacity: 0.1, activeTabText: '#ffffff', radius: 14,
      },
    },
    {
      id: 'peach',
      name: 'Персик',
      tagline: 'Тёплый свет',
      theme: {
        accent: '#ff6a45', accent2: '#f59e0b', onAccent: '#ffffff',
        windowBg: '#fff2e8', windowBg2: '#ffe0e6', bgAngle: 135, backgroundType: 'aurora', glowStrength: 70,
        surface: '#ffffff', surfaceOpacity: 0.62,
        text: '#3a2430', muted: '#996f7e', border: '#5b2638', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.88, activeTabText: '#c2412d', radius: 20,
      },
    },
    {
      id: 'paper',
      name: 'Бумага',
      tagline: 'Чистая редакция',
      theme: {
        accent: '#2563eb', accent2: '#0ea5e9', onAccent: '#ffffff',
        windowBg: '#f5f4ef', windowBg2: '#e8e5de', bgAngle: 160, backgroundType: 'gradient', glowStrength: 30,
        surface: '#ffffff', surfaceOpacity: 0.68,
        text: '#161922', muted: '#69707e', border: '#0f172a', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.9, activeTabText: '#161922', radius: 10,
      },
    },
    {
      id: 'matrix',
      name: 'Матрица',
      tagline: 'Терминальный вайб',
      theme: {
        accent: '#39f58f', accent2: '#b8f23a', onAccent: '#03150c',
        windowBg: '#020705', windowBg2: '#06170e', bgAngle: 130, backgroundType: 'aurora', glowStrength: 60,
        surface: '#07160d', surfaceOpacity: 0.78,
        text: '#e8ffef', muted: '#7ba58d', border: '#58f59a', borderOpacity: 0.14,
        activeTabBg: '#39f58f', activeTabOpacity: 0.14, activeTabText: '#d6ffe4', radius: 8,
      },
    },
    {
      id: 'ocean',
      name: 'Океан',
      tagline: 'Морская глубина',
      theme: {
        accent: '#38bdf8', accent2: '#2dd4bf', onAccent: '#031520',
        windowBg: '#03121e', windowBg2: '#062b40', bgAngle: 140, backgroundType: 'aurora', glowStrength: 70,
        surface: '#082234', surfaceOpacity: 0.74,
        text: '#effbff', muted: '#89b3c8', border: '#bae6fd', borderOpacity: 0.12,
        activeTabBg: '#38bdf8', activeTabOpacity: 0.15, activeTabText: '#e4f8ff', radius: 16,
      },
    },
    {
      id: 'retro',
      name: 'Ретро',
      tagline: 'Закат 80-х',
      theme: {
        accent: '#ff8a3d', accent2: '#ff4d9d', onAccent: '#2a0d1c',
        windowBg: '#170d2a', windowBg2: '#32143f', bgAngle: 125, backgroundType: 'aurora', glowStrength: 85,
        surface: '#28173d', surfaceOpacity: 0.76,
        text: '#fff1e6', muted: '#c9a8d4', border: '#ffcf8a', borderOpacity: 0.18,
        activeTabBg: '#ffcf8a', activeTabOpacity: 0.12, activeTabText: '#fff1e6', radius: 20,
      },
    },
    {
      id: 'sakura',
      name: 'Сакура',
      tagline: 'Нежная пастель',
      theme: {
        accent: '#ec4899', accent2: '#a855f7', onAccent: '#ffffff',
        windowBg: '#fff1f6', windowBg2: '#f1e6ff', bgAngle: 135, backgroundType: 'aurora', glowStrength: 72,
        surface: '#ffffff', surfaceOpacity: 0.64,
        text: '#3c1e3a', muted: '#9a6c93', border: '#831843', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.86, activeTabText: '#be185d', radius: 22,
      },
    },
    {
      id: 'forest',
      name: 'Лес',
      tagline: 'Хвойная свежесть',
      theme: {
        accent: '#34d399', accent2: '#a3e635', onAccent: '#052016',
        windowBg: '#04120c', windowBg2: '#0b2618', bgAngle: 135, backgroundType: 'aurora', glowStrength: 65,
        surface: '#0c261a', surfaceOpacity: 0.72,
        text: '#effff5', muted: '#8dbba2', border: '#a7f3d0', borderOpacity: 0.13,
        activeTabBg: '#a7f3d0', activeTabOpacity: 0.14, activeTabText: '#ecfff4', radius: 16,
      },
    },
    {
      id: 'latte',
      name: 'Латте',
      tagline: 'Тёплые сливки и кофе',
      theme: {
        accent: '#b45309', accent2: '#f59e0b', onAccent: '#ffffff',
        windowBg: '#f7efe4', windowBg2: '#ecdcc7', bgAngle: 140, backgroundType: 'aurora', glowStrength: 60,
        surface: '#fffaf2', surfaceOpacity: 0.66,
        text: '#2f1e12', muted: '#8c6f5a', border: '#5c3a20', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.88, activeTabText: '#92400e', radius: 18,
      },
    },
    {
      id: 'graphite',
      name: 'Графит',
      tagline: 'Строгий минимализм',
      theme: {
        accent: '#f4f4f5', accent2: '#a1a1aa', onAccent: '#111114',
        windowBg: '#0b0c0f', windowBg2: '#181a20', bgAngle: 145, backgroundType: 'gradient', glowStrength: 25,
        surface: '#15171d', surfaceOpacity: 0.78,
        text: '#f4f4f5', muted: '#9a9fa9', border: '#ffffff', borderOpacity: 0.12,
        activeTabBg: '#f4f4f5', activeTabOpacity: 0.14, activeTabText: '#ffffff', radius: 10,
      },
    },
    {
      id: 'volcano',
      name: 'Вулкан',
      tagline: 'Раскалённый уголь',
      theme: {
        accent: '#ff6b35', accent2: '#facc15', onAccent: '#1c0800',
        windowBg: '#0f0908', windowBg2: '#2a120d', bgAngle: 130, backgroundType: 'aurora', glowStrength: 78,
        surface: '#221310', surfaceOpacity: 0.76,
        text: '#fff4ec', muted: '#c4a294', border: '#ffb38a', borderOpacity: 0.16,
        activeTabBg: '#ffb38a', activeTabOpacity: 0.14, activeTabText: '#fff1e6', radius: 14,
      },
    },
    {
      id: 'newyear',
      name: 'Новый год',
      tagline: 'Ёлка, золото и гирлянды',
      theme: {
        accent: '#f7c948', accent2: '#ef4444', onAccent: '#1b1203',
        windowBg: '#03110d', windowBg2: '#0a2a1f', bgAngle: 135, backgroundType: 'aurora', glowStrength: 82,
        surface: '#0b241b', surfaceOpacity: 0.75,
        text: '#fff9e8', muted: '#9ec4b3', border: '#f7c948', borderOpacity: 0.2,
        activeTabBg: '#f7c948', activeTabOpacity: 0.16, activeTabText: '#ffe8a3', radius: 18, decor: 'newyear',
      },
    },
    {
      id: 'winter',
      name: 'Зимняя сказка',
      tagline: 'Снег, иней и лёд',
      theme: {
        accent: '#2563eb', accent2: '#38bdf8', onAccent: '#ffffff',
        windowBg: '#eef6ff', windowBg2: '#d9eaff', bgAngle: 140, backgroundType: 'aurora', glowStrength: 65,
        surface: '#ffffff', surfaceOpacity: 0.66,
        text: '#12263f', muted: '#6a83a3', border: '#1e3a5f', borderOpacity: 0.1,
        activeTabBg: '#ffffff', activeTabOpacity: 0.9, activeTabText: '#1d4ed8', radius: 20, decor: 'winter',
      },
    },
    {
      id: 'halloween',
      name: 'Хэллоуин',
      tagline: 'Тыква, туман и неон',
      theme: {
        accent: '#ff7a1a', accent2: '#a855f7', onAccent: '#1a0b00',
        windowBg: '#0c0714', windowBg2: '#241035', bgAngle: 130, backgroundType: 'aurora', glowStrength: 80,
        surface: '#1b1029', surfaceOpacity: 0.76,
        text: '#fff2e2', muted: '#b89ccc', border: '#ff9d4d', borderOpacity: 0.18,
        activeTabBg: '#ff9d4d', activeTabOpacity: 0.16, activeTabText: '#ffe3c2', radius: 16, decor: 'halloween',
      },
    },
  ];

  const DEFAULT_SETTINGS = {
    version: 1,
    themeId: 'aurora',
    customThemeId: null,
    theme: clone(DEFAULT_THEME),
    layout: {
      tabPosition: 'top', // top | left | right
      tabStyle: 'pill', // pill | card | minimal | underline
      tabWidth: 220,
      sidebarWidth: 252,
      sidebarCollapsed: false,
      closeMode: 'hover', // hover | active | always
      compactToolbar: false,
      showBookmarksBar: false,
      prettyUrls: true,
      omniboxStyle: 'pill', // pill | rounded | sharp
      showTabFavicons: true,
      showHome: true,
      showBookmarkButton: true,
      showDownloads: true,
      showStudioLabel: true,
      showMusicButton: true,
      alwaysOnTop: false,
    },
    music: {
      showInSidebar: true,
      helper: true,
      players: Object.fromEntries(MUSIC_PLAYERS.map((p) => [p.id, MUSIC_DEFAULT_ENABLED.includes(p.id)])),
      custom: [],
    },
    reader: {
      theme: 'sepia', // light | sepia | dark
      fontSize: 19, // px, 16–26
    },
    translate: {
      targetLang: 'ru', // язык перевода страницы и выделенного текста
      showButton: true, // кнопка перевода на панели инструментов
    },
    start: {
      tabTitle: 'Новая вкладка',
      showLogo: true,
      align: 'center', // center | left
      showClock: true,
      clockFormat: '24', // 24 | 12
      showDate: true,
      greetingMode: 'auto', // auto | custom
      name: '',
      customGreeting: 'Добро пожаловать',
      subtitle: 'Весь интернет — в твоём стиле.',
      showSearch: true,
      showQuickLinks: true,
      quickLinksTitle: 'Быстрый доступ',
      showTip: true,
      tipText: 'Ctrl + T — новая вкладка  ·  Ctrl + L — адресная строка  ·  Ctrl + , — Студия',
      quickLinks: clone(QUICK_LINKS),
    },
    search: {
      engine: 'google',
      customName: 'Поиск',
      customUrl: 'https://example.com/search?q=%s',
    },
    behavior: {
      startup: 'restore', // restore | newtab
      startupChosen: false, // пользователь явно выбирал режим запуска в «Студии»
      pageZoom: 100,
      smoothScroll: true,
      customScrollbar: true,
    },
    downloads: {
      dir: '', // пусто — системная папка «Загрузки»
    },
    privacy: {
      blockAds: false, // встроенный блокировщик рекламы (по умолчанию выключен)
      adblockAllowlist: [], // сайты, для которых блокировка выключена
      clearHistoryOnExit: false, // очищать историю посещений при выходе из Lume (по умолчанию выключено)
    },
    bypass: {
      byedpi: false, // тумблер «Обход только для Lume (ByeDPI)» — сохраняется между запусками
      tor: false, // тумблер «Tor с мостами (Snowflake)» — сохраняется между запусками
      vpn: false, // тумблер VPN-профиля (sing-box) — сохраняется между запусками
    },
    vpn: {
      profiles: [], // сохранённые VPN-профили (vless/vmess/trojan/ss/hy2), распарсенные из ссылок/подписок
      activeProfileId: '', // id профиля, который поднимается при включении VPN
      subscriptions: [], // добавленные подписки { id, url, name, addedAt } — можно удалить целиком
    },
    performance: {
      lite: false, // без размытия, свечения, шума и анимаций
      pauseBackground: true, // останавливать таймеры и анимации фоновых вкладок
      suspendInactive: true, // выгружать неактивные вкладки из памяти
      suspendAfterMin: 5,
      maxLiveTabs: 4,
    },
    experimental: {
      // Экспериментально: принудительно затемнять светлые страницы (тёмные не трогаем).
      darkPages: {
        enabled: false,
        brightness: 90, // %
        contrast: 100, // %
        sepia: 0, // %
      },
    },
    advanced: {
      customCss: '',
      pageCss: '',
    },
  };

  const FONT_OPTIONS = Object.keys(FONTS).map((id) => ({ value: id, label: FONTS[id].name }));

  const isTop = (s) => s.layout.tabPosition === 'top';
  const bgIsAurora = (s) => s.theme.backgroundType === 'aurora';
  const bgHasGradient = (s) => ['aurora', 'gradient'].includes(s.theme.backgroundType);
  const bgIsImage = (s) => s.theme.backgroundType === 'image';
  const greetingAuto = (s) => s.start.greetingMode === 'auto';
  const greetingCustom = (s) => s.start.greetingMode === 'custom';
  const engineCustom = (s) => s.search.engine === 'custom';
  const clockShown = (s) => s.start.showClock || s.start.showDate;
  const perfSuspend = (s) => !!(s.performance && s.performance.suspendInactive);
  const downloadsCustom = (s) => !!(s.downloads && s.downloads.dir);
  const darkPagesOn = (s) => !!(s.experimental && s.experimental.darkPages && s.experimental.darkPages.enabled);

  const THEME_DECOR_OPTIONS = [
    { value: '', label: 'Без украшений' },
    { value: 'auto', label: 'Авто' },
    { value: 'newyear', label: 'Новый год' },
    { value: 'winter', label: 'Зимняя сказка' },
    { value: 'halloween', label: 'Хэллоуин' },
  ];

  const SEASONAL_THEME_NAMES = { newyear: 'Новый год', winter: 'Зимняя сказка', halloween: 'Хэллоуин' };

  // Сезонный календарь: Новый год — 15 декабря–14 января, Хэллоуин — 20 октября–5 ноября,
  // зимние снежинки — 1–14 декабря и 15 января–конец февраля.
  function seasonalThemeId(date = new Date()) {
    const month = date.getMonth() + 1;
    const day = date.getDate();
    if ((month === 12 && day >= 15) || (month === 1 && day <= 14)) return 'newyear';
    if ((month === 10 && day >= 20) || (month === 11 && day <= 5)) return 'halloween';
    if ((month === 12 && day < 15) || month === 1 || month === 2) return 'winter';
    return '';
  }

  const STUDIO_TABS = [
    { id: 'theme', label: 'Тема', icon: 'palette' },
    { id: 'style', label: 'Стиль', icon: 'type' },
    { id: 'layout', label: 'Макет', icon: 'layout' },
    { id: 'start', label: 'Старт', icon: 'home' },
    { id: 'effects', label: 'Эффекты', icon: 'sparkles' },
    { id: 'custom', label: 'Своё', icon: 'code' },
    { id: 'updates', label: 'Обновления', icon: 'download' },
    { id: 'extensions', label: 'Дополнения', icon: 'puzzle' },
  ];

  // «Своё» разложено по папкам: у каждой группы настроек есть поле folder,
  // а здесь — порядок, названия и иконки папок.
  const STUDIO_CUSTOM_FOLDERS = [
    { id: 'browser', icon: 'globe', title: 'Браузер', hint: 'Браузер по умолчанию, поведение и производительность.' },
    { id: 'network', icon: 'shield', title: 'Сеть и защита', hint: 'Обход блокировок, VPN, реклама и разрешения.' },
    { id: 'music', icon: 'music', title: 'Музыка', hint: 'Плееры и помощник Яндекс Музыки.' },
    { id: 'design', icon: 'code', title: 'Оформление и сайты', hint: 'CSS, читалка, переводчик и тёмная тема.' },
    { id: 'data', icon: 'folder', title: 'Данные и настройки', hint: 'Экспорт, импорт, история и сброс.' },
  ];

  const STUDIO_SCHEMA = {
    theme: [
      { type: 'themeGrid' },
      {
        type: 'group', icon: 'sparkles', title: 'Украшения и сезонные темы',
        hint: 'Праздничные украшения фона и сезонная тема.',
        rows: [
          { type: 'segmented', path: 'theme.decor', label: 'Украшения', stack: true, fill: true, wrap: true, options: THEME_DECOR_OPTIONS,
            hint: (s) => {
              const decor = s.theme.decor;
              if (decor === 'auto') {
                const id = seasonalThemeId();
                return id ? `Авто: сейчас «${SEASONAL_THEME_NAMES[id]}».` : 'Авто: сезонных украшений нет.';
              }
              if (decor === 'newyear' || decor === 'winter' || decor === 'halloween') return 'Украшение включено.';
              return 'Украшения выключены.';
            } },
          { type: 'toggle', path: 'theme.seasonal', label: 'Сезонная тема по календарю',
            hint: (s) => {
              const id = seasonalThemeId();
              const now = id ? `Сейчас: «${SEASONAL_THEME_NAMES[id]}». ` : 'Сейчас не активна. ';
              return now + (s.theme.seasonal ? 'Включается при запуске.' : 'Включать при запуске.');
            } },
        ],
      },
      {
        type: 'group', icon: 'image', title: 'Фон и атмосфера',
        hint: 'Фон стартовой страницы и стеклянных панелей.',
        rows: [
          { type: 'segmented', path: 'theme.backgroundType', label: 'Тип фона', stack: true, fill: true, options: [
            { value: 'aurora', label: 'Аврора' }, { value: 'gradient', label: 'Градиент' },
            { value: 'solid', label: 'Сплошной' }, { value: 'image', label: 'Картинка' },
          ] },
          { type: 'color', path: 'theme.windowBg', label: 'Основной цвет фона' },
          { type: 'color', path: 'theme.windowBg2', label: 'Второй цвет градиента', when: bgHasGradient },
          { type: 'range', path: 'theme.bgAngle', label: 'Угол градиента', min: 0, max: 360, step: 5, unit: '°', when: bgHasGradient },
          { type: 'action', action: 'bg-upload', icon: 'image', label: 'Своя картинка', hint: 'PNG, JPG, WebP, GIF до 15 МБ', button: 'Выбрать файл', when: bgIsImage },
          { type: 'action', action: 'bg-clear', icon: 'trash', label: 'Картинка загружена', hint: (s) => s.theme.bgImage ? 'Можно заменить' : 'Файл не выбран', button: 'Убрать', when: (s) => bgIsImage(s) && !!s.theme.bgImage },
          { type: 'text', path: 'theme.bgImage', label: 'Или ссылка на картинку', placeholder: 'https://…/photo.jpg', when: bgIsImage },
          { type: 'range', path: 'theme.bgDim', label: 'Затемнение картинки', min: 0, max: 85, step: 1, unit: '%', when: bgIsImage },
          { type: 'range', path: 'theme.bgBlur', label: 'Размытие картинки', min: 0, max: 30, step: 1, unit: 'px', when: bgIsImage },
        ],
      },
      {
        type: 'group', icon: 'palette', title: 'Цвета',
        hint: 'Настройка цветов интерфейса.',
        rows: [
          { type: 'color', path: 'theme.accent', label: 'Главный акцент' },
          { type: 'color', path: 'theme.accent2', label: 'Второй акцент' },
          { type: 'color', path: 'theme.onAccent', label: 'Текст на акценте' },
          { type: 'color', path: 'theme.surface', label: 'Стекло и панели' },
          { type: 'range', path: 'theme.surfaceOpacity', label: 'Плотность стекла', min: 0.25, max: 0.95, step: 0.01, unit: '%', scale: 100 },
          { type: 'color', path: 'theme.text', label: 'Основной текст' },
          { type: 'color', path: 'theme.muted', label: 'Вторичный текст' },
          { type: 'color', path: 'theme.border', label: 'Цвет границ' },
          { type: 'range', path: 'theme.borderOpacity', label: 'Яркость границ', min: 0, max: 0.5, step: 0.01, unit: '%', scale: 100 },
          { type: 'color', path: 'theme.activeTabBg', label: 'Фон активной вкладки' },
          { type: 'range', path: 'theme.activeTabOpacity', label: 'Заливка вкладки', min: 0, max: 0.9, step: 0.01, unit: '%', scale: 100 },
          { type: 'color', path: 'theme.activeTabText', label: 'Текст активной вкладки' },
        ],
      },
    ],

    style: [
      {
        type: 'group', icon: 'type', title: 'Типографика',
        hint: 'Шрифты, размер, интервалы и плотность.',
        rows: [
          { type: 'select', path: 'theme.fontUi', label: 'Шрифт интерфейса', options: FONT_OPTIONS },
          { type: 'select', path: 'theme.fontDisplay', label: 'Шрифт заголовков', options: FONT_OPTIONS },
          { type: 'range', path: 'theme.fontSize', label: 'Размер текста', min: 12, max: 18, step: 0.5, unit: 'px' },
          { type: 'range', path: 'theme.letterSpacing', label: 'Межбуквенный интервал на вкладках', min: 0, max: 0.12, step: 0.01, unit: 'em', digits: 2 },
          { type: 'toggle', path: 'theme.uppercaseTabs', label: 'Заглавные буквы на вкладках' },
          { type: 'segmented', path: 'theme.density', label: 'Плотность', stack: true, fill: true, options: [
            { value: 'compact', label: 'Компактно' }, { value: 'comfortable', label: 'Комфортно' }, { value: 'spacious', label: 'Просторно' },
          ] },
        ],
      },
      {
        type: 'group', icon: 'layers', title: 'Форма и материалы',
        hint: 'Скругления, стекло, тени и иконки.',
        rows: [
          { type: 'range', path: 'theme.radius', label: 'Скругление окон и панелей', min: 0, max: 28, step: 1, unit: 'px' },
          { type: 'range', path: 'theme.buttonRadius', label: 'Скругление кнопок', min: 0, max: 20, step: 1, unit: 'px' },
          { type: 'range', path: 'theme.borderWidth', label: 'Толщина границ', min: 0, max: 2, step: 0.5, unit: 'px', digits: 1 },
          { type: 'range', path: 'theme.blur', label: 'Размытие стекла', min: 0, max: 48, step: 1, unit: 'px' },
          { type: 'range', path: 'theme.shadow', label: 'Глубина теней', min: 0, max: 100, step: 1, unit: '%' },
          { type: 'range', path: 'theme.iconStroke', label: 'Толщина иконок', min: 1.2, max: 2.6, step: 0.1, unit: '', digits: 1 },
        ],
      },
    ],

    layout: [
      {
        type: 'group', icon: 'layout', title: 'Вкладки',
        hint: 'Расположение, форма и поведение вкладок.',
        rows: [
          { type: 'segmented', path: 'layout.tabPosition', label: 'Где живут вкладки', stack: true, fill: true, options: [
            { value: 'top', label: 'Сверху' }, { value: 'left', label: 'Слева' }, { value: 'right', label: 'Справа' },
          ] },
          { type: 'segmented', path: 'layout.tabStyle', label: 'Стиль вкладок', stack: true, fill: true, columns: 2, options: [
            { value: 'pill', label: 'Капсулы' }, { value: 'card', label: 'Карточки' },
            { value: 'minimal', label: 'Минимал' }, { value: 'underline', label: 'Линия' },
          ] },
          { type: 'range', path: 'layout.tabWidth', label: 'Ширина вкладки сверху', min: 120, max: 320, step: 2, unit: 'px', when: isTop },
          { type: 'range', path: 'layout.sidebarWidth', label: 'Ширина боковой панели', min: 200, max: 340, step: 2, unit: 'px', when: (s) => !isTop(s) },
          { type: 'select', path: 'layout.closeMode', label: 'Крестик закрытия', options: [
            { value: 'hover', label: 'При наведении' }, { value: 'active', label: 'У активной' }, { value: 'always', label: 'Всегда виден' },
          ] },
          { type: 'toggle', path: 'layout.showTabFavicons', label: 'Иконки сайтов на вкладках' },
        ],
      },
      {
        type: 'group', icon: 'sliders', title: 'Панель инструментов',
        hint: 'Адресная строка и кнопки.',
        rows: [
          { type: 'select', path: 'layout.omniboxStyle', label: 'Форма адресной строки', options: [
            { value: 'pill', label: 'Капсула' }, { value: 'rounded', label: 'Скруглённая' }, { value: 'sharp', label: 'Строгая' },
          ] },
          { type: 'toggle', path: 'layout.compactToolbar', label: 'Компактная панель' },
          { type: 'toggle', path: 'layout.prettyUrls', label: 'Сокращать адреса (без https://)' },
          { type: 'toggle', path: 'layout.showBookmarksBar', label: 'Панель закладок под адресной строкой' },
          { type: 'toggle', path: 'layout.showHome', label: 'Кнопка «Домой»' },
          { type: 'toggle', path: 'layout.showBookmarkButton', label: 'Звезда закладок в адресной строке' },
          { type: 'toggle', path: 'layout.showDownloads', label: 'Кнопка загрузок' },
          { type: 'toggle', path: 'layout.showStudioLabel', label: 'Подпись у кнопки «Студия»' },
        ],
      },
    ],

    start: [
      {
        type: 'group', icon: 'sparkles', title: 'Приветствие',
        hint: 'Что показывать на стартовой странице.',
        rows: [
          { type: 'toggle', path: 'start.showLogo', label: 'Логотип и название Lume' },
          { type: 'toggle', path: 'start.showClock', label: 'Часы' },
          { type: 'toggle', path: 'start.showDate', label: 'Дата' },
          { type: 'segmented', path: 'start.clockFormat', label: 'Формат времени', options: [
            { value: '24', label: '24 часа' }, { value: '12', label: '12 часов' },
          ], when: clockShown },
          { type: 'segmented', path: 'start.align', label: 'Выравнивание', stack: true, fill: true, options: [
            { value: 'center', label: 'По центру' }, { value: 'left', label: 'По левому краю' },
          ] },
          { type: 'segmented', path: 'start.greetingMode', label: 'Приветствие', stack: true, fill: true, options: [
            { value: 'auto', label: 'По времени суток' }, { value: 'custom', label: 'Свой текст' },
          ] },
          { type: 'text', path: 'start.name', label: 'Ваше имя', placeholder: 'Например, Саша', when: greetingAuto },
          { type: 'text', path: 'start.customGreeting', label: 'Текст приветствия', placeholder: 'Добро пожаловать', when: greetingCustom },
          { type: 'text', path: 'start.subtitle', label: 'Подзаголовок', placeholder: 'Короткая фраза под приветствием' },
        ],
      },
      {
        type: 'group', icon: 'search', title: 'Поиск',
        hint: 'Поисковик для стартовой и адресной строки (%s — запрос).',
        rows: [
          { type: 'select', path: 'search.engine', label: 'Поисковая система', options: [
            { value: 'google', label: 'Google' }, { value: 'yandex', label: 'Яндекс' }, { value: 'duckduckgo', label: 'DuckDuckGo' },
            { value: 'bing', label: 'Bing' }, { value: 'custom', label: 'Свой поиск…' },
          ] },
          { type: 'text', path: 'search.customName', label: 'Название поисковика', placeholder: 'Мой поиск', when: engineCustom },
          { type: 'text', path: 'search.customUrl', label: 'URL поиска', placeholder: 'https://example.com/search?q=%s', when: engineCustom },
          { type: 'toggle', path: 'start.showSearch', label: 'Большая строка поиска на стартовой' },
        ],
      },
      {
        type: 'group', icon: 'grid', title: 'Быстрые ссылки',
        hint: 'Плитки сайтов на стартовой.',
        rows: [
          { type: 'toggle', path: 'start.showQuickLinks', label: 'Показывать быстрые ссылки' },
          { type: 'text', path: 'start.quickLinksTitle', label: 'Заголовок блока', placeholder: 'Быстрый доступ', when: (s) => s.start.showQuickLinks },
          { type: 'action', action: 'quick-edit', icon: 'edit', label: 'Редактировать ссылки', hint: (s) => `${s.start.quickLinks.length} шт.`, button: 'Открыть', when: (s) => s.start.showQuickLinks },
        ],
      },
      {
        type: 'group', icon: 'info', title: 'Детали',
        rows: [
          { type: 'text', path: 'start.tabTitle', label: 'Название новой вкладки', placeholder: 'Новая вкладка' },
          { type: 'toggle', path: 'start.showTip', label: 'Подсказка внизу стартовой' },
          { type: 'text', path: 'start.tipText', label: 'Текст подсказки', placeholder: 'Ваши горячие клавиши…', when: (s) => s.start.showTip },
        ],
      },
    ],

    effects: [
      {
        type: 'group', icon: 'sun', title: 'Атмосфера',
        hint: 'Свечение, текстура и движение.',
        rows: [
          { type: 'toggle', path: 'theme.glow', label: 'Цветные пятна и свечение' },
          { type: 'range', path: 'theme.glowStrength', label: 'Сила свечения', min: 15, max: 100, step: 1, unit: '%', when: (s) => s.theme.glow },
          { type: 'toggle', path: 'theme.orbAnimation', label: 'Движение цветных пятен', hint: 'Плавно двигает свечение, но нагружает ЦП и видеокарту.', when: (s) => s.theme.glow },
          { type: 'toggle', path: 'theme.noise', label: 'Зернистость и лёгкая текстура' },
          { type: 'toggle', path: 'theme.animations', label: 'Плавные анимации интерфейса' },
        ],
      },
      {
        type: 'group', icon: 'layers', title: 'Окно',
        hint: 'Поведение окна браузера.',
        rows: [
          { type: 'range', path: 'theme.opacity', label: 'Прозрачность окна', min: 55, max: 100, step: 1, unit: '%' },
          { type: 'range', path: 'layout.tabWidth', label: 'Ширина вкладок сверху', hint: 'Дубль настройки из «Вкладок»', min: 120, max: 320, step: 2, unit: 'px', when: isTop },
          { type: 'toggle', path: 'layout.alwaysOnTop', label: 'Окно поверх всех остальных' },
        ],
      },
      {
        type: 'group', icon: 'shuffle', title: 'Эксперименты',
        hint: 'Случайная тема одним нажатием.',
        rows: [
          { type: 'action', action: 'theme-random', icon: 'shuffle', label: 'Случайная палитра', hint: 'Гармоничная тема сразу', button: 'Удивить' },
          { type: 'action', action: 'theme-random-light', icon: 'sun', label: 'Случайная светлая тема', hint: 'Светлый вариант сразу', button: 'Удивить' },
        ],
      },
    ],

    custom: [
      {
        type: 'group', icon: 'globe', title: 'Браузер по умолчанию',
        folder: 'browser',
        hint: 'Откроются параметры Windows — выберите Lume в списке браузеров.',
        rows: [
          { type: 'defaultBrowser' },
        ],
      },
      {
        type: 'group', icon: 'zap', title: 'Производительность',
        folder: 'browser',
        hint: 'Меньше эффектов и памяти — для слабых ПК.',
        rows: [
          { type: 'toggle', path: 'performance.lite', label: 'Лёгкий режим', hint: 'Без размытия, свечения, теней и анимаций.' },
          { type: 'toggle', path: 'performance.pauseBackground', label: 'Пауза фоновых вкладок', hint: 'Останавливает таймеры и анимации фоновых вкладок.' },
          { type: 'toggle', path: 'performance.suspendInactive', label: 'Выгружать неактивные вкладки', hint: 'Освобождает память: давние фоновые вкладки перезагружаются при возврате.' },
          { type: 'range', path: 'performance.suspendAfterMin', label: 'Выгружать из фона через', min: 1, max: 30, step: 1, unit: ' мин', when: perfSuspend },
          { type: 'range', path: 'performance.maxLiveTabs', label: 'Держать в памяти не больше', min: 2, max: 8, step: 1, unit: ' вкл.', when: perfSuspend },
          { type: 'action', action: 'suspend-now', icon: 'refresh', label: 'Освободить память сейчас', hint: 'Выгрузит неактивные вкладки, кроме звучащих.', button: 'Очистить', when: perfSuspend },
        ],
      },
      {
        type: 'group', icon: 'music', title: 'Музыка в боковом меню',
        folder: 'music',
        hint: 'Плееры в боковой панели.',
        rows: [
          { type: 'toggle', path: 'music.showInSidebar', label: 'Показывать плееры в боковой панели вкладок' },
          { type: 'toggle', path: 'layout.showMusicButton', label: 'Кнопка «Музыка» на панели инструментов' },
          ...MUSIC_PLAYERS.map((player) => ({ type: 'toggle', path: `music.players.${player.id}`, label: `${player.emoji} ${player.name}` })),
          { type: 'action', action: 'music-add', icon: 'plus', label: 'Свой плеер', hint: (s) => `${(s.music && s.music.custom ? s.music.custom.length : 0)} шт.`, button: 'Добавить' },
          { type: 'musicCustom' },
        ],
      },
      {
        type: 'group', icon: 'sliders', title: 'Поведение браузера',
        folder: 'browser',
        rows: [
          { type: 'select', path: 'behavior.startup', label: 'При запуске', hint: '«Продолжить с прошлого раза» восстанавливает вкладки.', options: [
            { value: 'newtab', label: 'Открыть новую вкладку' }, { value: 'restore', label: 'Продолжить с прошлого раза' },
          ] },
          { type: 'range', path: 'behavior.pageZoom', label: 'Масштаб новых вкладок', hint: 'Текущая вкладка — Ctrl + / Ctrl −', min: 70, max: 150, step: 5, unit: '%' },
          { type: 'toggle', path: 'behavior.customScrollbar', label: 'Тематическая полоса прокрутки на сайтах' },
          { type: 'toggle', path: 'behavior.smoothScroll', label: 'Плавная прокрутка на сайтах' },
        ],
      },
      {
        type: 'group', icon: 'download', title: 'Папка загрузок',
        folder: 'browser',
        hint: 'Куда сохранять скачанные файлы.',
        rows: [
          { type: 'action', action: 'downloads-dir', icon: 'folder', label: 'Папка загрузок', hint: (s) => (s.downloads && s.downloads.dir) ? s.downloads.dir : 'Папка «Загрузки» по умолчанию', button: 'Изменить…' },
          { type: 'action', action: 'downloads-dir-reset', icon: 'undo', label: 'Сбросить папку', hint: 'Вернуть системную папку «Загрузки».', button: 'Сбросить', when: downloadsCustom },
          { type: 'buttons', buttons: [
            { action: 'downloads-open-folder', icon: 'folder', label: 'Открыть папку загрузок' },
          ] },
        ],
      },
      {
        type: 'group', icon: 'zap', title: 'Обход блокировок',
        folder: 'network',
        hint: 'Только для Lume: ByeDPI — YouTube и Google Video, Tor — Telegram. Без прав администратора.',
        rows: [
          { type: 'byedpi' },
          { type: 'tor' },
        ],
      },
      {
        type: 'group', icon: 'shield', title: 'VPN',
        folder: 'network',
        hint: 'Только для Lume: весь трафик через выбранный сервер (VLESS/VMess/Trojan/SS/Hysteria2, XHTTP). Приоритетнее обхода блокировок.',
        rows: [
          { type: 'vpn' },
        ],
      },
      {
        type: 'group', icon: 'shield', title: 'Блокировка рекламы',
        folder: 'network',
        hint: 'Встроенный фильтр рекламы и трекеров. Щит на панели выключает его для сайта.',
        rows: [
          { type: 'toggle', path: 'privacy.blockAds', label: 'Блокировать рекламу и трекеры' },
          { type: 'adblockSites' },
        ],
      },
      {
        type: 'group', icon: 'music', title: 'Яндекс Музыка',
        folder: 'music',
        hint: 'Помощник music.yandex.ru: без рекламы и промо-блоков Плюса.',
        rows: [
          { type: 'toggle', path: 'music.helper', label: 'Яндекс Музыка: без рекламы и ограничений Плюса', hint: 'Убирает рекламу и промо; выключите, если сайт сбоит.' },
        ],
      },
      {
        type: 'group', icon: 'lock', title: 'Разрешённые сайты',
        folder: 'network',
        hint: 'Сохранённые разрешения сайтов. В приватном окне не запоминаются.',
        rows: [
          { type: 'permissions' },
        ],
      },
      {
        type: 'group', icon: 'code', title: 'Свой CSS интерфейса',
        folder: 'design',
        hint: 'Живой редактор стилей Lume: --accent, --bg, --radius, --blur и др.',
        rows: [
          { type: 'textarea', path: 'advanced.customCss', placeholder: '/* Например: */\n#titlebar { letter-spacing: 0.08em; }\n.ql-tile { border-radius: 50%; }', code: true, live: true },
        ],
      },
      {
        type: 'group', icon: 'globe', title: 'Свой CSS для сайтов',
        folder: 'design',
        hint: 'Применяется ко всем открытым страницам сразу.',
        rows: [
          { type: 'textarea', path: 'advanced.pageCss', placeholder: '/* Например: */\nimg { border-radius: 14px; }\n* { font-family: "Manrope", sans-serif !important; }', code: true, live: true },
        ],
      },
      {
        type: 'group', icon: 'book', title: 'Читалка',
        folder: 'design',
        hint: 'Оформление режима чтения (кнопка с книгой или F9).',
        rows: [
          { type: 'select', path: 'reader.theme', label: 'Тема читалки', options: [
            { value: 'light', label: 'Светлая' }, { value: 'sepia', label: 'Сепия' }, { value: 'dark', label: 'Тёмная' },
          ] },
          { type: 'range', path: 'reader.fontSize', label: 'Размер текста', min: 16, max: 26, step: 1, unit: 'px' },
        ],
      },
      {
        type: 'group', icon: 'languages', title: 'Переводчик',
        folder: 'design',
        hint: 'Перевод страниц и выделенного текста через Google Translate.',
        rows: [
          { type: 'select', path: 'translate.targetLang', label: 'Переводить на язык', options: TRANSLATE_LANGS.map((l) => ({ value: l.id, label: l.label })) },
          { type: 'toggle', path: 'translate.showButton', label: 'Кнопка перевода на панели инструментов', hint: 'Без кнопки — перевод из меню и палитры.' },
        ],
      },
      {
        type: 'group', icon: 'moon', title: 'Тёмная тема для сайтов',
        folder: 'design',
        hint: 'Автоматически затемняет светлые сайты. Может ошибаться на сложных страницах.',
        rows: [
          { type: 'toggle', path: 'experimental.darkPages.enabled', label: 'Тёмная тема для сайтов (экспериментально)' },
          { type: 'range', path: 'experimental.darkPages.brightness', label: 'Яркость', hint: 'Меньше — темнее', min: 60, max: 120, step: 5, unit: '%', when: darkPagesOn },
          { type: 'range', path: 'experimental.darkPages.contrast', label: 'Контраст', min: 70, max: 140, step: 5, unit: '%', when: darkPagesOn },
          { type: 'range', path: 'experimental.darkPages.sepia', label: 'Сепия', hint: 'Тёплый оттенок', min: 0, max: 60, step: 5, unit: '%', when: darkPagesOn },
        ],
      },
      {
        type: 'group', icon: 'folder', title: 'Данные и настройки',
        folder: 'data',
        hint: 'Всё хранится локально на этом компьютере.',
        rows: [
          { type: 'buttons', buttons: [
            { action: 'export', icon: 'download', label: 'Экспортировать настройки', primary: true },
            { action: 'import', icon: 'upload', label: 'Импортировать' },
          ] },
          { type: 'buttons', buttons: [
            { action: 'open-data', icon: 'folder', label: 'Папка данных' },
            { action: 'clear-history', icon: 'history', label: 'Очистить историю' },
          ] },
          { type: 'toggle', path: 'privacy.clearHistoryOnExit', label: 'Очищать историю при выходе', hint: 'История и подсказки очищаются при выходе.' },
          { type: 'action', action: 'reset-all', icon: 'undo', label: 'Сброс настроек', hint: 'Вернуть Lume к исходному виду.', button: 'Сбросить', danger: true },
          { type: 'about' },
        ],
      },
    ],

    updates: [
      {
        type: 'group', icon: 'refresh', title: 'Запуск и обновления',
        hint: 'Обновления с HTTPS-канала с проверкой подписи. Автозапуск — через список автозагрузки Windows.',
        rows: [
          { type: 'updates' },
          { type: 'autostart' },
        ],
      },
    ],

    extensions: [
      {
        type: 'group', icon: 'puzzle', title: 'Дополнения Chrome',
        hint: 'Установка из Chrome Web Store или из папки.',
        rows: [
          { type: 'extStore' },
          { type: 'extensions' },
          { type: 'action', action: 'ext-add', icon: 'plus', label: 'Добавить дополнение из папки', hint: 'Нужна папка с manifest.json.', button: 'Выбрать папку' },
          { type: 'extNote' },
        ],
      },
    ],
  };

  window.LumeConfig = {
    clone, mergeDeep, FONTS, ENGINES, THEME_PRESETS, DEFAULT_THEME, DEFAULT_SETTINGS,
    STUDIO_TABS, STUDIO_SCHEMA, STUDIO_CUSTOM_FOLDERS, THEME_DECOR_OPTIONS, SEASONAL_THEME_NAMES, seasonalThemeId, QUICK_LINKS, MUSIC_PLAYERS, TRANSLATE_LANGS,
  };
})();
