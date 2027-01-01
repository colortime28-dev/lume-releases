/* Lume · закладки: разбор и экспорт файлов Chrome / Edge / Firefox (Netscape HTML) и JSON.
   Чистые функции без зависимостей от Electron — используются в main-процессе (IPC импорта
   и экспорта закладок) и проверяются юнит-тестами tests/bookmarks.js. */
'use strict';

const MAX_BOOKMARKS = 2000;
const MAX_FOLDER_DEPTH = 8;
const MAX_TITLE = 300;
const MAX_FOLDER_LENGTH = 300;
const MAX_URL_LENGTH = 2048;

function safeFromCodePoint(code) {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff) return '';
  try { return String.fromCodePoint(code); } catch { return ''; }
}

const NAMED_ENTITIES = {
  nbsp: ' ', laquo: '«', raquo: '»', mdash: '—', ndash: '–', hellip: '…', middot: '·', bull: '•',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', bdquo: '„', copy: '©', reg: '®', trade: '™',
  deg: '°', plusmn: '±', times: '×', divide: '÷', euro: '€', pound: '£', yen: '¥', cent: '¢',
  sect: '§', para: '¶', shy: '',
};

function decodeEntities(value) {
  return String(value || '')
    .replace(/&#x([0-9a-fA-F]{1,6});/g, (_, hex) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d{1,7});/g, (_, dec) => safeFromCodePoint(Number(dec)))
    .replace(/&([a-zA-Z]+);/g, (match, name) => (Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name.toLowerCase()) ? NAMED_ENTITIES[name.toLowerCase()] : match))
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripTags(value) {
  return String(value || '').replace(/<[^>]*>/g, ' ');
}

function normalizeBookmarkUrl(raw) {
  const text = String(raw == null ? '' : raw).trim();
  if (!text || text.length > MAX_URL_LENGTH) return '';
  try {
    const parsed = new URL(text);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

function hostOfUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./i, ''); } catch { return url; }
}

function cleanTitle(raw, url = '') {
  const text = decodeEntities(String(raw == null ? '' : raw)).replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
  return (text || hostOfUrl(url) || 'Закладка').slice(0, MAX_TITLE);
}

// Папка хранится строкой-путём: «Панель закладок / Работа / Отчёты».
function sanitizeFolder(value) {
  const parts = String(value == null ? '' : value)
    .split('/')
    .map((part) => part.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, MAX_FOLDER_DEPTH);
  return parts.join(' / ').slice(0, MAX_FOLDER_LENGTH);
}

function cleanFavicon(raw) {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (!text || text.length > MAX_URL_LENGTH) return '';
  return /^https?:\/\//i.test(text) ? text : '';
}

function attrValue(attrs, name) {
  const re = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
  const match = re.exec(String(attrs || ''));
  if (!match) return '';
  return match[1] !== undefined ? match[1] : match[2] !== undefined ? match[2] : (match[3] || '');
}

/* Разбор Netscape Bookmark File (так экспортируют закладки Chrome, Edge, Firefox, Opera). */
function parseNetscapeHtml(html) {
  const text = String(html || '');
  const bookmarks = [];
  const stack = []; // имена открытых <DL>; null — корневой контейнер без имени
  let pendingFolder = null;
  const re = /<(\/?)(dl|h3|a)\b([^>]*)>/gi;
  let match;
  while ((match = re.exec(text)) !== null) {
    const closing = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] || '';
    if (tag === 'dl') {
      if (closing) {
        if (stack.length) stack.pop();
      } else if (pendingFolder !== null) {
        stack.push(pendingFolder);
        pendingFolder = null;
      } else {
        stack.push(null);
      }
      continue;
    }
    if (closing) continue; // </h3> и </a> уже разобраны вместе с открывающим тегом
    // Текст внутри <h3>…</h3> или <a>…</a>. Если закрывающего тега нет (небрежная разметка),
    // берём только текст до следующего тега, чтобы не «съесть» следующие закладки.
    const rest = text.slice(re.lastIndex);
    const close = new RegExp(`</${tag}\\s*>`, 'i').exec(rest);
    const nextTag = rest.indexOf('<');
    let inner;
    if (close && (nextTag < 0 || close.index <= nextTag)) {
      inner = rest.slice(0, close.index);
      re.lastIndex += close.index + close[0].length;
    } else if (nextTag >= 0) {
      inner = rest.slice(0, nextTag);
      re.lastIndex += nextTag;
    } else {
      inner = rest;
      re.lastIndex = text.length;
    }
    inner = inner.slice(0, 600);
    if (tag === 'h3') {
      pendingFolder = sanitizeFolder(decodeEntities(stripTags(inner))) || 'Без названия';
      continue;
    }
    const href = decodeEntities(attrValue(attrs, 'href'));
    const url = normalizeBookmarkUrl(href);
    if (!url) continue;
    const addDate = Number(attrValue(attrs, 'add_date'));
    const folder = stack.filter(Boolean).join(' / ');
    bookmarks.push({
      title: cleanTitle(stripTags(inner), url),
      url,
      folder: sanitizeFolder(folder),
      favicon: '',
      addedAt: Number.isFinite(addDate) && addDate > 0 && addDate < 1e11 ? Math.round(addDate * 1000) : 0,
    });
  }
  return bookmarks;
}

