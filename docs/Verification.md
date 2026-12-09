# Проверки Katsodi

> Русский · [[docs/en/Verification|English]]

## Реже опрос комнаты (CPU Vercel), 2026-12-09

Область: [[docs/Features/Room Chat]]. Повод — Fluid Active CPU 3 ч 17 мин из 4 ч на Hobby за 30 дней.

- Миграция 3300 проверена в PGlite: пинг занятости больше не шлёт сигнал, вход, уход со страницы, возвращение и смена роли — шлют; без миграции тот же тест падает (пинг сигналил). Тесты сигналов и присутствия: 14/14.
- npm run lint, typecheck, NEXT_DIST_DIR=.next-audit npm run build — успешно; docs:check — успешно.
- npm run unit: 598/599 при параллельной сборке Android; упавший platform.test.ts (свежесть офлайн-страницы, таймаут 5 с) отдельно прошёл 11/11.
- npm run e2e tests/e2e/chat-design.spec.ts (desktop и mobile): 146 прошли, 4 пропущены набором (голос, синхронизация, опрос).
- Android: testDebugUnitTest — BUILD SUCCESSFUL, RoomPollTest 2/2. Windows: native:build и native:test — успешно.
- Не измерено: фактическое снижение CPU на Vercel (видно в Observability через несколько дней после деплоя и применения миграции).

## Общий плеер: без «топтания», пауза, права участника, подсказка о долгой загрузке, 2026-12-09

Область: [[docs/Features/Unified Room]]. Повод — две записи экрана: YouTube и VK Video дёргались вокруг общей шкалы, пауза ведущего не доходила до комнаты, участник без прав мог продолжить просмотр у себя.

- npm run lint (0 ошибок), npm run typecheck, NEXT_DIST_DIR=.next-audit npm run build — успешно; побочные изменения next-env.d.ts/tsconfig.json откатаны.
- npm run docs:check — успешно.
- npm run unit: **594/594**, 92 файла (допуск 3 с / 1 с на паузе, catchUpRate для 1–3 с, fixGap 8→60 с, seekAway).
- npm run e2e tests/e2e/chat-design.spec.ts (desktop и mobile): **146 прошли**, 4 пропущены самим набором. Новые: участник в 2 с от комнаты не перематывается, а свою перемотку возвращает сразу; пауза участника сразу после синхронизации отменяется; пауза ведущего сразу после синхронизации публикуется; зависший плеер через 10 с предлагает «Загрузить заново» (новый фрейм) и поддержку. Фикстура комнаты теперь, как get_room_playback, отдаёт позицию на момент запроса. Тесты синхронизации прогнаны и дважды подряд: 48/48.
- Android: ./gradlew testDebugUnitTest — BUILD SUCCESSFUL, все тесты прошли, TimelineTest **17/17**.
- Windows: npm run native:build, npm run native:test — сборка успешна, core прошёл. Отдельных C++-тестов на новые правила PlayerController нет; поведение повторяет проверенные Android и сайт.
- Не проверено: живые YouTube и VK Video на двух реальных устройствах.

## Единая комната: синхронизация, громкость, поиск в других местах, телефон, 2026-12-06 (вечер)

Область: [[docs/Features/Unified Room]].

- npm run lint (0 ошибок), npm run typecheck, npm run docs:check, NEXT_DIST_DIR=.next-audit npm run build — успешно; побочные изменения next-env.d.ts/tsconfig.json откатаны.
- npm run unit: **574/574**, 89 файлов (новые проверки playback: допуск 0,75 с, catchUpRate, nextLead, seekJump). При параллельной сборке приложений два файла падали по таймауту, отдельно и в повторном полном прогоне прошли.
- npm run e2e (desktop и mobile): 390 прошли, 42 упали по таймаутам навигации при параллельной сборке установщика, 45 не запускались; `--last-failed` — **87/87**.
- Edge (Playwright): страница плеера приложений на katsodi.watch и новая локальная — YouTube «ready»; локальная играет, rate(1.1) принимается.
- Windows: native:build, tst_core — прошёл; снимки комнаты 1000×680 и 1150×700: вкладки сворачиваются в иконки, сцена не уходит под чат. Установщик Katsodi-Setup-0.1.0.exe из windows-release. Помощник плеера (WebView2) в среде проверки не запускается (ошибка runtime), поэтому сами плееры в приложении здесь не проверены. Окно плеера, который грузится дольше 6 с, теперь показывается (страница согласия или проверка на робота видна и нажимается).
- Android: :app:testDebugUnitTest (новые тесты TimelineSync и ScreenShare) и assembleDebug — успешно. На устройстве частота показа экрана, первое подключение и полный экран не проверялись.
- Не проверялось: синхронизация между настоящими устройствами; VK, Яндекс и поиск в интернете открываются во внешнем браузере, их результаты не проверялись.

