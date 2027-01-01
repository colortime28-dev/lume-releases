/* Lume · встроенный переводчик.
   Переводит текст через бесплатный веб-эндпоинт Google Translate (client=gtx, без ключа
   и регистрации) из главного процесса — без CORS и без зависимостей.
   Модуль не зависит от Electron: fetch передаётся параметром, поэтому его можно
   проверять без сети (tests/translate.js).

   Особенности:
   - длинный текст режется на куски по границам предложений/пробелов (лимит gtx ~5000 символов);
   - несколько коротких строк отправляются одним запросом через перевод строки
     (Google сохраняет количество строк), а если разбиение не совпало — переводим по одной;
   - повторные тексты берутся из кеша (LRU на 600 записей): перевод страницы и повторное
     включение после «Оригинала» не тратят запросы. */
'use strict';

const ENDPOINT = 'https://translate.googleapis.com/translate_a/single';
const MAX_CHUNK = 4200; // максимум символов в одном запросе
const MAX_BATCH_CHARS = 3200; // максимум символов в пачке строк
const MAX_BATCH_LINES = 60; // максимум строк в пачке
const CACHE_LIMIT = 600;
const REQUEST_TIMEOUT_MS = 15000;

const LANG_LABELS = {
  ru: 'русский',
  en: 'английский',
  uk: 'украинский',
  de: 'немецкий',
  fr: 'французский',
  es: 'испанский',
  it: 'итальянский',
  pl: 'польский',
  tr: 'турецкий',
  kk: 'казахский',
  'zh-CN': 'китайский (упрощённый)',
  ja: 'японский',
  ko: 'корейский',
};

function langLabel(code) {
  return LANG_LABELS[String(code || '').toLowerCase()] || LANG_LABELS[String(code || '')] || 'русский';
}

// Разбивает длинный текст на куски не длиннее maxLen, стараясь резать по концу
// предложения/строки/пробела. Пробелы на стыке кусков сохраняются в glue.
function splitChunks(text, maxLen = MAX_CHUNK) {
  const pieces = [];
  let rest = String(text == null ? '' : text);
  while (rest.length > maxLen) {
    const window = rest.slice(0, maxLen);
    let cut = -1;
    for (const sep of ['\n', '。', '！', '？', '. ', '! ', '? ', '; ', ', ', ' ']) {
      const idx = window.lastIndexOf(sep);
      if (idx >= 0 && idx + sep.length > cut) cut = idx + sep.length;
    }
    if (cut < maxLen * 0.3) cut = maxLen;
    let head = rest.slice(0, cut);
    rest = rest.slice(cut);
    let glue = '';
    const tailMatch = /(\s+)$/.exec(head);
    if (tailMatch) { glue = tailMatch[1]; head = head.slice(0, head.length - glue.length); }
    const leadMatch = /^(\s+)/.exec(rest);
    if (leadMatch) { if (!glue) glue = leadMatch[1]; rest = rest.slice(leadMatch[1].length); }
    if (head) pieces.push({ text: head, glue });
  }
  const tail = rest.trim();
  if (tail) pieces.push({ text: tail, glue: '' });
  return pieces;
}

// Разбирает ответ gtx: [[[перевод, оригинал, ...], ...], null, "en", ...].
function parseGtx(payload) {
  const segments = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : [];
  const translated = segments.map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : '')).join('');
  const detected = Array.isArray(payload) && typeof payload[2] === 'string' ? payload[2] : '';
  return { translated, detected };
}

const hasLetters = (text) => /\p{L}/u.test(String(text || ''));

