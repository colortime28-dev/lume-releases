/* Lume · импорт истории и паролей из других браузеров.
   Чистые функции разбора без зависимостей от Electron — используются в main-процессе
   (IPC data:import-history / data:import-passwords) и проверяются в tests/importers.js.

   Понимаем:
   — пароли: CSV из Chrome / Edge / Яндекс Браузера (и Firefox при экспорте в CSV с колонками
     url/username/password) и таблицу с разделителем «;»/табуляция; кавычки и переводы строк
     внутри полей поддерживаются;
   — историю: JSON-массив [{url, title, visitedAt}] (так историю отдаёт Lume и удобно
     готовить вручную) и сырой CSV-экспорт истории (Chrome «History Export» и аналоги). */
'use strict';

const MAX_HISTORY_IMPORT = 20000;
const MAX_PASSWORD_IMPORT = 5000;
const MAX_URL = 2048;
const MAX_TITLE = 300;
const MAX_USERNAME = 512;
const MAX_PASSWORD = 2048;

function cleanText(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);
}

function normalizeHttpUrl(raw) {
  let text = String(raw == null ? '' : raw).trim();
  if (!text || text.length > MAX_URL) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(text)) text = `https://${text}`;
  try {
    const u = new URL(text);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href;
  } catch {
    return '';
  }
}

// Заголовок страницы из адреса: «example.com/path» → «example.com».
function titleFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '') || url;
  } catch {
    return url;
  }
}

/* ------------------------------------------------------------------ */
/*  CSV                                                                */
/* ------------------------------------------------------------------ */

// Разбор CSV по RFC 4180: поля в кавычках могут содержать разделитель, кавычки ("") и переводы строк.
function parseCsv(text) {
  const s = String(text == null ? '' : text).replace(/^\ufeff/, '');
  const firstLine = s.slice(0, s.indexOf('\n') === -1 ? s.length : s.indexOf('\n'));
  const delim = (firstLine.match(/\t/g) || []).length > (firstLine.match(/;/g) || []).length
    ? '\t'
    : ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"') {
        if (s[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field === '') { quoted = true; continue; }
    if (ch === delim) { row.push(field); field = ''; continue; }
    if (ch === '\r') continue;
    if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; continue; }
    field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return { delim, rows };
}

function headerIndex(row, patterns) {
  for (let i = 0; i < row.length; i += 1) {
    const cell = String(row[i] || '').trim().toLowerCase().replace(/^"|"$/g, '');
    if (patterns.some((re) => re.test(cell))) return i;
  }
  return -1;
}

/* ------------------------------------------------------------------ */
/*  Пароли                                                             */
/* ------------------------------------------------------------------ */

const PASSWORD_HEADERS = {
  url: [/^url$/, /^origin/, /^website$/, /^site$/, /^сайт$/, /^адрес$/, /^ссылка$/, /^hostname$/, /^login_?uri$/],
  username: [/^username$/, /^user(name)?$/, /^login$/, /^e-?mail$/, /^логин$/, /^имя пользователя$/, /^почта$/],
  password: [/^password$/, /^пароль$/, /^pass$/],
  title: [/^name$/, /^title$/, /^название$/, /^заголовок$/, /^имя$/],
  notes: [/^note(s)?$/, /^comment$/, /^примечание$/, /^заметка$/],
};

function looksLikePasswordHeader(row) {
  const pass = headerIndex(row, PASSWORD_HEADERS.password);
  const user = headerIndex(row, PASSWORD_HEADERS.username);
  const url = headerIndex(row, PASSWORD_HEADERS.url);
  return pass >= 0 && (user >= 0 || url >= 0);
}

