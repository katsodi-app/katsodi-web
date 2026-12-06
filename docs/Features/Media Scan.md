---
title: "Поиск плеера и разбор потока"
type: feature
status: implemented-unit-verified
created: 2026-12-04
updated: 2026-12-05
tags: [katsodi/feature, katsodi/player]
---
# Поиск плеера и разбор потока

> Русский · [[docs/en/Features/Media Scan|English]]

## Зачем нужна
Универсальный ответ на вопрос «есть ли за этой ссылкой видео- или аудиоплеер и что это» для любого публичного сайта без проверенного адаптера и для прямых ссылок на потоки HLS/DASH. На нём работают превью «добавить в комнату» ([[docs/Features/Media Link Check]]) и поиск плеера в плеере комнаты на сайте ([[docs/Features/Generic Player Discovery]]). Он только описывает: ничего не извлекает, не снимает защиту и не перевыкладывает.

## Пользователи и роли
Активные участники открытой комнаты — через превью (серверное действие сайта, `POST /api/native/v1/rooms/<id>/resolve` для приложений). Плеер комнаты на сайте использует тот же сканер, когда играет непроверенная ссылка. Роли, RLS и миграции не менялись.

## Пользовательские сценарии
- Страница со своим плеером (hls.js, Video.js, Able Player …) → «Страница <сайт> со своим плеером», на сайте и в обоих приложениях, у каждого своё, и что найдено: библиотеки, элементы видео/аудио, форматы, субтитры, реклама.
- Страница со встроенным плеером провайдера (Brightcove, Wistia, JW Player, Mux, Cloudflare Stream, PeerTube, TED, Wikimedia Commons …) → «Плеер найден на странице: <хост>», собственный iframe провайдера.
- Прямая ссылка `.m3u8`/`.mpd` → «Поток»: HLS/DASH, по запросу / прямой эфир / эфир с перемоткой, длительность, число качеств, максимальное разрешение, субтитры, звуковые дорожки, HDR, рекламные метки и защита. Открытый поток HLS можно добавить: он играет на сайте и в приложениях для компьютера и Android на общем таймлайне (в эфире — только запуск и пауза). DASH распознаётся, но не воспроизводится. AES-128/SAMPLE-AES и DRM — «защищённый поток».
- Защита от ботов, отказ (401/403/429), запрет встраивания, страница без плеера в HTML, отсутствующий поток (404) → так и говорится; в очередь ничего не предлагается.

## Правила поведения
| Что найдено | Статус | Сайт | Приложения | Очередь |
|---|---|---|---|---|
| Плеер провайдера, объявленный страницей (oEmbed, JSON-LD, `og:video`, `twitter:player`, data-атрибуты, iframe), и его страница разрешает встраивание | `ready` + `discoveredPlayer` | этот iframe, у каждого своё | тот же iframe в странице плеера (sandbox), у каждого своё | да |
| Свой `<video>`/`<audio>` или библиотека плеера на странице, разрешающей встраивание | `ready` + `originalPage` | страница сайта, у каждого своё | та же страница (sandbox), у каждого своё | да |
| Открытая ссылка HLS | `stream` (+ `livePauseOnly` в эфире) | страница потока Katsodi (hls.js), общий таймлайн | `<video>` страницы плеера, общий таймлайн | да |
| Открытая ссылка DASH | `unsupported` + `streamNoPlayer` | — | — | нет |
| Зашифрованный / DRM-поток | `protected` + `encrypted` / `drm` | — | — | нет |
| Защита от ботов / отказ / запрет встраивания | `blocked` + `botProtection` / `accessDenied` / `embedBlocked` | — | — | нет |
| В HTML нет плеера | `unsupported` + `noPlayerFound` | — | — | нет |
| Недоступно / тайм-аут / не HTML | `unavailable` | — | — | нет |

Найденный плеер никогда не называется «официальным» и не обещает общий таймлайн: Katsodi не управляет плеером чужой страницы. Синхронно играет только поток, на который ссылается сама комната и который сервер прочитал как открытый.