## Единая комната (сайт, Windows, Android), 2026-12-06

Область: [[docs/Features/Unified Room]].

- npm run lint, npm run typecheck, npm run docs:check, NEXT_DIST_DIR=.next-audit npm run build — успешно; побочные изменения next-env.d.ts/tsconfig.json откатаны.
- npm run unit: **571/571**, 89 файлов.
- npm run e2e (desktop и mobile): 419 прошли, 10 упали при параллельной сборке установщика; после исправлений (стикеры не обрезаются, заглушка previewMedia в brand-states, роль group у действий сообщения, одна строка у «· Вы», полоса голоса в одну строку, вкладка «Браузер» отдаёт место активному) все 10 прошли повторно, WCAG на телефоне — 3 из 3.
- Windows: native:build и tst_core 35/35; снимки комнаты в режиме захвата (чат с аватарами и цитатами, люди с переключателем ботов, вкладки «Браузер» и «Поиск»). Установщик Katsodi-Setup-0.1.0.exe собран из windows-release.
- Android: :app:testDebugUnitTest — успешно; эмулятор (debug, локальный API): вкладки Плеер, Сервисы, Показ экрана, Общий браузер (объяснение и «Открыть у каждого»), Поиск, очередь, чат с аватарами, кнопка людей и лист с ролями и «Скрыть сообщения ботов». Исправлено по пути: кнопка людей у самого края экрана.
- Не проверялось: ответы с применённой миграцией 20261205003000 (нужно применить в Supabase), частота кадров общего браузера на ненагруженной машине, звонок с настоящими участниками.

## Собственная политика страницы плеера приложений, 2026-12-05

Область: [[docs/Features/Native Desktop Client]], Native Android Client.

- До изменения: на сайте `/api/native/v1/player` отдавалась с CSP сайта (общий блок `next.config.ts` заменял заголовки маршрута); в Microsoft Edge трек Spotify завершался ошибкой «sdk» — скрипт embed-cdn.spotifycdn.com запрещён.
- Общий блок теперь `/:path((?!api/native/v1/player$).*)`. curl на отдельном dev-сервере: `/`, `/home`, `/api/native/v1/rooms`, `/api/native/v1/players`, `/api/native/v1/player/extra` — прежние заголовки сайта; `/api/native/v1/player` (и с параметрами) — свой nonce, `default-src 'none'`, DENY, HSTS, свой Permissions-Policy; `/embed/stream` — своя политика, как прежде. Переадресация `/api/native/v1/player/` → без слеша и раньше шла без этих заголовков.
- Microsoft Edge (движок WebView2), страница с собственной политикой, четыре прогона: YouTube, Vimeo, SoundCloud, трек Spotify, плейлист YouTube, альбом Spotify, найденный плеер (Wikimedia Commons) и поток HLS — все «ready», нарушений CSP нет; трек Spotify теперь играет. Единственное сообщение — предупреждение о `unload` из собственного фрейма SoundCloud. Иногда YouTube или Vimeo не начинали играть за 3 с — это время запуска, не политика.
- Unit: tests/unit/native-player-page.test.ts проверяет заголовки маршрута и что ни одно правило next.config с CSP не совпадает с этим путём (path-to-regexp из Next). Приложения вручную не запускались.

## Потоки HLS на сайте (hls.js), 2026-12-05

Область: [[docs/Features/Media Scan]], [[docs/Features/Media Link Check]].

- Зависимость hls.js 1.7.4 (Apache-2.0) добавлена через pnpm с согласия пользователя; сайт отдаёт её сборку light со своего источника с баннером лицензии.
- npm run lint, npm run typecheck, npm run docs:check, NEXT_DIST_DIR=.next-audit npm run build — успешно (hls.light.min.js и package.json попали в трассировку маршрута); побочные изменения next-env.d.ts/tsconfig.json откатаны.
- npm run unit: **551/551**, 88 файлов (новый tests/unit/stream-player.test.ts: страница без встроенных скриптов, политика и порядок заголовков, баннер лицензии, разбор resolution вида stream, syncSource).
- npm run e2e -- tests/e2e/chat-design.spec.ts -g "members queue links": **2/2**.
- native:export, native:build, native:test — core прошёл; Android :app:testDebugUnitTest — прошёл (первый запуск упал на блокировке файла параллельной сборкой Gradle, повтор успешен).
- Отдельный dev-сервер (порт 3200, .next-audit-stream): заголовки `/`, `/embed/stream`, `/embed/stream/player.js`, `/embed/stream/hls.js` проверены curl — у сайта прежний connect-src, у страницы потока своя политика, SAMEORIGIN и no-referrer.
- Microsoft Edge и Google Chrome (Playwright, страница сайта /cookies, iframe с `sandbox="allow-scripts"`): открытый HLS mux.dev — ready, play, seek на 120 с, pause, 635 с (в Chrome играет сам hls.js); AES-128 (oceans_aes) — «protected» на запросе ключа; http-ссылка — «invalid»; источник кадра `null`, `document.cookie` — SecurityError; ошибок в консоли нет. Снимок: .local/stream-page-chrome.png. Панель браузера приложения сама блокирует iframe (ERR_BLOCKED_BY_CLIENT), поэтому визуальная проверка сделана в Chrome.
- Комната на сайте с настоящими аккаунтами и общий таймлайн между двумя участниками не проверялись; Safari (родной HLS) и Firefox не запускались.