function createTranslator(options = {}) {
  const {
    fetchImpl = (...args) => globalThis.fetch(...args),
    endpoint = ENDPOINT,
    timeoutMs = REQUEST_TIMEOUT_MS,
    cacheLimit = CACHE_LIMIT,
  } = options;

  const cache = new Map(); // `${from}|${to}|${text}` -> { text, detected }

  function cacheGet(key) {
    if (!cache.has(key)) return undefined;
    const value = cache.get(key);
    cache.delete(key);
    cache.set(key, value);
    return value;
  }

  function cacheSet(key, value) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, value);
    while (cache.size > cacheLimit) cache.delete(cache.keys().next().value);
  }

  async function requestRaw(text, { from, to, signal }) {
    const params = new URLSearchParams();
    params.set('client', 'gtx');
    params.set('sl', from || 'auto');
    params.set('tl', to || 'ru');
    params.set('dt', 't');
    const body = 'q=' + encodeURIComponent(text);
    let controller = null;
    let timer = null;
    let requestSignal = signal;
    if (typeof AbortController === 'function') {
      controller = new AbortController();
      if (signal) {
        if (signal.aborted) controller.abort();
        else signal.addEventListener('abort', () => { try { controller.abort(); } catch { /* ignore */ } }, { once: true });
      }
      timer = setTimeout(() => { try { controller.abort(); } catch { /* ignore */ } }, timeoutMs);
      if (timer && typeof timer.unref === 'function') timer.unref();
      requestSignal = controller.signal;
    }
    try {
      const response = await fetchImpl(`${endpoint}?${params.toString()}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' },
        body,
        signal: requestSignal,
      });
      if (!response || !response.ok) {
        const status = response && response.status ? response.status : 'сеть';
        throw new Error(`Сервис перевода недоступен (${status})`);
      }
      let data;
      try { data = await response.json(); } catch { throw new Error('Сервис перевода вернул некорректный ответ'); }
      return parseGtx(data);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Перевод одного текста (может быть длинным — режется на куски).
  async function translateOne(text, { from = 'auto', to = 'ru', signal, allowCache = true } = {}) {
    const src = String(text == null ? '' : text);
    if (!src.trim()) return { text: src, detected: '' };
    const key = `${from}|${to}|${src}`;
    if (allowCache) {
      const hit = cacheGet(key);
      if (hit) return hit;
    }
    const pieces = splitChunks(src, MAX_CHUNK);
    let result = '';
    let detected = '';
    for (const piece of pieces) {
      const out = await requestRaw(piece.text, { from, to, signal });
      result += out.translated.trim() + piece.glue;
      if (!detected && out.detected) detected = out.detected;
    }
    const value = { text: result.trim(), detected };
    cacheSet(key, value);
    return value;
  }

  // Пакетный перевод массива строк: возвращает { translations, detected, failed }.
  // Короткие строки склеиваются через "\n" в один запрос; если сервис вернул другое
  // число строк — пачка переводится по одной. Тексты без букв и пустые не отправляются.
  async function translateTexts(texts, { from = 'auto', to = 'ru', signal } = {}) {
    const list = Array.isArray(texts) ? texts.map((item) => String(item == null ? '' : item)) : [];
    const result = list.slice();
    const failed = new Set();
    let detected = '';
    if (!list.length) return { translations: result, detected, failed: 0 };

    const unique = [];
    const seen = new Set();
    for (const text of list) {
      const trimmed = text.trim();
      if (!trimmed || !hasLetters(trimmed)) continue;
      // Внутри строки перевода переносы заменяем пробелами: разделитель строк — только наш "\n".
      const single = text.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ');
      if (seen.has(single)) continue;
      seen.add(single);
      unique.push(single);
    }
    if (!unique.length) return { translations: result, detected, failed: 0 };

    const pending = []; // строки, которых нет в кеше
    const resolved = new Map(); // строка -> перевод
    for (const text of unique) {
      const hit = cacheGet(`${from}|${to}|${text}`);
      if (hit) { resolved.set(text, hit.text); if (!detected && hit.detected) detected = hit.detected; }
      else pending.push(text);
    }

    const batches = [];
    let current = [];
    let chars = 0;
    for (const text of pending) {
      if (current.length && (chars + text.length + 1 > MAX_BATCH_CHARS || current.length >= MAX_BATCH_LINES)) {
        batches.push(current);
        current = [];
        chars = 0;
      }
      current.push(text);
      chars += text.length + 1;
    }
    if (current.length) batches.push(current);

    let lastError = null;
    const runBatch = async (batch) => {
      if (batch.length === 1) {
        try {
          const out = await translateOne(batch[0], { from, to, signal });
          resolved.set(batch[0], out.text);
          if (!detected && out.detected) detected = out.detected;
        } catch (error) {
          lastError = error;
          for (const t of batch) failed.add(t);
        }
        return;
      }
      try {
        const out = await requestRaw(batch.join('\n'), { from, to, signal });
        const lines = out.translated.split('\n');
        if (lines.length === batch.length) {
          for (let i = 0; i < batch.length; i += 1) {
            const value = { text: lines[i].trim(), detected: out.detected || '' };
            resolved.set(batch[i], value.text);
            cacheSet(`${from}|${to}|${batch[i]}`, value);
          }
          if (!detected && out.detected) detected = out.detected;
          return;
        }
      } catch (error) {
        lastError = error;
      }
      // Разбиение не совпало или пачка не удалась — переводим строки по одной.
      let batchFailed = 0;
      for (const text of batch) {
        try {
          const out = await translateOne(text, { from, to, signal });
          resolved.set(text, out.text);
          if (!detected && out.detected) detected = out.detected;
        } catch (error) {
          lastError = error;
          failed.add(text);
          batchFailed += 1;
        }
      }
      if (batchFailed === batch.length) { /* все строки пачки не перевелись */ }
    };

    let cursor = 0;
    const workers = Array.from({ length: Math.min(3, batches.length) }, async () => {
      while (cursor < batches.length) {
        const batch = batches[cursor];
        cursor += 1;
        await runBatch(batch);
      }
    });
    await Promise.all(workers);

    // Если не перевелось ничего из непустых — это ошибка сервиса, а не «частичный» перевод.
    if (failed.size && failed.size >= unique.length) {
      throw lastError || new Error('Сервис перевода недоступен');
    }

    for (let i = 0; i < list.length; i += 1) {
      const trimmed = list[i].trim();
      if (!trimmed || !hasLetters(trimmed)) continue;
      const single = list[i].replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ');
      if (resolved.has(single)) {
        // Сохраняем ведущие/хвостовые пробелы исходного текстового узла.
        const lead = /^\s*/.exec(list[i])[0];
        const tail = /\s*$/.exec(list[i])[0];
        result[i] = lead + resolved.get(single) + tail;
      }
    }
    return { translations: result, detected, failed: failed.size };
  }

  async function translate(text, { from = 'auto', to = 'ru', signal } = {}) {
    const out = await translateOne(text, { from, to, signal });
    return out;
  }

  return { translate, translateTexts, _cacheSize: () => cache.size };
}

module.exports = {
  ENDPOINT,
  MAX_CHUNK,
  LANG_LABELS,
  langLabel,
  splitChunks,
  parseGtx,
  hasLetters,
  createTranslator,
};
