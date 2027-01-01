/* Lume · встроенный блокировщик рекламы.
   Сетевые правила собраны из EasyList и RU AdList (см. filters/NOTICE.md), плюс небольшой
   список CSS-селекторов для скрытия баннеров. Движок работает в главном процессе:
   webRequest.onBeforeRequest решает, отменить ли запрос, а webContents.insertCSS скрывает
   рекламные блоки на странице. Пока блокировщик выключен, движок даже не загружается. */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const FILTERS_DIR = path.join(__dirname, 'filters');
const MAX_ALLOWLIST = 200;

// Локальный список Lume: популярные трекеры и рекламные сегменты пути, которых нет
// в выгруженном подмножестве EasyList/RU AdList (Hotjar, Sentry, Метрика, Google Analytics 4 и т. п.).
const LOCAL_BLOCKED_HOSTS = new Set([
  'doubleclick.net', 'googleadservices.com', 'googlesyndication.com', 'googletagservices.com',
  'adservice.google.com', '2mdn.net', 'ads.youtube.com',
  'adnxs.com', 'adsrvr.org', 'amazon-adsystem.com', 'criteo.com', 'criteo.net',
  'taboola.com', 'outbrain.com', 'adform.net', 'pubmatic.com', 'rubiconproject.com', 'magnite.com',
  'openx.net', 'casalemedia.com', 'sharethrough.com', 'teads.tv', 'smartadserver.com',
  'advertising.com', 'adroll.com', 'quantserve.com', 'scorecardresearch.com', 'moatads.com',
  'adsafeprotected.com', 'serving-sys.com', 'everesttech.net', 'demdex.net', 'omtrdc.net',
  'agkn.com', 'mathtag.com', 'bidswitch.net', 'crwdcntrl.net', 'exelator.com', 'eyeota.net',
  'krxd.net', 'lijit.com', 'liveintent.com', 'liadm.com', 'ml314.com', 'netmng.com',
  'nr-data.net', 'onaudience.com', 'perfectaudience.com', 'rlcdn.com', 'simpli.fi', 'sitescout.com',
  'spotxchange.com', 'tapad.com', 'tremorhub.com', 'triplelift.com', 'turn.com', 'yieldmo.com',
  'zemanta.com', '3lift.com', 'indexww.com', 'bttrack.com', 'media.net', 'mgid.com', 'zergnet.com',
  'revcontent.com', 'adyoulike.com', 'adcolony.com', 'applovin.com',
  'an.yandex.ru', 'ads.adfox.ru', 'adfox.ru', 'ad.mail.ru', 'reklama.mail.ru', 'marketgid.com',
  'lentainform.com', 'mediasniper.ru', 'smi2.ru', 'relap.io', 'buzzoola.com', 'adhigh.net',
  'getintent.com', 'otm-r.com', 'adriver.ru', 'ad-srv.net', 'yadro.ru',
  'google-analytics.com', 'mc.yandex.ru', 'top-fwz1.mail.ru', 'counter.yadro.ru',
  'bat.bing.com', 'clarity.ms', 'hotjar.com', 'mixpanel.com', 'amplitude.com',
  'imrworldwide.com', 'comscore.com',
  'sentry-cdn.com', 'sentry.io', 'd2wy8f7a9ursnm.cloudfront.net', 'bugsnag.com',
  'segment.io', 'segment.com', 'fullstory.com', 'mouseflow.com', 'smartlook.com', 'logrocket.com',
  'datadoghq.com', 'newrelic.com',
]);

const LOCAL_BLOCKED_PATH_SEGMENTS = new Set([
  'ads', 'adserver', 'adservice', 'pagead', 'advert', 'adverts', 'advertising', 'banners', 'prebid',
  // Google Analytics 4 грузится с googletagmanager.com/gtag/js — блокируем только gtag, не трогая GTM-контейнеры.
  'gtag',
]);

function pathHasBlockedSegment(pathname) {
  const segments = String(pathname || '').toLowerCase().split('/');
  for (let i = 0; i < segments.length; i += 1) {
    if (segments[i] && LOCAL_BLOCKED_PATH_SEGMENTS.has(segments[i])) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/*  Исключения: сайты, для которых блокировка выключена                */
/* ------------------------------------------------------------------ */

function normalizeHost(value) {
  let host = String(value || '').trim().toLowerCase();
  if (!host) return '';
  if (host.includes('://')) {
    try { host = new URL(host).hostname.toLowerCase(); } catch { return ''; }
  }
  host = host.replace(/^\*\./, '').replace(/^\./, '').replace(/:\d+$/, '').replace(/\.$/, '');
  return host;
}

function hostFromUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.hostname.toLowerCase().replace(/\.$/, '');
  } catch {
    return '';
  }
}

