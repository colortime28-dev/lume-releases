# Сторонние компоненты Lume

## Шрифты

В интерфейсе Lume используются шрифты, распространяемые по лицензии
**SIL Open Font License, Version 1.1**. Полные тексты лицензий лежат в папке
`licenses/`.

| Шрифт | Авторы | Лицензия | Файлы |
| --- | --- | --- | --- |
| **Manrope** | The Manrope Project Authors (https://github.com/googlefonts/manrope) | SIL OFL 1.1 | `src/renderer/assets/fonts/manrope-*.woff2`, `src/extensions/lume-radio/fonts/manrope-*.woff2`, `licenses/Manrope-OFL.txt` |
| **Unbounded** | The Unbounded Project Authors (https://github.com/googlefonts/unbounded) | SIL OFL 1.1 | `src/renderer/assets/fonts/unbounded-*.woff2`, `licenses/Unbounded-OFL.txt` |

Шрифты распространяются «как есть», без гарантий; исходные тексты лицензий
прилагаются без изменений.

## Lume Радио и Radio Browser

Встроенное дополнение **Lume Радио** (`src/extensions/lume-radio/`) использует
открытый каталог интернет-станций [Radio Browser](https://www.radio-browser.info/)
(публичные API-зеркала `*.api.radio-browser.info`): по запросу пользователя
загружаются только названия, жанры, страны, кодеки, битрейты и адреса потоков
станций. Подборка из 14 станций в `radio.js` — статический список публичных
потоков; все названия, товарные знаки и аудиопотоки принадлежат их владельцам.
Lume не записывает, не скачивает и не распространяет музыку, не обходит
подписки и рекламу сервисов. Шрифт Manrope встроенной страницы плеера
распространяется по SIL OFL 1.1 (см. раздел «Шрифты» и
`licenses/Manrope-OFL.txt`).

## Фильтры блокировки рекламы

Встроенный блокировщик Lume использует снимок списков **EasyList** (авторы EasyList,
лицензия [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/), выбранная из
[условий EasyList](https://easylist.to/pages/licence.html)) и **RU AdList** (Lain_13, dimisa,
Akuma, denis-ovs, Radik245 и другие авторы, лицензия
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)) от 17 декабря 2026 года.

- исходные списки: `filters-src/easylist.txt`, `filters-src/ruadlist.txt` (без изменений);
- скомпилированное подмножество сетевых правил: `src/main/filters/rules.gz`
  (50 300 доменов, 18 211 правил, распространяется по CC BY-SA 3.0), сборщик —
  `filters-src/build.cjs` (основан на `filters/build.cjs` из
  [Klever](https://github.com/dlsi13/klever-browser));
- CSS-селекторы для скрытия рекламных блоков: `src/main/filters/hide.css` (из набора Klever).

Подробности и версии списков — в `src/main/filters/NOTICE.md`.

## Локальный обход блокировок для Lume (ByeDPI)

В состав готовой сборки Lume (`resources/byedpi`, исходно `vendor/byedpi`)
входит локальный SOCKS5-прокси с DPI-обходом:

- **ByeDPI** (`ciadpi.exe` версии 0.17.3, https://github.com/hufrea/byedpi) —
  лицензия [MIT](https://opensource.org/licenses/MIT), Copyright (c) 2024 hufrea.
  Текст лицензии лежит в `vendor/byedpi/LICENSE.txt` и копируется в
  `resources/byedpi/LICENSE.txt`. Бинарник используется без изменений; он
  запускается только по явному включению пользователя, слушает только
  `127.0.0.1` и завершается при выключении или закрытии Lume.

## Tor с мостами Snowflake (только для сессий Lume)

В состав готовой сборки Lume (`resources/tor`, исходно `vendor/tor`) входит
локальный SOCKS5-прокси Tor с встроенными мостами Snowflake:

- **Tor** (`tor.exe` версии 0.4.9.17, The Tor Project, Inc.,
  https://www.torproject.org/) — лицензия [3-clause BSD](https://opensource.org/licenses/BSD-3-Clause).
  Текст лицензии и лицензий компонентов лежит в `vendor/tor/docs/tor.txt`
  (а также `openssl.txt`, `libevent.txt`, `zlib.txt`) и копируется в
  `resources/tor/docs/`. Бинарник используется без изменений; он запускается
  только по явному включению пользователя, слушает SOCKS5 только на
  `127.0.0.1`, хранит данные только в `%APPDATA%\Lume\tor` и завершается при
  выключении или закрытии Lume.
- **lyrebird** (pluggable transport Snowflake, The Tor Project, Inc.) —
  `vendor/tor/pluggable_transports/lyrebird.exe`; тексты лицензий
  (в том числе Go, edwards25519 и других компонентов) лежат в
  `vendor/tor/docs/lyrebird.txt` и копируются в `resources/tor/docs/`.
  Мосты Snowflake — два встроенных моста из `pt_config.json` Tor Browser
  16.0.3 (без изменений).
- Бинарники взяты из состава официального Tor Expert Bundle 16.0.3
  (Tor 0.4.9.17); Lume распространяет их «как есть», без изменений.

## Electron и Chromium

Lume построен на [Electron](https://www.electronjs.org/) (лицензия MIT) и
Chromium (BSD-подобные лицензии и другие открытые лицензии). Соответствующие
файлы `LICENSE` и `LICENSES.chromium.html` находятся в папке готового билда
`dist/Lume-win32-x64/`.

## Инструменты разработки

Пакеты `@electron/packager`, `electron`, `playwright-core` используются только
во время разработки, тестирования и сборки и не распространяются как часть
приложения Lume (кроме среды выполнения Electron в готовом билде).