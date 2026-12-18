---
title: "Native Linux Client"
type: feature
status: in-progress
created: 2026-12-07
updated: 2026-12-07
tags: [katsodi/feature, katsodi/desktop, katsodi/native, katsodi/linux]
---
# Нативный клиент для Linux

> Русский · [[docs/en/Features/Native Linux Client|English]]

## Зачем нужна
Тот же клиент Katsodi на C++/Qt Quick, что и [[docs/Features/Native Desktop Client]], собранный для Linux из того же кода, без форка. Экраны, QML и строки общие. Отличия системы спрятаны за интерфейсами в `desktop/src/platform/`, а QML спрашивает у синглтона `Platform` не «что это за система», а «что здесь можно». Задание и все решения: LINUX_APP_SPEC.

## Пользователи и роли
Те же, что в Windows-клиенте: гости, вошедшие аккаунты, роли комнаты приходят с сервера. Клиент сам ничего не разрешает.

## Пользовательские сценарии
- Запуск из меню приложений (AppImage, Flatpak или сборка): те же экраны, палитры и языки.
- Вход сохраняется в Secret Service (GNOME Keyring, KWallet, KeePassXC). Без него сессия живёт только в памяти, как в Windows без хранилища.
- Комната с YouTube, VK, Twitch и другими: плеер провайдера рисуется внутри окна приложения (Qt WebEngine), меню и диалоги ложатся поверх видео.
- Подписочные сервисы: плитка говорит, если нужен модуль Widevine из Google Chrome или сервис не пускает плеер на Linux.
- Показ экрана: в X11 свой список окон с превью; в Wayland кнопка «Выбрать, что показать…», дальше системный выбор (xdg-desktop-portal).
- Общий браузер: отдельный процесс `katsodi-browser`, участники кликают и печатают так же, как с Windows.
- Ссылки `katsodi://`: повторный запуск передаёт ссылку уже открытому окну (в Wayland вместе с токеном активации).
- Настройки → О программе: тип сеанса и пакета, «Скопировать сведения» для отчётов об ошибках, пункт в меню приложений для AppImage.

## Правила поведения
- Один экземпляр на пользователя: замок и сокет в `$XDG_RUNTIME_DIR`, доступ только владельцу.
- Песочница Chromium всегда включена; в релизе пользовательские `QTWEBENGINE_CHROMIUM_FLAGS` и порт отладки игнорируются.
- Режим «Авто» считает слабым компьютер с ≤ 2 ГиБ (с учётом лимита cgroup), ≤ 2 потоками, профилем энергосбережения или программной отрисовкой (llvmpipe).
- WSL (только для разработки, `src/platform/WslGraphics.h`): если есть `/dev/dxg`, приложение само ставит `GALLIUM_DRIVER=d3d12` (иначе Mesa рисует на процессоре через llvmpipe, плееры идут ~1 кадр/с) и `QT_QPA_PLATFORM=xcb;wayland` (композитор WSLg присылает размер 0×0 развёрнутому окну, и Qt под Wayland отключается с ошибкой протокола). Свои значения этих переменных всегда главнее; вне WSL ничего не меняется.
- «Меньше движения» следует за настройкой рабочего стола вживую: ключ портала `reduced-motion`, GNOME `enable-animations` или KDE `AnimationDurationFactor`.
- Обновления: AppImage сам скачивает новую версию, проверяет SHA-256 и подпись OpenPGP ключом релизов, вшитым в приложение, и подменяет файл. Flatpak и прочие только сообщают о новой версии.

## Интерфейс и состояния
- Новые строки (RU/EN) лежат в `src/lib/i18n.ts`, раздел `native`: `linuxShareChoose`, `shareWaylandHint`, `linuxServiceNeedsChrome`, `linuxServiceUnavailable`, `linuxBrowserTooSlow`, `linuxRegister`/`linuxUnregister`, `linuxUpdateManual`/`linuxUpdateStore`, `linuxAboutSession`, `linuxCopyDetails` и другие. Файлы `.desktop` и AppStream берут тексты из них же.
- Переключатель звука показа виден только там, где звук действительно можно передать: `Platform.shareSoundAvailable`, на Linux пока выключен.