function normalizeAllowlist(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const raw of list) {
    const host = normalizeHost(raw);
    if (host && /^[a-z0-9.-]+$/.test(host) && !out.includes(host)) out.push(host);
    if (out.length >= MAX_ALLOWLIST) break;
  }
  return out;
}

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

// Исключение для сайта действует и на его поддомены.
function isAllowlisted(rawHost, allowlist) {
  if (!Array.isArray(allowlist) || !allowlist.length) return false;
  const host = normalizeHost(rawHost);
  if (!host) return false;
  for (const site of allowlist) {
    const entry = normalizeHost(site);
    if (entry && hostMatches(host, entry)) return true;
  }
  return false;
}

/* ------------------------------------------------------------------ */
/*  Метаданные фильтра и CSS для скрытия баннеров                      */
/* ------------------------------------------------------------------ */

let meta = null;
let cosmeticCss = '';

function getFilterInfo() {
  if (!meta) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(FILTERS_DIR, 'summary.json'), 'utf8'));
      meta = {
        domains: Number(raw.domains) || 0,
        rules: Number(raw.rules) || 0,
        versions: Array.isArray(raw.versions) ? raw.versions.map(String) : [],
        snapshot: String(raw.snapshot || ''),
      };
    } catch {
      meta = { domains: 0, rules: 0, versions: [], snapshot: '' };
    }
  }
  return { ...meta, versions: meta.versions.slice() };
}

function getCosmeticCss() {
  if (cosmeticCss) return cosmeticCss;
  try {
    cosmeticCss = fs.readFileSync(path.join(FILTERS_DIR, 'hide.css'), 'utf8').trim();
  } catch {
    cosmeticCss = '';
  }
  return cosmeticCss;
}

/* ------------------------------------------------------------------ */
/*  Сетевое ядро: правила urlFilter → регулярные выражения + индекс    */
/* ------------------------------------------------------------------ */

const TYPE_BITS = {
  main_frame: 1 << 0, sub_frame: 1 << 1, stylesheet: 1 << 2, script: 1 << 3,
  image: 1 << 4, font: 1 << 5, object: 1 << 6, xmlhttprequest: 1 << 7,
  ping: 1 << 8, media: 1 << 9, websocket: 1 << 10, other: 1 << 11,
};

// Типы ресурсов Electron → типы правил (declarativeNetRequest).
const ELECTRON_RESOURCE_TYPES = {
  mainFrame: 'main_frame', subFrame: 'sub_frame', stylesheet: 'stylesheet', script: 'script',
  image: 'image', font: 'font', object: 'object', xhr: 'xmlhttprequest', ping: 'ping',
  cspReport: 'other', media: 'media', webSocket: 'websocket', other: 'other',
};

// Двухчастные публичные суффиксы, чтобы правильно определять «сторонний» домен.
const MULTI_LABEL_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'me.uk', 'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.nz', 'net.nz', 'org.nz', 'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.br', 'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'com.tr', 'com.mx', 'com.ar', 'com.co', 'com.pe',
  'com.ua', 'kiev.ua', 'org.ua', 'net.ua', 'in.ua', 'com.ru', 'net.ru', 'org.ru', 'pp.ru', 'msk.ru', 'spb.ru',
  'com.kz', 'org.kz', 'com.by', 'co.by', 'co.kr', 'or.kr', 'co.in', 'net.in', 'org.in', 'co.id', 'co.za', 'co.il',
  'com.sg', 'com.hk', 'com.tw', 'com.pl', 'net.pl', 'org.pl', 'com.es', 'com.vn', 'co.th', 'com.my', 'com.ph',
  'com.pk', 'co.ae', 'com.eg', 'com.sa', 'co.ve', 'com.ua', 'com.ge', 'com.az', 'com.md', 'co.uz',
]);
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

function siteOf(host) {
  if (!host) return '';
  if (host.includes(':') || IPV4_RE.test(host)) return host;
  const labels = host.split('.');
  if (labels.length <= 2) return host;
  const lastTwo = labels.slice(-2).join('.');
  if (MULTI_LABEL_SUFFIXES.has(lastTwo) && labels.length >= 3) return labels.slice(-3).join('.');
  return lastTwo;
}

function escapeRegexChar(ch) {
  return /[.*+?^${}()|[\]\\]/.test(ch) ? `\\${ch}` : ch;
}

