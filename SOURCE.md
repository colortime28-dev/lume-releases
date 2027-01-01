# Lume — исходники

Исходный код **Lume 1.8.7** — лёгкого браузера для Windows на Electron 45 / Chromium 156.

Версия восстановлена из установленной сборки (`app.asar`) и доработана:

- **VPN-клиент «Студия → Своё → VPN»** — только для окон Lume, без прав администратора:
  - движки **sing-box** (VLESS TCP/WS/gRPC/HTTP/HTTPUpgrade, VMess, Trojan, Shadowsocks, Hysteria2) и **Xray-core** (транспорт XHTTP);
  - импорт по одной ссылке (`vless://`, `vmess://`, `trojan://`, `ss://`, `hy2://`, `hysteria2://`) и по подписке;
  - подписки можно обновлять повторным добавлением URL и удалять целиком вместе с серверами;
  - кнопка-индикатор VPN на панели инструментов; VPN приоритетнее ByeDPI/Tor.
- **Снимки сессий** — сохранение и восстановление наборов вкладок.
- **Оформление** — обновлённые палитры, фон, стекло и глубина; исправлена анимация рамки адресной строки.
- **Студия** — короткие однострочные подсказки у всех настроек.

## Структура

| Путь | Назначение |
| --- | --- |
| `app/` | исходники приложения (упаковываются в `app.asar`): `src/main/` — главный процесс, `src/renderer/` — интерфейс, `src/extensions/` — встроенные дополнения, `src/assets/` — иконки |
| `app/src/main/vpn.js` | парсеры ссылок и подписок, сборка конфигов sing-box и Xray-core, менеджер VPN |
| `vendor/vpn/` | движки `sing-box.exe` (v1.14.13) и `xray.exe` (v26.12.31) с файлами лицензий; сами `.exe` в репозитории не хранятся — их скачивает `fetch-vpn-engines.ps1` |
| `fetch-vpn-engines.ps1` | загрузка движков `sing-box` и `Xray-core` из официальных релизов в `vendor/vpn/` |
| `pack-asar.js` | сборка `app.asar` из `app/` (Node.js, без зависимостей) |
| `verify-asar.js` | проверка целостности собранного `app.asar` |
| `extract-asar.ps1` | распаковка `app.asar` (PowerShell) |
| `update-config.json` | канал обновлений Lume: `feedUrl` и публичный ключ Ed25519 (`publicKey`) |
| `make-feed.js` | сборка и подпись `update-feed.json` для релиза (ключ — `update-keys\lume-update-private.pem`, в репозиторий не входит) |
| `update-keygen.js` | генерация новой пары ключей Ed25519 и запись `publicKey` в `update-config.json` |
| `publish-github.js` | публикация исходников в GitHub через API (токен берётся из переменной окружения) |

## Сборка

Нужен Node.js 18+ (без npm-зависимостей) и PowerShell (встроен в Windows):

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File fetch-vpn-engines.ps1   # скачает движки VPN в vendor\vpn
node pack-asar.js app app.asar
node verify-asar.js app.asar
```

Установка собранной версии:

1. Закрыть Lume и скопировать `app.asar` в `%LOCALAPPDATA%\Programs\Lume\resources\app.asar`.
2. Скопировать `vendor\vpn\sing-box.exe` и `vendor\vpn\xray.exe` в `%LOCALAPPDATA%\Programs\Lume\resources\vpn\`.
3. Запустить `%LOCALAPPDATA%\Programs\Lume\Lume.exe`.

Готовый установщик и обновления лежат в [релизах](https://github.com/colortime28-dev/lume-releases/releases).

## Обновления «по воздуху»

1. Собрать установщик `Lume-Setup-<версия>.exe` (версия в `app/package.json` должна быть больше предыдущей).
2. Сделать `update-feed.json`:
   ```powershell
   node make-feed.js --installer release\Lume-Setup-1.8.7.exe --version 1.8.7 --url https://github.com/colortime28-dev/lume-releases/releases/download/v1.8.7/Lume-Setup-1.8.7.exe --notes-file notes.txt
   ```
3. Создать релиз `v<версия>` в GitHub и приложить к нему установщик и `update-feed.json`. Lume сам проверяет `releases/latest/download/update-feed.json`, SHA-256 и подпись Ed25519.

Закрытый ключ подписи (`update-keys\lume-update-private.pem`) — секрет: хранить отдельно от репозитория и иметь резервную копию. При его потере старые установки перестанут принимать новые фиды — понадобится новая пара ключей и ручная установка перехода.

## Публикация на GitHub

```powershell
$env:GITHUB_TOKEN = 'github_pat_...'
node publish-github.js --repo colortime28-dev/lume-releases
```

Скрипт загружает `app/`, лицензии движков из `vendor/vpn/`, скрипты сборки и этот файл одним коммитом в ветку `main`, не затрагивая существующие файлы (в том числе корневой `README.md`). Движки `.exe` не загружаются — их скачивает `fetch-vpn-engines.ps1`. Неизменённые файлы (по git-хешу) пропускаются, токен нигде не сохраняется.

## Лицензии

- Код Lume — MIT (`app/LICENSE`).
- `sing-box` — лицензия в `vendor/vpn/LICENSE`.
- `Xray-core` — MPL-2.0 (`vendor/vpn/LICENSE.xray`).
- Третьи стороны (шрифты Manrope и Unbounded, EasyList, RU AdList и др.) — `app/THIRD_PARTY_NOTICES.md`.