## Найденные плееры и потоки HLS в приложениях, 2026-12-05

Область: [[docs/Features/Media Scan]], [[docs/Features/Media Link Check]], [[docs/Features/Generic Player Discovery]].

- npm run lint, npm run typecheck, npm run docs:check, NEXT_DIST_DIR=.next-audit npm run build — успешно; побочные изменения next-env.d.ts/tsconfig.json откатаны (строки livecheck другой сессии оставлены).
- npm run unit: **546/546**, 87 файлов (playableStream, виды page/stream и CSP страницы плеера, статусы stream/DASH/live).
- npm run e2e -- tests/e2e/chat-design.spec.ts -g "members queue links": **2/2**.
- npm run native:export, native:build, native:test: core прошёл (syncSource → stream, allowedEmbed для найденных плееров и OK.ru, allowedStream, linkCheckFrom для stream). Попутно исправлено регулярное выражение OK.ru (`d{3,20}` → `\d{3,20}`).
- Android :app:testDebugUnitTest: все тесты прошли (Embeds.found/stream/plan, Text.syncSource, LinkCheck; BundledDataTest больше не принимает коды ограничений сервера за ключи строк).
- Настоящая страница плеера с dev-сервера в Microsoft Edge (тот же движок, что WebView2) без пользовательского жеста: `stream` с открытым тестовым HLS mux.dev — ready, play, seek на 60 с, pause, длительность 635 с; `.mpd` — «unsupported»; `page` с embed Wikimedia Commons — iframe с sandbox, ready, без ошибок в консоли.
- Приложения вручную не запускались; Android WebView на устройстве не проверялся.

## Поиск плеера и разбор потока, 2026-12-04

Область: [[docs/Features/Media Scan]], [[docs/Features/Media Link Check]].

- npm run lint, npm run typecheck, NEXT_DIST_DIR=.next-audit npm run build (dev-сервер другой сессии сохранил .next) — успешно; побочные изменения next-env.d.ts/tsconfig.json после сборки откатаны.
- npm run unit: **545/545**, 87 файлов (новый tests/unit/media-scan.test.ts, 21 случай; расширен media-support.test.ts). Во время параллельной сборки приложений два теста platform один раз упали по тайм-ауту и прошли при повторе.
- npm run e2e -- tests/e2e/chat-design.spec.ts -g "members queue links": **2/2** desktop/mobile, включая превью защищённого потока; просмотрен .local/room-queue-scan-desktop.png.
- npm run native:build && npm run native:test: core прошёл (linkCheckReadsTheSharedRegistry с отчётами). Android :app:testDebugUnitTest --tests LinkCheckTest — прошёл. Приложения вручную не запускались.
- npm run docs:check — успешно.
- Живой прогон настоящих resolveMedia/scanSource (без браузера) по 36 публичным ссылкам: страницы с плеерами (hls.js, dash.js, Video.js, Plyr, Able Player, Shaka через meta refresh, плеер Brightcove, Википедия, официальный embed Wikimedia Commons, embed TED и Framatube) → ready; Bitmovin и CodePen → защита от ботов (не обходилась); W3Schools → запрет встраивания; эфир Akamai и Sintel HLS → 403; NASA SVS и archive.org → недоступны; MDN и IANA → плеера нет; Unified, Envivio, эфир Shaka, mux.dev, Apple bipbop, angel-one → потоки с эфир/VOD, качествами и разрешением; bbbAES → SAMPLE-AES, angel-one-widevine → DRM (cenc, widevine); копии на video-dev.github.io → 404; Dolby по http:// → неверная ссылка.

## Локальная проверка микрофона, 2026-11-03

Объём — [[docs/Features/Microphone Check]]. Сервер LiveKit, Supabase и облачные настройки не менялись.

- npm run lint, npm run typecheck и production build — успешно.
- npm run unit -- --maxWorkers=2 — **126/126**, 21 файл. Новые проверки покрывают audio-only constraints, RMS, таймер, поздний stream после отмены, освобождение AudioContext, device loss, ошибки разрешений и unsupported context.
- npm run e2e -- --config .local/voice-production.config.ts tests/e2e/chat-design.spec.ts tests/e2e/brand-states.spec.ts tests/e2e/fandom-connections.spec.ts --workers=1 --output=.local/microphone-e2e — **46/46**, desktop/mobile, 1.5 минуты. Новые сценарии: открытие без capture, уровень синтетического Web Audio сигнала, освобождение tracks до звонка, отмена с запоздалым разрешением, RU/EN ошибок. Настоящий микрофон пользователя не использовался. Auth/RLS рабочего приложения не изменялись; full regression остальных маршрутов не повторялась.
- npm run docs:check — **58 заметок**, wikilinks корректны. Снимок .local/microphone-check-mobile.png просмотрен визуально.