function chromeDate(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  // Chrome хранит микросекунды с 1601-01-01; переводим в миллисекунды Unix.
  const ms = Math.round(n / 1000 - 11644473600000);
  return ms > 946684800000 && ms < 4102444800000 ? ms : 0;
}

/* Chrome/Chromium Bookmarks JSON: { roots: { bookmark_bar: { children: [...] }, other: {...}, synced: {...} } }. */
function parseChromeJson(data) {
  const out = [];
  const roots = data && data.roots;
  if (!roots || typeof roots !== 'object') return out;
  const fallbackNames = { bookmark_bar: 'Панель закладок', other: 'Другие закладки', synced: 'Мобильные закладки' };
  const walk = (node, path) => {
    if (!node || typeof node !== 'object' || out.length >= MAX_BOOKMARKS * 2) return;
    const isUrl = node.type === 'url' || (typeof node.url === 'string' && !Array.isArray(node.children));
    if (isUrl) {
      const url = normalizeBookmarkUrl(node.url);
      if (!url) return;
      out.push({ title: cleanTitle(node.name, url), url, folder: sanitizeFolder(path.join(' / ')), favicon: '', addedAt: chromeDate(node.date_added) });
      return;
    }
    const name = sanitizeFolder(typeof node.name === 'string' ? node.name : '');
    const next = name ? [...path, name] : path;
    if (Array.isArray(node.children)) for (const child of node.children) walk(child, next);
  };
  for (const key of Object.keys(roots)) {
    const root = roots[key];
    if (!root || typeof root !== 'object') continue;
    const rootName = sanitizeFolder(typeof root.name === 'string' && root.name.trim() ? root.name : (fallbackNames[key] || key));
    const base = rootName ? [rootName] : [];
    if (Array.isArray(root.children)) for (const child of root.children) walk(child, base);
  }
  return out;
}

function sanitizeBookmark(raw, { now = Date.now(), keepId = true, idFactory = defaultId } = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const url = normalizeBookmarkUrl(raw.url);
  if (!url) return null;
  return {
    id: keepId && typeof raw.id === 'string' && raw.id ? raw.id.slice(0, 64) : idFactory(),
    title: cleanTitle(raw.title != null ? raw.title : raw.name, url),
    url,
    favicon: cleanFavicon(raw.favicon),
    folder: sanitizeFolder(raw.folder != null ? raw.folder : raw.folderPath),
    addedAt: Number(raw.addedAt) > 0 && Number.isFinite(Number(raw.addedAt)) ? Math.round(Number(raw.addedAt)) : now,
  };
}