// Синтаксис urlFilter: || (граница домена), | (якорь начала/конца), * (любые символы),
// ^ (разделитель: не буква, не цифра и не _ - . %).
function compileUrlFilter(pattern, caseSensitive) {
  let p = String(pattern || '');
  let prefix = '';
  if (p.startsWith('||')) {
    prefix = '^[a-z][a-z0-9+.\\-]*://(?:[^/?#]*\\.)?';
    p = p.slice(2);
  } else if (p.startsWith('|')) {
    prefix = '^';
    p = p.slice(1);
  }
  let suffix = '';
  if (p.endsWith('|')) {
    suffix = '$';
    p = p.slice(0, -1);
  }
  let body = '';
  for (let i = 0; i < p.length; i += 1) {
    const ch = p[i];
    if (ch === '*') body += '.*';
    else if (ch === '^') body += '(?:[^a-zA-Z0-9_\\-.%]|$)';
    else body += escapeRegexChar(ch);
  }
  try {
    return new RegExp(prefix + body + suffix, caseSensitive ? '' : 'i');
  } catch {
    return null;
  }
}

// Самый длинный литеральный кусок шаблона — по нему правило попадает в индекс.
function longestLiteral(pattern) {
  let p = String(pattern || '');
  if (p.startsWith('||')) p = p.slice(2);
  else if (p.startsWith('|')) p = p.slice(1);
  if (p.endsWith('|')) p = p.slice(0, -1);
  let best = '';
  let start = 0;
  for (let i = 0; i <= p.length; i += 1) {
    const ch = i < p.length ? p[i] : '*';
    if (ch === '*' || ch === '^') {
      if (i - start > best.length) best = p.slice(start, i);
      start = i + 1;
    }
  }
  return best;
}

let engine = null;

function loadEngine() {
  if (engine) return engine;
  const gz = fs.readFileSync(path.join(FILTERS_DIR, 'rules.gz'));
  const list = JSON.parse(zlib.gunzipSync(gz).toString('utf8'));
  const hostSet = new Set();
  const rules = [];
  const fragments = [];
  for (const item of list) {
    const cond = item && item.condition;
    if (!cond) continue;
    // Доменные правила (requestDomains) проверяются по Set, а не регулярками.
    if (Array.isArray(cond.requestDomains) && !cond.urlFilter) {
      for (const d of cond.requestDomains) hostSet.add(String(d).toLowerCase());
      continue;
    }
    if (!cond.urlFilter) continue;
    const re = compileUrlFilter(cond.urlFilter, !!cond.isUrlFilterCaseSensitive);
    if (!re) continue;
    let includeMask = 0;
    let excludeMask = 0;
    if (Array.isArray(cond.resourceTypes) && cond.resourceTypes.length) {
      for (const t of cond.resourceTypes) includeMask |= TYPE_BITS[t] || 0;
    }
    if (Array.isArray(cond.excludedResourceTypes)) {
      for (const t of cond.excludedResourceTypes) excludeMask |= TYPE_BITS[t] || 0;
    }
    const domainType = cond.domainType === 'thirdParty' ? 2 : cond.domainType === 'firstParty' ? 1 : 0;
    const initiatorDomains = Array.isArray(cond.initiatorDomains) && cond.initiatorDomains.length
      ? cond.initiatorDomains.map((d) => String(d).toLowerCase())
      : null;
    const excludedInitiatorDomains = Array.isArray(cond.excludedInitiatorDomains) && cond.excludedInitiatorDomains.length
      ? cond.excludedInitiatorDomains.map((d) => String(d).toLowerCase())
      : null;
    rules.push({
      re,
      allow: !!(item.action && item.action.type === 'allow'),
      includeMask,
      excludeMask,
      domainType,
      initiatorDomains,
      excludedInitiatorDomains,
      needsInitiator: domainType !== 0 || !!initiatorDomains || !!excludedInitiatorDomains,
    });
    fragments.push(longestLiteral(cond.urlFilter).toLowerCase());
  }

  // Индекс по 4-символьным фрагментам: у каждого правила запоминаем самый редкий
  // 4-грамм его литерала. Для URL достаточно перебрать его 4-граммы и взять кандидатов.
  const gramFreq = new Map();
  for (const lit of fragments) {
    if (lit.length < 4) continue;
    for (let i = 0; i + 4 <= lit.length; i += 1) {
      const g = lit.slice(i, i + 4);
      gramFreq.set(g, (gramFreq.get(g) || 0) + 1);
    }
  }
  const buckets = new Map();
  const shortRules = [];
  for (let i = 0; i < rules.length; i += 1) {
    const lit = fragments[i];
    if (lit.length < 4) { shortRules.push(i); continue; }
    let bestGram = '';
    let bestFreq = Infinity;
    for (let j = 0; j + 4 <= lit.length; j += 1) {
      const g = lit.slice(j, j + 4);
      const f = gramFreq.get(g) || 0;
      if (f < bestFreq) {
        bestFreq = f;
        bestGram = g;
        if (f === 1) break;
      }
    }
    let bucket = buckets.get(bestGram);
    if (!bucket) { bucket = []; buckets.set(bestGram, bucket); }
    bucket.push(i);
  }

  engine = {
    hostSet, rules, buckets, shortRules,
    seen: new Int32Array(rules.length),
    stamp: 0,
  };
  return engine;
}