Использовалась отдельная production-сборка на порту 3001; пользовательский dev-сервер не останавливался. Локальная проверка сигнала не доказывает слышимость двух реальных клиентов или доступность SFU. Подключение облачного голоса остаётся в [[docs/Voice Setup]].

## Голосовая гостиная и подготовка LiveKit, 2026-11-03

Объём — [[docs/Features/Voice Chat]], подключение — [[docs/Voice Setup]]. Пользователь подтвердил, что LiveKit пока нет: подготовлен код, миграция и инструкция, без создания облачного проекта, отправки писем, захвата реального микрофона или применения SQL в Supabase.

- npm run lint и npm run typecheck — успешно. Production build — успешно, включая новые room voice и internal worker endpoints.
- npm run unit -- --maxWorkers=2 — **122/122**, 20 файлов. Проверены минутный room-scoped microphone-only JWT, server-derived identity, отсутствие токенов для outsider/kicked/closed/anonymous/unconfigured/stale-worker, Origin и scheduler credential. PGlite проверяет закрытые RLS-таблицы, durable kick/close/email-revocation и heartbeat. Worker mocks проверяют SFU removal, сохранение неуспешных jobs, обработку not_found и health check до readiness.
- npm run docs:check — **57 заметок**, все wikilinks корректны.
- На существующем dev-сервере 127.0.0.1:3000 затронутый набор дал **36/40**: голосовые и brand-state сценарии прошли, четыре перехода/формы фандомов завершились таймаутами. Пользовательский dev-сервер не останавливался; причина его состояния окончательно не установлена.
- На свежей production-сборке 127.0.0.1:3001 тот же набор chat-design/brand-states/fandom-connections прошёл **40/40**, desktop/mobile, 2 минуты. Использовался игнорируемый .local/voice-production.config.ts и собственный временный next start, не пользовательский процесс. Результаты: .local/voice-production-e2e. Полная регрессия всех прочих маршрутов не повторялась.
- После финальных исправлений повторены четыре голосовых сценария на production — **4/4**, 42.9 секунды, .local/voice-verified-controls. Исправлены тестовый селектор при смене языка, доступная подпись выбора устройства и мобильный горизонтальный сдвиг от декоративных орбит: overflow:clip исключает скрытую прокрутку. Проверены системный audioinput, deafen, speaking event, settings, внешний access revocation и teardown; controls остаются внутри карточки.
- Браузерный стенд подменяет SDK, token/access API и remote tracks. Это проверка настоящего UI-кода, а не доказательство реальной слышимости. Рабочие Auth/RLS не ослаблялись. Снимки .local/voice-lounge-desktop.png и .local/voice-lounge-mobile.png просмотрены визуально.

Облако, TURN, реальный звук двух аккаунтов, Cloud token revocation и работа настоящего scheduler требуют приёмки после настройки. SFU-отзыв асинхронный; задержка и сбои описаны в [[docs/Voice Setup]]. Старый dev-сервер после перезапуска необходимо перепроверить; production-проверки не объявляются доказательством устранения его таймаутов. Секреты и исследовательские артефакты не коммитятся; remote/push не выполнялись.

## Общий поиск публичных плееров, 2026-11-03

Объём — [[docs/Features/Generic Player Discovery]]. Добавлен parse5 7.3.0 с обновлением pnpm-lock. Облачные миграции, учётные записи и RLS не менялись.

- npm run lint и npm run typecheck — успешно. Сгенерированный исследовательский bundle с кодом зависимостей сначала попал под lint; он сохранён как текст, повторная сборка исследовательского скрипта использует external packages. Правила lint приложения не ослаблялись.
- npm run unit -- --maxWorkers=2 — **111/111**, 16 файлов. Новый transport проверяет IP/DNS pinning, смешанный публичный/частный DNS, redirect в LAN, циклы, размеры, MIME и timeout. Парсер/резолвер проверяют AST, относительные/lazy/entity URL, JSON-LD, JS-контейнеры, объявленные fullscreen iframe, native fallback, CSP, циклы и отсутствие плеера.
- npm run e2e -- tests/e2e/chat-design.spec.ts tests/e2e/brand-states.spec.ts tests/e2e/fandom-connections.spec.ts --workers=1 --output=.local/generic-player-e2e — **36/36**, desktop/mobile, 57.9 секунды. Новый сценарий неизвестного домена проверяет iframe, sandbox, внешний URL и отсутствие overflow. Стенд подменяет серверные ответы и внешние iframe, не авторизацию рабочих маршрутов. Полная регрессия остальных страниц не повторялась.
- npm run docs:check — **56 заметок**, wikilinks корректны; production build — успешно.
- Реальный общий resolvePlayer обнаружил исходные страницы с плеерами на https://videojs.com/ (публичный redirect на https://videojs.org/) и https://plyr.io/, без специальных адаптеров этих доменов. Проверялись HTML/заголовки, воспроизведение не запускалось. mediaelementjs.com вернул unavailable; W3C mediaevents — blocked; MDN tabbed/video и example.com — notFound. Эти результаты не заменялись фиктивным успехом.

