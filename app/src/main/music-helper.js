/* Lume · встроенный помощник Яндекс Музыки (не дополнение).
   Блокирует рекламные сети в главном процессе (webRequest.onBeforeRequest) для
   включённого помощника; скрипты для страниц (патч API, пропуск аудиорекламы,
   скрытие промо-блоков) живут в webview-preload.js и работают только пока
   помощник включён в настройках. Правила взяты из прежнего расширения
   Yandex Plus Unlocker (rules/ads.json): 10 рекламных хостов и /get-ads у
   avatars.mds.yandex.net. */
'use strict';

// Типы ресурсов Electron webRequest, которые были в rules/ads.json у каждого правила.
const AD_TYPES = ['script', 'xmlhttprequest', 'image', 'media', 'sub_frame', 'other'];

const MUSIC_AD_RULES = [
  { host: 'ads.adfox.ru', types: AD_TYPES },
  { host: 'an.yandex.ru', types: AD_TYPES },
  { host: 'awaps.yandex.net', types: AD_TYPES },
  { host: 'ad.mail.ru', types: AD_TYPES },
  { host: 'yabs.yandex.ru', types: AD_TYPES },
  { host: 'avatars.mds.yandex.net', pathPrefix: '/get-ads', types: AD_TYPES },
  { host: 'adriver.ru', types: AD_TYPES },
  { host: 'ssp.rambler.ru', types: AD_TYPES },
  { host: 'ads.system', types: AD_TYPES },
  { host: 'googleads.g.doubleclick.net', types: AD_TYPES },
];

// Типы ресурсов Electron webRequest → имена типов declarativeNetRequest.
const RESOURCE_TYPE_MAP = {
  script: 'script',
  xhr: 'xmlhttprequest',
  image: 'image',
  media: 'media',
  subFrame: 'sub_frame',
  other: 'other',
  object: 'object',
  stylesheet: 'stylesheet',
  font: 'font',
  ping: 'ping',
};

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

// Возвращает true, если запрос относится к рекламной сети Яндекс Музыки.
// Главный фрейм не блокируем: прямой переход по ссылке — выбор пользователя.
function isMusicAdRequest(rawUrl, resourceType) {
  let url;
  try { url = new URL(String(rawUrl || '')); } catch { return false; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  const path = url.pathname.toLowerCase();
  const type = RESOURCE_TYPE_MAP[resourceType] || 'other';
  for (const rule of MUSIC_AD_RULES) {
    if (!hostMatches(host, rule.host)) continue;
    if (rule.pathPrefix && !path.startsWith(rule.pathPrefix)) continue;
    if (rule.types.includes(type)) return true;
  }
  return false;
}

module.exports = {
  MUSIC_AD_RULES,
  RESOURCE_TYPE_MAP,
  isMusicAdRequest,
};
