# Данные фильтрации Lume

Снимок списков от 17 декабря 2026 года (исходные `easylist.txt` и `ruadlist.txt` лежат в этой
папке без изменений; результат сборки — `src/main/filters/rules.gz`, `summary.json`, `hide.css`).

- [EasyList](https://easylist.to/easylist/easylist.txt), авторы EasyList, версия `202612170348`,
  [условия](https://easylist.to/pages/licence.html), выбрана лицензия
  [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- [RU AdList](https://easylist-downloads.adblockplus.org/ruadlist.txt), Lain_13, dimisa, Akuma,
  denis-ovs, Radik245 и остальные авторы, версия `202612170342`,
  [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Подробные авторские сведения
  сохранены в заголовках исходных списков.
- `hide.css` — небольшой локальный список CSS-селекторов для скрытия рекламных блоков
  (взят из набора Klever без изменений; сторонние скрипты и наблюдатели не используются).

Скомпилированный набор сетевых правил `rules.gz` (50 300 доменов и 18 211 правил) — это
адаптированное подмножество исходных списков, он распространяется по
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Сборщик `build.cjs` основан на
`filters/build.cjs` из [Klever](https://github.com/dlsi13/klever-browser): отбирает только
совместимые сетевые правила (домены, `urlFilter`, типы ресурсов, `1p/3p`, `domain=`, исключения
`@@`), объединяет полные домены в группы `requestDomains` и добавляет несколько локальных
правил для рекламных путей. Тексты правил и скрипты из исходных списков не исполняются.

Lume дополнительно проверяет собственный небольшой список популярных трекеров и рекламных
сегментов пути (Hotjar, Sentry, Bugsnag, Яндекс.Метрика, Google Analytics 4 `gtag` и др.) —
он находится в `src/main/adblock.js`.