Не выполнялись произвольные сторонние скрипты на сервере, копирование сессий и загрузка видеопотоков. Полнота поддержки любого сайта и синхронный play/pause не заявляются. Миграция общего источника и два настоящих аккаунта остаются приёмкой — [[docs/Backend Setup]].

## Обнаружение Re:ANIME и LiveBall, 2026-11-03

Объём — [[docs/Features/Player Discovery]]. Изучен api-anything на закреплённом commit; SDK не устанавливался. Изменения облачной схемы не требуются и не выполнялись.

- npm run lint и npm run typecheck — успешно. Первый lint обнаружил чужие исследовательские исходники в игнорируемой .local; сохранённые копии переименованы в текстовые файлы. Правила lint для приложения не менялись.
- npm run unit -- --maxWorkers=2 — **97/97**, 14 файлов, включая пять новых сценариев рецептов/JSON/CSP/LiveBall и прежние проверки авторизации.
- npm run docs:check — **55 заметок**, все wikilinks корректны.
- npm run e2e -- tests/e2e/chat-design.spec.ts tests/e2e/brand-states.spec.ts tests/e2e/fandom-connections.spec.ts --workers=1 --output=.local/discovery-e2e-results — **34/34**, desktop/mobile, 1.1 минуты. Встроенные компоненты проверены с моками API и iframe; это не проверка полного видео или двух настоящих Supabase-аккаунтов. Полная регрессия остальных маршрутов не повторялась.
- Реальный новый resolvePlayer вернул FlixCloud iframe для Spirited Away ep=1, Naruto ep=2, One Piece ep=1, с autoPlay=false. Запрашивались только публичные HTML/JSON-метаданные.
- Во время эфира присланного матча LiveBall /match/1493215 обычный браузер показал исходную страницу внутри localhost iframe с native-плеером. После смены даты резолвер вернул notFound: действующего плеера в ответе уже не было. /match/1635723 вернул notStarted. Состояние эфира не подменяется обещанием просмотра. Кнопка запуска вручную не нажималась.
- Production build — успешно. Временная публичная исследовательская HTML-страница удалена перед сборкой. Секреты, .local и .obsidian не входят в изменения; remote/push не выполнялись.

Общая пауза/перемотка, облачная миграция смены источника и приёмка двумя живыми аккаунтами остаются отдельными задачами — [[docs/Features/Room Player]], [[docs/Backend Setup]].

## Проигрыватель комнаты, 2026-11-02

Объём — [[docs/Features/Room Player]]. В облаке SQL не выполнялся: новая миграция source_updated_at/set_room_source подготовлена для владельца проекта. Не требуется и не используется service-role key.

- npm run lint и npm run typecheck — успешно.
- npm run unit -- --maxWorkers=2 — **92/92**, 13 файлов: URL/iframe allowlist, запрет redirect и ограничивающего CSP, ограничения HTML, кеш, API-членство и источник только из БД, роли owner/moderator/member/outsider, throttle, kick и close. Server Action не принимает actor от клиента.
- npm run e2e -- tests/e2e/chat-design.spec.ts tests/e2e/brand-states.spec.ts tests/e2e/fandom-connections.spec.ts --workers=1 — **32/32**, 2.3 минуты, desktop/mobile. После последней правки нижней панели повторены четыре player/source сценария — **4/4**, 37.7 секунды. Отчёты в .local/player-e2e-results и .local/player-final-ui-results. Полная регрессия всех остальных маршрутов на этом этапе не повторялась.
- Браузерный стенд использует настоящие компоненты, но подменяет Server Actions, ответы room API и содержимое iframe. Два отдельных browser context с разными ролями получили один обновлённый источник через polling; это не приёмка двух реальных Supabase-аккаунтов.
- Независимо от моков новый серверный резолвер проверен настоящим HTTP-запросом страницы «Дюны»: вернул https://api.nextembed.ws/embed/movie/36036; исходная и embed-страницы ответили HTML 200, XFO/CSP-запрета у плеера не было.
- Реальные внешние iframe дополнительно открыты в отдельном браузерном HTML-стенде с такими же sandbox/referrer параметрами. YouTube показал официальный тестовый ролик Google for Developers; NextEmbed — кнопку запуска, выбор русской озвучки и длительность 02:35:25. Скриншот .local/live-iframe-check.png просмотрен. Play не нажимался: само воспроизведение, доступность потоков в разных регионах и общая синхронизация этим не подтверждаются.
- npm run build — production-сборка успешно завершена, включая /api/rooms/[roomId]/player и 24 статические страницы.
- npm run docs:check — 54 Markdown-заметки, внутренние ссылки корректны.