## Техническая реализация
- **Платформенный слой.** `CredentialStoreSecret.cpp`: libsecret через dlopen; каждый вызов идёт в своём потоке и отменяется через 20 с (проба через 3 с), так что запертое хранилище без окна подтверждения не повесит приложение. `SystemInfoLinux.cpp`: sysinfo, cgroup, портал, PowerProfileMonitor. `DiscordSockets.cpp`: `$XDG_RUNTIME_DIR`, Flatpak и Snap Discord, `$TMPDIR`, `/tmp`. `ShareSourcesX11.cpp`: список окон через xcb (`_NET_CLIENT_LIST_STACKING`, правило в `x11Shareable`).
- **Плеер.** `WebPlayerChannel` реализует тот же JSON-протокол, что Windows-помощник, но внутри процесса. `qml/linux/WebPlayerView.qml` встраивается в сцену и переподвешивается к сцене комнаты или мини-плееру (решение A-5). Общие правила помощника вынесены в `src/provider-helper/HelperPolicy.*`.
- **Общий браузер.** `src/browser-helper-linux/main.cpp`: WebEngine вне экрана через `QQuickRenderControl` в OpenGL-фреймбуфер, кадры JPEG в протоколе Windows-помощника, синтез мыши, колеса, клавиш (тот же фильтр Ctrl) и текста, сетевые правила HelperPolicy, uBlock Origin Lite через `extensionManager()`, проба скорости по первым 30 кадрам.
- **Сборка.** `tools/native.sh` (пресеты `linux-dev`/`linux-release`), `install-qt.py --host linux`, `install-livekit.py --host linux` (SHA-256 закреплены), `install-appimage-tools.py`, `build-qtwebengine.sh` (H.264/AAC, решение E-2). `npm run native:*` сам выбирает Windows или Linux.
- **Пакеты.** Установка по FHS (`bin`, `lib`, `share`), `packaging/linux/` (`.desktop`, metainfo, профиль AppArmor), `packaging/linux/appimage/build-appimage.sh`, `packaging/flatpak/watch.katsodi.Katsodi.yml` с объяснением каждого разрешения.
- **Сервер (A-11).** `/meta` → `update.platforms["linux-appimage-x86_64" | "-aarch64"]` из `NATIVE_UPDATE_LINUX_<ARCH>_*`. Поля для Windows не изменились: [[docs/Features/Native API Server]].

## Данные и доступы
Новых данных на сервере нет. Локально: токен в Secret Service, настройки в `~/.config/Katsodi/`, входы в сервисы в `$XDG_DATA_HOME/Katsodi/accounts/`, временные профили плеера и браузера в `$XDG_RUNTIME_DIR` с правами 0700, удаляются при выходе.

## Безопасность и приватность
Всё из Windows-клиента, плюс: песочница Chromium никогда не выключается молча (на Ubuntu 24.04+ AppImage нужен профиль AppArmor из `share/katsodi/apparmor`), процессы рабочего стола запускаются без переменных AppImage, общий браузер не открывает локальную сеть и адреса этого компьютера, AppImage принимает только подписанное обновление.

## Критерии приёмки
См. LINUX_APP_SPEC §14. Сделано и проверено 2026-12-07 (WSL2 Ubuntu 26.04, WSLg, Wayland, x86_64, сборка `linux-dev`):
- приложение собирается и запускается в Wayland; главная и настройки отрисованы со шрифтами и постерами;
- `tst_core`: 42 теста на Linux, все проходят через `native.sh test` (в частном D-Bus с временным хранилищем ключей); на Windows проходят 41 тест (все, кроме libsecret) после всех изменений;
- новые тесты: порядок сокетов Discord, лимит памяти и KDE, фильтр окон X11, правила плеера, отказ в локальной сети, круг записи/чтения/удаления в libsecret, разбор обновления AppImage и проверка подписи (ключ, созданный в тесте; подмена файла отклоняется);
- `katsodi-browser`: загрузка страниц, 37–57 кадров за прогон, клик в поле поиска и ввод «katsodi привет», отказ для `192.168.1.1` и `127.0.0.1`, после выхода нет ни профиля, ни процессов `QtWebEngineProcess` (запуск в user namespace, где uid ≠ 0: Chromium не работает от root с песочницей);
- установка `cmake --install` в префикс по FHS; `desktop-file-validate` и `appstreamcli validate` проходят; LiveKit находится через `$ORIGIN/../lib`;
- `/meta update.platforms`: модульные тесты сайта.