## Интерфейс и состояния
Строки RU/EN `mediaStatusStream`, `mediaStatusProtected`, `mediaStatusDiscovered`, `mediaStatusSourcePage`, `mediaLimit{Stream,Encrypted,Drm,Bot,Denied,Frame,Original,Discovered,NoPlayer}` и `mediaScan*` в `src/lib/i18n.ts` (разделы `network` и `native`). Под метками клиентов превью показывает строку «На странице» / «Поток» с короткими фактами; приложение для компьютера (`RoomScreen.qml`) и Android (`LinkCheckCard`) показывают те же факты.

## Техническая реализация
- `src/lib/stream-manifest.ts` — чистые анализаторы HLS/DASH: master/media-плейлисты, качества, кодеки, `RESOLUTION`/`height`, `ENDLIST`/`PLAYLIST-TYPE`/`type="dynamic"`, методы `EXT-X-KEY`/`EXT-X-SESSION-KEY` и `KEYFORMAT`, идентификаторы систем `ContentProtection` (Widevine, PlayReady, FairPlay, ClearKey), byte-range, разрывы, метки SCTE-35/CUE, периоды, длительность.
- `src/lib/server/page-player-inventory.ts` — отпечатки примерно 30 видео- и аудиоплееров (hls.js, dash.js, Shaka, Video.js, Plyr, JW Player, Bitmovin, Brightcove, Able Player, MediaElement, Flowplayer, Clappr, Playerjs, THEOplayer, Kaltura, Wistia, Vidstack, Mux, Media Chrome, Cloudflare Stream, Fluid, Radiant, Akamai AMP, PeerTube, Howler, wavesurfer, jPlayer, APlayer, SoundManager 2, Amplitude, Podlove) по адресам скриптов и стилей, встроенному коду, классам, собственным элементам и атрибутам; форматы — из `<source>`, типов, метаданных и встроенных настроек; рамки рекламы, капчи, согласий и трекеров исключены. Официальные embed строятся только из документированных атрибутов: Brightcove `data-account/data-player/data-embed/data-video-id`, Wistia `wistia_async_<id>`, облачный скрипт JW Player, `<mux-player playback-id>` (без подписи), `<stream src>`, `<lite-youtube>`, `<lite-vimeo>`.
- `src/lib/server/page-player-parser.ts` — добавляет к прежним сигналам инвентарь, JSON-LD AudioObject, `<audio>` и переадресации `<meta http-equiv="refresh">`.
- `src/lib/server/media-scan.ts` — `scanSource(url)`: для ссылки на манифест читается манифест и для master HLS — только плейлист первого качества (два запроса); ссылка без расширения, на которую сервер отвечает типом HLS/DASH, читается как поток; любая другая страница проходит `genericPlayer` с отчётом. Кэш 5 мин (найдено) / 30 с, не более четырёх проверок одновременно. `resolvePlayer` использует его для непроверенных сайтов.
- `src/lib/server/media-resolve.ts` — превращает отчёт в общий ответ (`fromScan`); не более 30 проверок на комнату в минуту, дальше превью отвечает без проверки.
- Воспроизведение на сайте (2026-12-05, hls.js 1.7.4, Apache-2.0, сборка light — без субтитров, альтернативного звука и EME/DRM): страница потока `/embed/stream` (`src/lib/server/stream-player-page.ts`, маршруты `src/app/embed/stream`; hls.js отдаётся с этого же источника с баннером лицензии). Комната встраивает её с `sandbox="allow-scripts"` без `allow-same-origin` — у страницы непрозрачный источник: ни cookies, ни хранилища, ни DOM Katsodi; управление — postMessage, принимаются только команды родителя. Своя политика в `next.config.ts` (последний блок заменяет общий): `script-src 'self'`, `connect-src https:`, `media-src blob: https:`, `frame-ancestors 'self'`, `Referrer-Policy: no-referrer`; общий `connect-src` сайта не расширен, в `frame-src` сайта добавлен только `'self'`. Страница грузит только https-ссылку `.m3u8` без учётных данных, запросы без cookies, а на первом запросе ключа (AES-128/SAMPLE-AES) останавливается с ошибкой «protected». Сервер выдаёт сайту поток как `PlayerResolution` вида `stream` (`scanManifest`) только для открытого HLS; `syncSource` теперь знает `stream`, поэтому общий таймлайн (`updatePlayback`, снимок комнаты) работает и для приложений. Адаптер `stream` в `src/lib/player-adapters.ts`, `SyncedPlayer` и `StreamPlayer` (без таймлайна).
- Воспроизведение в приложениях (2026-12-05): `GET /api/native/v1/rooms/<id>/player` возвращает также `stream` — `playableStream()` даёт `{src, format: "hls", live}` только для собственной ссылки комнаты, манифест которой (и первое качество) сервер прочитал без шифрования и DRM; со страниц ничего не берётся. Страница плеера (`src/lib/server/native-player-page.ts`) получила два вида: `page` (найденный плеер в iframe с sandbox `allow-scripts allow-same-origin allow-presentation allow-popups`, без навигации верхнего окна; play/pause/seek ничего не делают) и `stream` (`<video>` с родным HLS движка — WebView2/Edge на компьютере, Chromium WebView на Android; новых зависимостей нет). Её CSP — `frame-src https:` и `media-src https:`: на странице нет данных Katsodi. Приложение для компьютера (`syncSource` → `stream`, `RoomController::allowedEmbed`/`allowedStream`, список видов в помощнике) и Android (`Text.syncSource`, `Embeds.found`/`stream`/`plan`, `PlayerHost.KINDS`) принимают только https, без учётных данных в адресе и только то, что сервер отметил как найденное.
- `public-player-request.ts` — режим `manifest` (512 КиБ, типы манифестов), `PublicPageError.detail` (`challenge` по `cf-mitigated`, `notFound`, `type`) и честный `User-Agent: Katsodi-LinkCheck (https://katsodi.watch)`.