function looksLikePasswordRow(row) {
  // Chrome/Edge: name,url,username,password,note; Firefox: url,username,password,...
  if (!Array.isArray(row) || row.length < 3) return false;
  const url = row.find((cell) => /^https?:\/\//i.test(String(cell || '').trim()));
  const pass = row.find((cell, index) => index > 0 && row.indexOf(cell) !== index && String(cell || '').length > 0);
  return !!(url && pass);
}

// Разбирает CSV с паролями (Chrome/Edge/Яндекс/Firefox или заголовок на русском).
// Возвращает { entries: [{ title, url, username, password, notes }], skipped }.
function parsePasswordsCsv(text) {
  const { rows } = parseCsv(text);
  if (!rows.length) return { entries: [], skipped: 0 };
  let urlIdx = 0;
  let userIdx = 1;
  let passIdx = 2;
  let titleIdx = -1;
  let notesIdx = -1;
  let start = 0;
  if (looksLikePasswordHeader(rows[0])) {
    urlIdx = headerIndex(rows[0], PASSWORD_HEADERS.url);
    userIdx = headerIndex(rows[0], PASSWORD_HEADERS.username);
    passIdx = headerIndex(rows[0], PASSWORD_HEADERS.password);
    titleIdx = headerIndex(rows[0], PASSWORD_HEADERS.title);
    notesIdx = headerIndex(rows[0], PASSWORD_HEADERS.notes);
    start = 1;
  } else if (rows[0].length >= 5 && /^https?:\/\//i.test(String(rows[0][1] || '').trim())) {
    // Chrome/Edge без заголовка: name,url,username,password,note.
    urlIdx = 1; userIdx = 2; passIdx = 3; titleIdx = 0; notesIdx = 4;
  } else if (rows[0].length >= 4 && /^https?:\/\//i.test(String(rows[0][0] || '').trim())) {
    // Firefox: url,username,password,httpRealm,formActionOrigin,...
    urlIdx = 0; userIdx = 1; passIdx = 2;
  }
  const entries = [];
  const seen = new Set();
  let skipped = 0;
  for (let r = start; r < rows.length; r += 1) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell || '').trim() === '')) continue;
    const url = normalizeHttpUrl(row[urlIdx]);
    const password = cleanText(row[passIdx], MAX_PASSWORD);
    const username = cleanText(userIdx >= 0 ? row[userIdx] : '', MAX_USERNAME);
    if (!url || !password) { skipped += 1; continue; }
    const title = cleanText(titleIdx >= 0 ? row[titleIdx] : '', MAX_TITLE) || titleFromUrl(url);
    const notes = cleanText(notesIdx >= 0 ? row[notesIdx] : '', 5000);
    const key = `${url}\u0000${username}\u0000${password}`;
    if (seen.has(key)) { skipped += 1; continue; }
    seen.add(key);
    entries.push({ title, url, username, password, notes });
    if (entries.length >= MAX_PASSWORD_IMPORT) break;
  }
  return { entries, skipped };
}

/* ------------------------------------------------------------------ */
/*  История                                                            */
/* ------------------------------------------------------------------ */

function normalizeHistoryEntry(item, fallbackTs = 0) {
  if (!item || typeof item !== 'object') return null;
  const url = normalizeHttpUrl(item.url || item.uri || item.link);
  if (!url) return null;
  const title = cleanText(item.title || item.name, MAX_TITLE) || titleFromUrl(url);
  let ts = Number(item.visitedAt != null ? item.visitedAt : (item.lastVisitTime != null ? item.lastVisitTime : (item.time != null ? item.time : item.date)));
  if (!Number.isFinite(ts) || ts <= 0) return { url, title, visitedAt: fallbackTs || Date.now() };
  // Chrome отдаёт время в микросекундах от 1601 года — переводим в миллисекунды Unix.
  if (ts > 1e14) ts = Math.round(ts / 1000 - 11644473600000);
  else if (ts < 1e11) ts = Math.round(ts * 1000);
  if (ts < 0 || ts > Date.now() + 86400000) ts = Date.now();
  return { url, title, visitedAt: ts };
}

function parseHistoryJson(text) {
  let data;
  try { data = JSON.parse(String(text == null ? '' : text).replace(/^\ufeff/, '')); } catch { return { entries: [], skipped: 0, error: 'Файл не похож на JSON с историей' }; }
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.history) ? data.history : (data && Array.isArray(data.items) ? data.items : null));
  if (!list) return { entries: [], skipped: 0, error: 'В JSON нет списка истории' };
  const entries = [];
  let skipped = 0;
  // Записям без времени из того же импорта даём общий момент импорта: так повторный
  // импорт того же файла даёт те же ключи (url+время) и не плодит дубли.
  const importTs = Date.now();
  for (const item of list) {
    const entry = normalizeHistoryEntry(item, importTs);
    if (!entry) { skipped += 1; continue; }
    entries.push(entry);
    if (entries.length >= MAX_HISTORY_IMPORT) break;
  }
  return { entries, skipped };
}