## Решения (журнал)
- **2026-12-07, владелец:** приняты все рекомендации LINUX_APP_SPEC §3 (A-1 … F-1), включая отмеченные ⚠: A-1, A-2, A-7, A-11, B-1, B-2, C-1 … C-7, C-12, D-1, D-2, D-4, E-1, E-2, F-1.
- **E-2:** поставлять кодеки H.264/AAC в релизе — добавлен `tools/build-qtwebengine.sh`. Сборки для разработки используют готовый WebEngine без них.
- **Ждут доказательств (Appendix D):** D-2 (сборка WebEngine с кодеками ещё не запускалась), D-4 (Widevine по сервисам: `resources/platform/services-linux.json` помечен как непроверенный), D-5 (uBO Lite через extensionManager в Qt 6.11 не проверен: сборка uBO для Linux не установлена), C-5 (aarch64 не собирался).
- **B-5:** ключ подписи релизов создаёт владелец. Пока он не передан в `KATSODI_RELEASE_KEY`, AppImage не обновляет себя сам, а показывает «Скачайте новую версию на katsodi.watch».

## Ограничения и следующие шаги
- **Не сделано:** звук показа через PipeWire (§9.11): `Platform.shareSoundAvailable = false`, переключатель скрыт. В WSL нет графа PipeWire, проверить было негде. Остальное, что ещё не сделано: портальный показ с restore token, живые тесты `tst_player_live`/`tst_screen_live` под Linux, сборка AppImage и Flatpak целиком, aarch64.
- **Не проверено вживую:** воспроизведение провайдеров во встроенном плеере, показ окна в X11 и выбор через портал в Wayland, голос Linux ↔ Windows, Rich Presence, самообновление AppImage со скачиванием, замеры §12, ручной список §14.3 на машинах Tier 1.

## Связанные заметки
- [[docs/Home]]
- [[docs/Features/Native Desktop Client]]
- [[docs/Features/Native API Server]]
- LINUX_APP_SPEC

## Почему на Linux играет только YouTube (2026-12-17)

Измерено в плеере работающего приложения: `h264: false, aac: false` при `vp9, opus, mp3: true`. Готовая Qt WebEngine собрана с `webengine_proprietary_codecs=OFF`, а сборка с кодеками (`tools/build-qtwebengine.sh`, решения D-2 и E-2) ещё не выполнялась. VK, Vimeo, Drive, OK и SoundCloud загружаются и стоят на нуле: декодировать их нечем. YouTube отдаёт VP9/Opus и идёт вровень с Windows. Исправление в коде приложения невозможно: нужна WebEngine с кодеками в toolchain, затем пересборка.

Исправлен сбой: без запущенного Discord приложение перебирало его сокеты, и обновление комнаты запускало второй перебор с тем же счётчиком. Индекс выходил за конец списка, и приложение падало во время загрузки плеера (`DiscordPresence.cpp`).

## Qt WebEngine с кодеками собрана (2026-12-18)

`tools/build-qtwebengine.sh` выполнен в WSL Ubuntu: `h264: true, aac: true`. В 8 ГБ памяти хватает только двух задач сборки (с четырьмя компилятор V8 падал от нехватки памяти), прерванная сборка продолжается с места остановки. Комната Windows + Linux в тестовом запуске ([[docs/Features/Player Test Launcher]]):
- VK и YouTube идут вровень с Windows (расхождение до 0,13 с).
- Google Drive играет, но в WSL отстаёт на 2–6 с: видео декодируется процессором.
- Vimeo: `PlaybackError` от плеера Vimeo. Обычный MP4 с H.264 и AAC играет, а потоковое видео Vimeo (MSE, `avc1.640015` + `mp4a.40.2`) буферизуется, но не отдаёт ни кадра. Не проверено на Linux вне WSL.
- Rutube в этот раз не начал играть и у Windows — повторить отдельно.