## Данные и доступы
Новых таблиц нет. Запустить проверку может только активный участник открытой комнаты; ссылка передаётся в теле запроса. Ответ — только факты: ни один адрес потока, качества, ключа или файла не покидает сервер (в `MediaScan` нет URL; это проверяется тестами).

## Безопасность и приватность
Тот же транспорт, что у поиска плеера: https, только публичные адреса, закреплённый DNS, без cookies/учётных данных/Referer, ограничения размера и времени, не более шести документов. Скрипты не выполняются, серверного браузера нет. Защита от ботов, вход, платный доступ, регионы, реклама и запреты встраивания сообщаются и соблюдаются, но не обходятся; режимы скрытности и решения проверок Scrapling не используются. Ключи, лицензии и сегменты никогда не запрашиваются; проверка поддержки DRM браузером не считается доказательством. Плееры страниц остаются на своём домене со своим интерфейсом и рекламой.

## Критерии приёмки
`tests/unit/media-scan.test.ts` (разбор HLS/DASH, шифрование и DRM, инвентарь страницы, официальные embed из атрибутов, рамки рекламы, meta refresh, чтение манифеста не более чем двумя запросами, распознавание по типу ответа, отказы challenge/notFound/frame, кэш, опасные ссылки), `tests/unit/media-support.test.ts` (статусы, распознавание потоков, отсутствие URL в отчёте), `linkCheckReadsTheSharedRegistry` в приложении для компьютера, `LinkCheckTest` на Android, e2e «members queue links» (факты защищённого потока, «Добавить» неактивно). Живой прогон 2026-12-04 по 36 ссылкам: [[docs/Verification]].

## Ограничения и следующие шаги
Только HTML: плееры, которые появляются лишь после скриптов, клика или входа, не видны (MDN, имя встроенного плеера plyr.io). DASH не играет нигде (dash.js/ExoPlayer — новая зависимость, требующая согласования). Поток, сегменты которого CDN отдаёт не всем (проверяет Referer, а на сайте — не разрешает CORS для запросов hls.js), завершится ошибкой: в приложениях «provider», на сайте «Поток не воспроизводится». Сайты, которые отказывают неизвестным клиентам или недоступны (archive.org не ответил за отведённое время), получают «недоступно». Найденные плееры — у каждого своё, на всех клиентах.

## Связанные заметки
- [[docs/Home]]
- [[docs/Features/Media Link Check]]
- [[docs/Features/Generic Player Discovery]]
- [[docs/Features/Room Queue]]
- [[docs/Features/Content Providers]]