function hostInSet(set, host) {
  if (set.has(host)) return true;
  let dot = host.indexOf('.');
  while (dot >= 0) {
    if (set.has(host.slice(dot + 1))) return true;
    dot = host.indexOf('.', dot + 1);
  }
  return false;
}

function domainListMatches(list, host) {
  for (let i = 0; i < list.length; i += 1) {
    if (hostMatches(host, list[i])) return true;
  }
  return false;
}

function ruleMatches(rule, url, type, host, initiatorHost, thirdParty) {
  if (rule.includeMask && !(rule.includeMask & type)) return false;
  if (rule.excludeMask & type) return false;
  if (rule.domainType === 1 && thirdParty) return false;
  if (rule.domainType === 2 && !thirdParty) return false;
  if (rule.initiatorDomains && (!initiatorHost || !domainListMatches(rule.initiatorDomains, initiatorHost))) return false;
  if (rule.excludedInitiatorDomains && initiatorHost && domainListMatches(rule.excludedInitiatorDomains, initiatorHost)) return false;
  return rule.re.test(url);
}

/* Возвращает true, если запрос нужно заблокировать.
   options.resourceType — details.resourceType из webRequest (script, image, xhr, …);
   options.initiatorHost — хост страницы, с которой ушёл запрос (для правил 1p/3p и domain=). */
function shouldBlock(rawUrl, allowlist, options) {
  let url;
  try { url = new URL(String(rawUrl || '')); } catch { return false; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  if (isAllowlisted(host, allowlist)) return false;

  const opts = options && typeof options === 'object' ? options : {};
  const typeName = ELECTRON_RESOURCE_TYPES[opts.resourceType]
    || (TYPE_BITS[opts.resourceType] ? opts.resourceType : 'other');
  // Сами страницы не блокируем: адрес всегда открывается, даже если ведёт на рекламный домен.
  if (typeName === 'main_frame') return false;
  const type = TYPE_BITS[typeName] || TYPE_BITS.other;

  const eng = loadEngine();
  let blocked = hostInSet(eng.hostSet, host)
    || hostInSet(LOCAL_BLOCKED_HOSTS, host)
    || pathHasBlockedSegment(url.pathname);

  let initiatorComputed = false;
  let initiatorHost = '';
  let thirdParty = false;
  const ensureInitiator = () => {
    if (initiatorComputed) return;
    initiatorComputed = true;
    initiatorHost = normalizeHost(opts.initiatorHost);
    thirdParty = !!(initiatorHost && siteOf(initiatorHost) !== siteOf(host));
  };

  eng.stamp = (eng.stamp + 1) | 0;
  if (eng.stamp <= 0) { eng.seen.fill(0); eng.stamp = 1; }
  const { stamp, seen, rules } = eng;

  // 2 — сработало разрешающее правило @@ (оно старше блокирующего), 1 — блокирующее, 0 — мимо.
  const checkRule = (idx) => {
    if (seen[idx] === stamp) return 0;
    seen[idx] = stamp;
    const rule = rules[idx];
    if (rule.needsInitiator) ensureInitiator();
    if (!ruleMatches(rule, rawUrl, type, host, initiatorHost, thirdParty)) return 0;
    return rule.allow ? 2 : 1;
  };

  for (let i = 0; i < eng.shortRules.length; i += 1) {
    const res = checkRule(eng.shortRules[i]);
    if (res === 2) return false;
    if (res === 1) blocked = true;
  }
  const rawLower = String(rawUrl).toLowerCase();
  const total = rawLower.length;
  for (let i = 0; i + 4 <= total; i += 1) {
    const bucket = eng.buckets.get(rawLower.slice(i, i + 4));
    if (!bucket) continue;
    for (let j = 0; j < bucket.length; j += 1) {
      const res = checkRule(bucket[j]);
      if (res === 2) return false;
      if (res === 1) blocked = true;
    }
  }
  return blocked;
}

module.exports = {
  normalizeAllowlist,
  isAllowlisted,
  hostFromUrl,
  getFilterInfo,
  getCosmeticCss,
  shouldBlock,
  // для отладки и модульных проверок
  longestLiteral,
  compileUrlFilter,
  siteOf,
};