Скриншоты новой комнаты .local/player-desktop.png и .local/player-mobile.png; визуальная проверка выявила наследование общего footer-отступа, оно исправлено и проверено повторно. Встроенный просмотр доступен для поддерживаемого сохранённого URL; изменение общего источника включится только после применения новой миграции. До неё поля управления отключены. Локальные черновики не выдаются за общие комнаты; автопоиск Kinogo требует проверенного членства в настоящей комнате. Общая пауза, seek и таймлайн **не реализованы**. Re:ANIME и прочие неподключённые источники остаются внешними. Подробности и источники — [[docs/Features/Room Player]], настройка — [[docs/Backend Setup]].

## Фандомы и комнаты, 2026-11-02

Реализованы [[docs/Features/Fandom Rooms]] и [[docs/Fandom Sources]]: обязательный фандом публичной комнаты, переходы со всех карточек и поиска, 150 RU/EN справок, 80 конкретных внешних ссылок и серверная фильтрация публичных открытых комнат. Облачная миграция не применялась — [[docs/Backend Setup]].

- npm run lint и npm run typecheck — успешно после финальной правки поиска.
- npm run unit -- --maxWorkers=2 — 82/82, 10 файлов. Проверены новый RPC, FK, совместимость старых черновиков, запрет anonymous, private/closed фильтрация и сохранение безопасного next при входе.
- npm run docs:check — 53 Markdown-заметки, корректные wikilinks.
- Полный npm run e2e после разделения длинных сценариев — 204 проверки: 148 passed, 51 skipped, 5 failed, 18.6 минуты. Skips — другой viewport проекта и намеренно неиспользуемая ветка без конфигурации Supabase. Сбои: ожидание восстановления пароля desktop, три перехода из поиска и общий timeout сценария приватного черновика mobile.
- После этого результаты поиска заменены ссылками с явными href; закрытие окна и companion-state выполняются в transition. Проверка восстановления пароля отдельно ждёт URL холодного перехода. Повторены все auth-сценарии, новые fandom-сценарии, оба поиска и приватный черновик на desktop/mobile: **16/16 passed**, один worker, 2.6 минуты; вывод в .local/fandom-focused-results.
- npm run build — успешно после последней правки поиска: TypeScript, 24 статические страницы и динамические маршруты собраны.
- Полный набор 204 после последней правки поиска повторно не запускался; он не объявляется полностью зелёным прогоном. Повтор проблемных сценариев успешен.

Адаптивные сценарии разделены по странице и ширине, темы — по теме, поиск — по типу результата; прежние утверждения о размерах, цветах, навигации и capabilities сохранены. Изолированный стенд защищённых экранов получает собственный адаптер Next navigation; рабочая авторизация и RLS не ослаблялись. Общий прогон до такого разделения выявлял суммарные timeouts больших мобильных сценариев; они не считались успешными.

Визуально просмотрена мобильная страница фандома: постер, справка, источник, ссылка просмотра, список/ошибка комнат и рекомендации. Скриншоты .local/fandom-detail-desktop.png и .local/fandom-detail-mobile.png. Реальное проигрывание внешних видео, облачная SQL-миграция и совместная работа двух настоящих аккаунтов не проверялись. Письма не отправлялись, remote/push не выполнялись.

## Версия 0.4 — все страницы, 2026-11-02

Объём — [[docs/Page Catalogue]] и [[docs/Features/Brand Pages]]. Оформлены все известные маршруты из ТЗ, а также gate/empty/404/error/loading. В облаке ничего не менялось; друзья и глобальная модерация остаются явно помеченными визуальными разделами без backend.

- npm run lint — успешно, без предупреждений.
- npm run typecheck — успешно.
- npm run unit — 76/76, 8 файлов. Добавлены паритет RU/EN дизайн-строк и разрешённый внутренний next=/onboarding.
- npm run docs:check — 51 Markdown-заметка, все wikilinks корректны.
- npm run build — production build успешен, включая новые dynamic pages и /invite/[token].
- Полный npm run e2e — 142 сценария: 114 passed, 27 skipped и 1 ошибка селектора видимого текста в mobile auth; 7.9 минуты. 20 skips относятся к отсутствующей конфигурации, 7 — к viewport другого проекта. Все 70 новых brand-pages/brand-states проверок прошли в этом прогоне.
- После ошибки проверка auth была ограничена видимым текстом текущей формы: общий locator находил ещё одну скрытую копию. Повторены все 6 desktop/mobile auth-сценариев — 6/6, 11.9 секунды. Полный набор после этого изменения тестового селектора повторно не запускался; не объявляется отдельным зелёным полным прогоном.

