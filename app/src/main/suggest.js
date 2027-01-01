/* Lume · поисковые подсказки из интернета
   Запросы к выбранному поисковику идут из главного процесса: так не нужно
   ослаблять CSP интерфейса, а приватное окно просто не вызывает этот модуль. */
'use strict';

const DEFAULT_TIMEOUT_MS = 2500;
const DEFAULT_CACHE_TTL_MS = 10 * 60 * 1000;
const FAILED_CACHE_TTL_MS = 20 * 1000;
const MAX_CACHE_ENTRIES = 200;
const MAX_QUERY_LENGTH = 160;
const MAX_SUGGESTION_LENGTH = 200;
const MAX_RESULTS = 8;

const BROWSER_HEADERS = {
  Accept: 'application/json, text/javascript, */*; q=0.01',
  'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
};

// Каждый провайдер отдаёт JSON-массив вида [query, [suggestions...]] (Google — с доп. полями).
// У DuckDuckGo без type=list приходит [{ phrase }], это тоже разбираем в parseSuggestions.
const PROVIDERS = {
  google: {
    name: 'Google',
    endpoint: 'https://suggestqueries.google.com/complete/search',
    params: (query) => ({ client: 'chrome', hl: 'ru', q: query }),
  },
  yandex: {
    name: 'Яндекс',
    endpoint: 'https://suggest.yandex.ru/suggest-ff.cgi',
    params: (query) => ({ part: query, lang: 'ru' }),
  },
  duckduckgo: {
    name: 'DuckDuckGo',
    endpoint: 'https://duckduckgo.com/ac/',
    params: (query) => ({ q: query, type: 'list' }),
  },
  bing: {
    name: 'Bing',
    endpoint: 'https://api.bing.com/osjson.aspx',
    params: (query) => ({ query, market: 'ru-RU' }),
  },
};

const ENGINE_ALIASES = {
  google: 'google',
  yandex: 'yandex',
  duckduckgo: 'duckduckgo',
  ddg: 'duckduckgo',
  bing: 'bing',
};

function normalizeEngine(engine) {
  const key = String(engine ?? '').trim().toLowerCase();
  return ENGINE_ALIASES[key] || '';
}

function sanitizeQuery(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_QUERY_LENGTH)
    .trim();
}

function cleanSuggestion(raw) {
  const text = typeof raw === 'string'
    ? raw
    : (raw && typeof raw === 'object' && typeof raw.text === 'string' ? raw.text : '');
  return String(text || '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_SUGGESTION_LENGTH)
    .trim();
}

function parseSuggestions(data) {
  let value = data;
  if (typeof value === 'string') {
    let text = value.trim();
    if (!text) return [];
    // На случай JSONP-обёртки: callback([...]).
    const jsonp = /^[\w$.]+\(([\s\S]*)\);?$/.exec(text);
    if (jsonp) text = jsonp[1];
    try { value = JSON.parse(text); } catch { return []; }
  }
  let list = null;
  if (Array.isArray(value)) {
    if (value.length >= 2 && Array.isArray(value[1])) list = value[1];
    else if (value.every((item) => typeof item === 'string')) list = value;
    else if (value.every((item) => item && typeof item === 'object' && typeof item.phrase === 'string')) {
      list = value.map((item) => item.phrase);
    }
  } else if (value && typeof value === 'object') {
    if (Array.isArray(value.suggestions)) list = value.suggestions;
    else if (Array.isArray(value.results)) list = value.results;
    else if (Array.isArray(value.phrases)) list = value.phrases;
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const text = cleanSuggestion(item);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length >= MAX_RESULTS) break;
  }
  return out;
}

function buildSuggestUrl(engine, query, baseUrl = '') {
  const provider = normalizeEngine(engine);
  if (!provider) return '';
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(PROVIDERS[provider].params(query))) params.set(name, value);
  const root = String(baseUrl || '').replace(/\/+$/, '');
  // LUME_SUGGEST_TEST_BASE подменяет только хост: smoke-тест подставляет свой сервер.
  if (root) return `${root}/suggest/${provider}?${params.toString()}`;
  return `${PROVIDERS[provider].endpoint}?${params.toString()}`;
}

function createSuggester({
  fetchImpl = (url, init) => fetch(url, init),
  baseUrl = '',
  timeoutMs = DEFAULT_TIMEOUT_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  failedCacheTtlMs = FAILED_CACHE_TTL_MS,
  maxCache = MAX_CACHE_ENTRIES,
  userAgent = '',
  now = () => Date.now(),
} = {}) {
  const cache = new Map(); // key -> { at, ttl, suggestions }
  const inflight = new Map(); // key -> { callbacks: [] }

  function remember(key, suggestions, ttl) {
    if (cache.has(key)) cache.delete(key);
    cache.set(key, { at: now(), ttl, suggestions });
    while (cache.size > maxCache) cache.delete(cache.keys().next().value);
  }

  function fromCache(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (now() - entry.at > entry.ttl) {
      cache.delete(key);
      return null;
    }
    // Освежаем запись, чтобы давно использованные подсказки оставались дольше.
    cache.delete(key);
    cache.set(key, entry);
    return entry.suggestions;
  }

  async function fetchRemote(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { ...BROWSER_HEADERS };
      if (userAgent) headers['User-Agent'] = userAgent;
      const res = await fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers,
      });
      if (!res || !res.ok) return { ok: false, error: `http ${res ? res.status : 0}`, suggestions: [] };
      const text = await res.text();
      return { ok: true, suggestions: parseSuggestions(text) };
    } catch (error) {
      const aborted = error && (error.name === 'AbortError' || /abort/i.test(String(error.message || '')));
      return { ok: false, error: aborted ? 'timeout' : 'network', suggestions: [] };
    } finally {
      clearTimeout(timer);
    }
  }

  async function query(engine, rawQuery) {
    const provider = normalizeEngine(engine);
    const queryText = sanitizeQuery(rawQuery);
    if (!provider || !queryText) {
      return { ok: true, engine: provider || 'none', query: queryText, suggestions: [], skipped: true };
    }
    const key = `${provider}:${queryText.toLowerCase()}`;
    const cached = fromCache(key);
    if (cached) {
      return { ok: true, engine: provider, query: queryText, suggestions: cached.slice(), cached: true };
    }
    const running = inflight.get(key);
    if (running) {
      return new Promise((resolve) => {
        running.callbacks.push((result) => resolve({ ...result, query: queryText }));
      });
    }

    return new Promise((resolve) => {
      const entry = { callbacks: [resolve] };
      inflight.set(key, entry);
      const url = buildSuggestUrl(provider, queryText, baseUrl);
      fetchRemote(url).then((result) => {
        const ttl = result.ok ? cacheTtlMs : failedCacheTtlMs;
        remember(key, result.ok ? result.suggestions : [], ttl);
        const payload = {
          ok: result.ok,
          engine: provider,
          query: queryText,
          suggestions: result.suggestions,
          ...(result.error ? { error: result.error } : {}),
        };
        inflight.delete(key);
        for (const callback of entry.callbacks) {
          try { callback(payload); } catch { /* ignore */ }
        }
      });
    });
  }

  return {
    query,
    clearCache: () => cache.clear(),
    providers: () => Object.keys(PROVIDERS),
  };
}

module.exports = {
  createSuggester,
  parseSuggestions,
  sanitizeQuery,
  buildSuggestUrl,
  normalizeEngine,
  PROVIDERS,
  DEFAULT_TIMEOUT_MS,
};