// CSV истории: колонки url/title/visitedAt (или Chrome History Export: url, title, visitTime/visit_time, ...).
function parseHistoryCsv(text) {
  const { rows } = parseCsv(text);
  if (!rows.length) return { entries: [], skipped: 0, error: 'Пустой файл' };
  let urlIdx = 0; let titleIdx = 1; let timeIdx = 2;
  let start = 0;
  const head = rows[0].map((c) => String(c || '').trim().toLowerCase());
  const u = headerIndex(rows[0], [/^url$/, /^uri$/, /^адрес$/, /^ссылка$/]);
  const t = headerIndex(rows[0], [/^title$/, /^name$/, /^название$/, /^заголовок$/]);
  const v = headerIndex(rows[0], [/^visitedat$/, /^lastvisittime$/, /^visittime$/, /^visit_time$/, /^time$/, /^date$/, /^дата$/]);
  if (u >= 0 && (t >= 0 || v >= 0)) {
    urlIdx = u; titleIdx = t; timeIdx = v; start = 1;
  } else if (head.every((c) => !/^https?:\/\//i.test(c)) && rows.length > 1) {
    // Неизвестная строка заголовка — пропускаем её.
    start = 1;
  }
  const entries = [];
  let skipped = 0;
  const importTs = Date.now();
  for (let r = start; r < rows.length; r += 1) {
    const row = rows[r];
    if (!row || row.every((cell) => String(cell || '').trim() === '')) continue;
    const url = normalizeHttpUrl(row[urlIdx]);
    if (!url) { skipped += 1; continue; }
    const rawTime = timeIdx >= 0 ? String(row[timeIdx] || '').trim() : '';
    let ts = Number(rawTime);
    if (!Number.isFinite(ts) || ts <= 0) ts = Date.parse(rawTime);
    if (!Number.isFinite(ts) || ts <= 0) ts = 0;
    const entry = normalizeHistoryEntry({ url, title: row[titleIdx], visitedAt: ts || importTs }, importTs);
    if (!entry) { skipped += 1; continue; }
    entries.push(entry);
    if (entries.length >= MAX_HISTORY_IMPORT) break;
  }
  return { entries, skipped };
}

// Автоопределение формата истории: JSON или CSV.
function parseHistoryFile(text) {
  const s = String(text == null ? '' : text).replace(/^\ufeff/, '').trim();
  if (!s) return { entries: [], skipped: 0, error: 'Файл пуст' };
  if (s[0] === '[' || s[0] === '{') return parseHistoryJson(s);
  return parseHistoryCsv(s);
}

// Автоопределение формата паролей: CSV (таблица) — всё остальное считаем ошибкой.
function parsePasswordFile(text) {
  const s = String(text == null ? '' : text).replace(/^\ufeff/, '').trim();
  if (!s) return { entries: [], skipped: 0, error: 'Файл пуст' };
  const { rows } = parseCsv(s);
  if (!rows.length) return { entries: [], skipped: 0, error: 'Пустой файл' };
  return parsePasswordsCsv(s);
}

// Слияние истории Lume с импортированной: свежие записи сверху, дубли по url+времени отбрасываются,
// максимум 300 записей (столько же хранит сам Lume) — старые вытесняются.
function mergeHistory(existing, incoming, max = 300) {
  const list = Array.isArray(existing) ? existing.filter((h) => h && typeof h.url === 'string') : [];
  // Ключ дубля — нормализованный адрес + время (адрес из старого профиля может быть
  // записан с www, заглавными буквами или без завершающего «/»).
  const keyOf = (url, ts) => `${normalizeHttpUrl(url) || String(url || '')}\u0000${Number(ts) || 0}`;
  const seen = new Set(list.map((h) => keyOf(h.url, h.visitedAt)));
  let added = 0;
  let skipped = 0;
  const merged = list.slice();
  for (const item of Array.isArray(incoming) ? incoming : []) {
    if (!item || typeof item.url !== 'string') continue;
    const url = normalizeHttpUrl(item.url);
    if (!url) continue;
    const ts = Number(item.visitedAt) || 0;
    const key = keyOf(url, ts);
    if (seen.has(key)) {
      // Дубль уже есть в истории (в renderer у него может быть favicon) — обновляем
      // заголовок, если в импорте он информативнее, и favicon не трогаем.
      const existingItem = merged.find((h) => keyOf(h.url, h.visitedAt) === key);
      if (existingItem && item.title && !existingItem.title) existingItem.title = String(item.title).slice(0, MAX_TITLE);
      skipped += 1; continue;
    }
    seen.add(key);
    merged.push({ url, title: String(item.title || titleFromUrl(url)).slice(0, MAX_TITLE), favicon: '', visitedAt: ts || Date.now() });
    added += 1;
  }
  merged.sort((a, b) => (Number(b.visitedAt) || 0) - (Number(a.visitedAt) || 0));
  if (merged.length > max) merged.length = max;
  return { history: merged, added, skipped, total: list.length };
}

module.exports = {
  MAX_HISTORY_IMPORT,
  MAX_PASSWORD_IMPORT,
  parseCsv,
  normalizeHttpUrl,
  parsePasswordsCsv,
  parsePasswordFile,
  parseHistoryJson,
  parseHistoryCsv,
  parseHistoryFile,
  mergeHistory,
  titleFromUrl,
};