Новые проверки охватывают 24 адреса на desktop/mobile: HTTP-статус, h1, отсутствие горизонтального overflow и скриншот. Дополнительно проверены выбор фандома после reload, RU/EN и Paper на пяти новых страницах, alias приглашения с no-referrer/no-store, формы профиля и онбординга, preview создания, retry error boundary и skeleton loading. Защищённые формы проверяются настоящими компонентами на изолированном стенде с моками Server Actions; product auth/RLS не ослаблены.

Снимки в `.local/brand-pages`. Визуально просмотрены посадочная, комнаты, создание, настройки, фандом, друзья, приглашение, профиль/онбординг, модерация и светлая английская версия. Исправлены переполнение вертикальной навигации на низком desktop, длинная подпись mobile-навигации и двойная точка заголовка. Первые тесты выявили неоднозначное имя заголовка и различие searchbox/textbox в тестовом поиске; селекторы уточнены, сами сценарии сохранены.

Windows Application Control заблокировал нативный Rollup DLL до запуска Vitest даже вне sandbox. Использована официальная переносимая @rollup/wasm-node 4.67.2 через pnpm override; системная защита не изменялась — [[docs/Development Setup]].

Почта, реальные изменения профиля/комнат, заявки друзьям, очереди модерации и облачная media-миграция в этом этапе не выполнялись. Не проверены Safari, реальные телефоны, весь accessibility-контраст и production deployment. Пользовательский dev-сервер принудительно не останавливался. Секреты не коммитились, remote/push и публикация не выполнялись.

## История проверок 0.3

## Окно комнаты и media-сообщения

Новый интерфейс описан в [[docs/Features/Room Experience]], ограничения и подключение — [[docs/Features/Chat Media]]. Supabase не менялся: media-миграция только подготовлена. Работоспособность двух живых аккаунтов пользователь проверит позже.

Финальные lint, typecheck, unit (75/75), docs:check (47 заметок) и production build с текущим `.env.local` прошли. Unit-набор включает 8 новых PostgreSQL/Storage-policy тестов с shim таблицами storage, 4 проверки реального Sharp-декодирования, 6 проверок HTTP API с моками Supabase и дополнительную проверку списка стикеров/подмены отправителя. Это не тест облачного Storage gateway.

Полный npm run e2e: 43 passed, 27 skipped (20 сценариев без конфигурации, 7 других viewport), 1.4 минуты. После расширения медиа-проверок chat-design повторён отдельно: 8/8, 16.1 секунды. Проверены отправка текста Enter, выбор/отправка стикера, размер/MIME картинки, превью/удаление/отправка, отсутствие переполнения, отключённые вложения без миграции, EN и скрытие загруженного чата после 404. Стенд собирает настоящие компоненты и CSS через esbuild, а Server Actions и API подменяет только внутри теста; обходов авторизации в приложении нет. Скриншоты `.local/chat-room-desktop.png` и `.local/chat-room-mobile.png` просмотрены; компактный заголовок мобильной комнаты исправлен после просмотра. Первичная неоднозначность кнопки/скрытого file input устранена скрытием нативного input из accessibility tree. Ошибки типов вспомогательных тестовых Buffer/SQL-результатов исправлены до успешной сборки.

Миграция `20261101000300_chat_media.sql`, настоящий upload/download, очистка Storage через gateway и сетевые гонки остаются приёмкой после применения миграции. Изображения и сообщения в браузерном стенде — тестовые данные; ни письма, ни облачные сообщения агентом не отправлялись.

## Обновление интерфейса входа

Отдельный auth-layout, вкладки входа/регистрации, показ пароля, recovery/verify и инструкция после отправки письма описаны в [[docs/Features/Auth Experience]]. Пользователь сообщил о получении письма; агент почту не отправлял. На локальной комнате объясняется режим черновика и доступен переход к общим комнатам.

После изменений lint, typecheck, production build с текущим `.env.local`, docs:check (45 заметок) и 56 unit/SQL-тестов прошли. Полный браузерный прогон с подключённым Supabase: 35 passed, 27 skipped (20 сценариев именно отсутствующей конфигурации и 7 несовместимых viewport), 4.9 минуты. Проверки отсутствующей конфигурации сохранены и включаются при запуске без Supabase. После добавления перехода из черновика повторён auth-design: 6/6 desktop/mobile, 20.4 секунды. Проверены RU/EN, next, показ пароля, recovery/verify, отсутствие общей навигации и горизонтального overflow. Скриншоты `.local/auth-redesign-desktop.png` и `.local/auth-redesign-mobile.png` просмотрены визуально. Успешная отправка письма и её новый экран автоматическим браузерным прогоном не вызываются, чтобы не создавать аккаунты и не отправлять почту.