let idSeq = 0;
function defaultId() {
  idSeq = (idSeq + 1) % 100000;
  return `bm-${Date.now().toString(36)}-${idSeq.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function parseJsonBookmarks(text) {
  let data;
  try { data = JSON.parse(text); } catch { return { ok: false, error: 'Файл не похож на JSON' }; }
  if (data && !Array.isArray(data) && data.roots && typeof data.roots === 'object') {
    const bookmarks = parseChromeJson(data);
    return { ok: true, format: 'chrome-json', bookmarks };
  }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.bookmarks) ? data.bookmarks : null);
  if (!list) return { ok: false, error: 'В JSON нет списка закладок (ожидается массив или поле bookmarks)' };
  const bookmarks = [];
  for (const item of list) {
    const bookmark = sanitizeBookmark(item, { keepId: false });
    if (bookmark) bookmarks.push(bookmark);
  }
  return { ok: true, format: 'lume-json', bookmarks };
}

function parseBookmarkFile(content) {
  const text = String(content == null ? '' : content).replace(/^\uFEFF/, '').trim();
  if (!text) return { ok: false, error: 'Файл пуст' };
  if (text.startsWith('{') || text.startsWith('[')) return parseJsonBookmarks(text);
  if (/<(?:!doctype\s+netscape-bookmark-file|dl\b|a\s[^>]*href|h3\b)/i.test(text)) {
    const bookmarks = parseNetscapeHtml(text);
    if (!bookmarks.length) return { ok: false, error: 'В HTML-файле не найдено ни одной закладки с адресом http(s)' };
    return { ok: true, format: 'html', bookmarks };
  }
  return { ok: false, error: 'Не удалось распознать файл: нужен HTML-файл закладок (Chrome, Edge, Firefox) или JSON' };
}

function sanitizeBookmarkList(bookmarks, option = {}) {
  const list = Array.isArray(bookmarks) ? bookmarks : [];
  const result = [];
  const seen = new Set();
  for (const raw of list) {
    const bookmark = sanitizeBookmark(raw, { now: option.now || Date.now(), keepId: true });
    if (!bookmark || seen.has(bookmark.url)) continue;
    seen.add(bookmark.url);
    result.push(bookmark);
    if (result.length >= MAX_BOOKMARKS) break;
  }
  return result;
}

function serializeNetscapeHtml(bookmarks, now = Date.now()) {
  const list = sanitizeBookmarkList(bookmarks, { now });
  const root = { children: [], folders: new Map() };
  for (const bookmark of list) {
    let node = root;
    for (const part of bookmark.folder.split(' / ').filter(Boolean)) {
      if (!node.folders.has(part)) {
        const child = { name: part, children: [], folders: new Map() };
        node.folders.set(part, child);
        node.children.push({ folder: child });
      }
      node = node.folders.get(part);
    }
    node.children.push({ bookmark });
  }
  const seconds = (ms) => Math.floor((Number(ms) > 0 ? Number(ms) : now) / 1000);
  const lines = [
    '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
    '<!-- This is an automatically generated file.',
    '     It will be read and overwritten.',
    '     DO NOT EDIT! -->',
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    '<TITLE>Bookmarks</TITLE>',
    '<H1>Bookmarks</H1>',
    '<DL><p>',
  ];
  const emit = (node, depth) => {
    const pad = '    '.repeat(depth);
    for (const child of node.children) {
      if (child.folder) {
        lines.push(`${pad}<DT><H3 ADD_DATE="${seconds(0)}" LAST_MODIFIED="${seconds(0)}">${escapeHtml(child.folder.name)}</H3>`);
        lines.push(`${pad}<DL><p>`);
        emit(child.folder, depth + 1);
        lines.push(`${pad}</DL><p>`);
      } else if (child.bookmark) {
        lines.push(`${pad}<DT><A HREF="${escapeHtml(child.bookmark.url)}" ADD_DATE="${seconds(child.bookmark.addedAt)}">${escapeHtml(child.bookmark.title)}</A>`);
      }
    }
  };
  emit(root, 1);
  lines.push('</DL><p>');
  return `${lines.join('\n')}\n`;
}

function serializeJsonBookmarks(bookmarks, now = Date.now()) {
  const list = sanitizeBookmarkList(bookmarks, { now });
  return `${JSON.stringify({
    format: 'lume-bookmarks',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    count: list.length,
    bookmarks: list.map((b) => ({ title: b.title, url: b.url, folder: b.folder, favicon: b.favicon, addedAt: b.addedAt })),
  }, null, 2)}\n`;
}

function serializeBookmarkFile(bookmarks, format = 'html', now = Date.now()) {
  return format === 'json' ? serializeJsonBookmarks(bookmarks, now) : serializeNetscapeHtml(bookmarks, now);
}

/* Добавляет импортированные закладки к существующим: без дублей по URL и без потери папок.
   Возвращает новый список (существующие сохраняют id и порядок). */
function mergeBookmarks(existing, incoming, options = {}) {
  const max = Number(options.max) > 0 ? Number(options.max) : MAX_BOOKMARKS;
  const now = options.now || Date.now();
  const idFactory = typeof options.idFactory === 'function' ? options.idFactory : defaultId;
  const result = [];
  const seen = new Set();
  const accept = (raw, keepId) => {
    if (!raw || typeof raw !== 'object') return false;
    const url = normalizeBookmarkUrl(raw.url);
    if (!url || seen.has(url) || result.length >= max) return false;
    const bookmark = sanitizeBookmark(raw, { now, keepId, idFactory });
    if (!bookmark || seen.has(bookmark.url) || result.length >= max) return false;
    seen.add(bookmark.url);
    result.push(bookmark);
    return true;
  };
  for (const raw of Array.isArray(existing) ? existing : []) accept(raw, true);
  const before = result.length;
  const list = Array.isArray(incoming) ? incoming : [];
  for (const raw of list) accept(raw, false);
  const added = result.length - before;
  return { bookmarks: result, added, skipped: Math.max(0, list.length - added) };
}

module.exports = {
  MAX_BOOKMARKS,
  decodeEntities,
  escapeHtml,
  normalizeBookmarkUrl,
  sanitizeFolder,
  parseNetscapeHtml,
  parseChromeJson,
  parseJsonBookmarks,
  parseBookmarkFile,
  sanitizeBookmark,
  sanitizeBookmarkList,
  serializeNetscapeHtml,
  serializeJsonBookmarks,
  serializeBookmarkFile,
  mergeBookmarks,
};