Дата: 2026-11-01. Windows, Node 20.11, Chromium desktop/mobile. После исходных проверок без конфигурации локальное приложение подключено к Supabase; почтовый сценарий ещё не пройден.

## Подключение облачного проекта

URL и публичный ключ сохранены в игнорируемом `.env.local`. Read-only Auth settings, fandoms и rooms через публичный ключ вернули 200; Email включён, signup разрешён, подтверждение email обязательно. Наличие этих таблиц не доказывает применение всех миграций. SQL в облаке агент не выполнял, письма не отправлял, аккаунты не создавал.

В подключённом состоянии проверены `/signup`, `/login`, `/network` в Chromium на 1440 и 390px: все шесть переходов вернули 200, нет backend-notice и горизонтального overflow, поля пароля активны. Использован уже запущенный dev-сервер. Ниже полный набор регрессии относится к предшествующей проверке без облачных ключей; целиком после подключения не повторялся.

## Фактически выполнено

- npm run lint — без ошибок и предупреждений.
- npm run typecheck — успешно.
- npm run unit — 56/56, в том числе 12 PostgreSQL/RLS тестов на PGlite, 9 тестов Server Actions с моками Supabase, 13 контрактов/конфигурации и 22 существующие проверки.
- npm run docs:check — 44 Markdown-заметки, wikilinks корректны.
- npm run build — Next.js production build успешен без облачных ключей; новые страницы, API, callback/confirm и proxy скомпилированы.
- npm run e2e — 51 успешно, 7 намеренно пропущены как не соответствующие viewport-проекту, 5.0 минут.
- После выравнивания формы регистрации повторены оба desktop/mobile сценария формы — 2/2 успешно, 8.5 секунды.

## Права и SQL

Реальная миграция и seed выполняются в изолированном PostgreSQL-движке PGlite. Тестовый auth.users/auth.uid и роли anon/authenticated моделируют только подтверждённую идентичность; тесты не проверяют выдачу настоящего JWT Supabase. В продукте никаких тестовых bypass нет.

Проверено: публичный каталог для anon; изоляция приватной комнаты; запрет подмены owner/sender/role; запрет неподтверждённого email; hash-only приглашения и скрытие token_hash даже от владельца через Data API; лимит, отзыв и отдельный случай истечения срока; чат только для активных участников; запрет чтения/записи после kick; удаление сообщений с проверкой доступа и блокировкой комнаты; атомарность профиля и интересов с rollback; отзыв роли после выхода модератора; запрет записи после close; закрытие приватного чтения при отзыве подтверждения email.

## Интерфейс

Без конфигурации /login, /signup, /forgot-password, /verify-email, /reset-password, /account, /network, /network/create и /join явно сообщают о недоступности сервера. Поля авторизации отключены; RU/EN проверены. Некорректные auth-коды не подтверждаются, внешний next не принимается, /api/rooms/[id] не раскрывает комнату.

Существующие локальные комнаты, URL security, закладки, фандомы, skip link, 404, темы и меню прошли регрессию. Постеры одинакового размера на /home и /fandoms проверены в desktop/mobile. Пять основных экранов проверены на ширинах 360, 390, 768, 1024, 1440 и 1920px; snapshots — .local/qa. Превью auth-форм: .local/backend-signup-desktop.png и .local/backend-signup-mobile.png, просмотрены визуально.

Первичный прогон выявил подпись пароля вместе с hint и ожидание холодных переходов дольше стандартных 5 секунд. Hint вынесен в aria-describedby, независимые страницы/viewport получили отдельные тесты; ожидание assertions — 15 секунд. Все сами проверки сохранены, авторизация не ослаблялась. Финальный полный прогон прошёл. Пользовательский dev-сервер не останавливался.

## Что ещё не проверено

Полнота облачных миграций, авторизованные Supabase Auth/PostgREST сценарии, email-confirmation/recovery, cookie-refresh между несколькими живыми клиентами, конкурентные redeem/rate-limit запросы, Auth session revocation и production permissions остаются приёмкой. Чат использует polling раз в 3 секунды; Supabase Realtime, голос, embed, Storage/аватары и глобальный moderation audit не реализованы. Safari, настоящие устройства и полный accessibility/security аудит не выполнены.

Сайт и SQL не публиковались, emails не отправлялись, remote/push не выполнялись. Локальный CI-файл обновлёнными тестами пользуется, но удалённый CI не запускался.

## Связанные заметки

- [[docs/Backend Setup]]
- [[docs/Features/Authentication]]
- [[docs/Features/Server Authorization]]
- [[docs/Features/Server Rooms]]
- [[docs/Features/Room Invitations]]
- [[docs/Features/Room Chat]]
- [[docs/Roadmap]]
