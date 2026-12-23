# Katsodi — карта проекта

> Русский · [[docs/en/Home|English]]

> [!abstract] Katsodi
> Пространство для совместных просмотров: комнаты с общим плеером, голосом и чатом, музыка и 150 фандомов. Сайт [katsodi.watch](https://katsodi.watch) и приложения для Windows, Linux и Android работают с одним сервером и одним аккаунтом; версии для iOS пока нет.

## 🗺️ Репозитории

| Репозиторий | Что внутри | Заметка |
| --- | --- | --- |
| [katsodi-web](https://github.com/katsodi-app/katsodi-web) (этот) | Сайт, API для приложений, миграции, тесты | [[docs/Architecture]] |
| [katsodi-desktop](https://github.com/katsodi-app/katsodi-desktop) | Windows (C++/Qt) | [[docs/Features/Native Desktop Client]] |
| [katsodi-linux](https://github.com/katsodi-app/katsodi-linux) | Linux (C++/Qt) | [[docs/Features/Native Linux Client]] |
| [katsodi-mobile-android](https://github.com/katsodi-app/katsodi-mobile-android) | Android (Kotlin/Compose) | [[docs/Features/Native Android Client]] |

> [!tip] Пути в заметках
> Пути вида `src/…`, `public/…`, `supabase/…`, `tests/…` и `scripts/…` указаны от корня этого репозитория. Правила работы — [[AGENTS]], описание — [[README]].

## 📚 Основные заметки

> [!note]- 🧭 Продукт и планы
> - [[docs/Product Overview]]
> - [[docs/Specification]]
> - [[docs/Roadmap]]
> - [[docs/Page Catalogue]]
> - [[docs/Acceptance Checklist]]
> - [[docs/Verification]]
> - [[docs/Final Report]]

> [!note]- 🏗️ Архитектура и данные
> - [[docs/Architecture]]
> - [[docs/Data Model]]
> - [[docs/Design System]]
> - [[docs/Security and Privacy]]
> - [[docs/Fandom Sources]]

> [!note]- 🛠️ Настройка и запуск
> - [[docs/Development Setup]]
> - [[docs/Backend Setup]]
> - [[docs/Voice Setup]]
> - [[docs/Deployment]]

> [!note]- ⚖️ Право
> - [[docs/Privacy Policy Checklist]]

## ✨ Функции

Каждая функция — отдельная заметка по шаблону [[docs/Features/Feature Template]]: статус, сценарии, реализация, проверки и ограничения.

> [!example] 🎬 Комнаты и совместный просмотр
> - [[docs/Features/Unified Room]] — одна комната на сайте, в Windows и Android: вкладки, поиск, ответы, люди и голос.
> - [[docs/Features/Room Experience]]
> - [[docs/Features/Room Studio]] — настраиваемые панели, разворачивание демо с чатом и инструменты у противоположного края.
> - [[docs/Features/Room Creation]]
> - [[docs/Features/Public Rooms]]
> - [[docs/Features/Saved Rooms]]
> - [[docs/Features/Server Rooms]]
> - [[docs/Features/Room Preview]]
> - [[docs/Features/Room Lifecycle]]
> - [[docs/Features/Room Invitations]]
> - [[docs/Features/Friend Room Invitations]] — позвать друга в комнату: карточка на экране и уведомление на 3 минуты (ПК и Android).
> - [[docs/Features/Guest Access]] — вход в комнату по ссылке с ником, без аккаунта (сайт).
> - [[docs/Features/Events and Notifications]] — вечера с датой и «я приду», напоминания, колокольчик и push в браузере.
> - [[docs/Features/Private Rooms and Invites]]
> - [[docs/Features/Fandom Rooms]]
> - [[docs/Features/Recommendations]] — раздел «Для вас»: один алгоритм для сайта и приложений, причина у каждой комнаты, необязательная cookie katsodi_taste только с согласием.
> - [[docs/Features/Home Feed]] — лента на главном экране: на ПК комнаты, треки и фандомы вперемешку с подгрузкой, на Android — полки «Для вас», подборки, «В тренде» и «Популярное».
> - [[docs/Features/Companion Dock]]

> [!tip] ▶️ Плеер и медиа
> - [[docs/Features/Room Player]]
> - [[docs/Features/Shared Playback]]
> - [[docs/Features/Room Moments]] — реакции поверх видео, у кого загрузилось и общий старт 3-2-1.
> - [[docs/Features/Player Test Launcher]] — только для разработки: несколько копий приложения в одной тестовой комнате.
> - [[docs/Features/Room Queue]]
> - [[docs/Features/Content Providers]]
> - [[docs/Features/Player Discovery]]
> - [[docs/Features/Generic Player Discovery]]
> - [[docs/Features/Media Link Check]]
> - [[docs/Features/Media Scan]]
> - [[docs/Features/Room Website]]
> - [[docs/Features/Shared Browser]]
> - [[docs/Features/Link Demo]]
> - [[docs/Features/Streaming Services]] — Netflix, HBO Max, Prime Video, Disney+ и Crunchyroll в видеокомнате приложения: каждый через свою подписку, таймлайн общий.

> [!info] 🎙️ Голос и чат
> - [[docs/Features/Voice Chat]]
> - [[docs/Features/Microphone Check]]
> - [[docs/Features/Room Chat]]
> - [[docs/Features/Chat Media]]
> - [[docs/Features/Moderation]] — жалобы, решения администратора, приостановка аккаунтов и журнал.

> [!success] 🎵 Музыка
> - [[docs/Features/Music Player]]
> - [[docs/Features/Music Discovery]]
> - [[docs/Features/Music Rooms]] — полная очередь, проверка доступа до импорта и видимые ошибки создания.
> - [[docs/Features/Music Room Mode]] — общий плеер или у каждого свой; выбор при создании, модератор переключает.
> - [[docs/Features/Music Activation]]
> - [[docs/Features/Top 150 Music]]

> [!abstract] 🌌 Фандомы и каталог
> - [[docs/Features/Fandoms]]
> - [[docs/Features/Fandom Detail]]
> - [[docs/Features/Official Fandom Links]]
> - [[docs/Features/Artwork Catalogue]]
> - [[docs/Features/Editorial Slideshow]]
> - [[docs/Features/Admin and Fandom Requests]]

> [!question] 👥 Люди и аккаунт
> - [[docs/Features/Authentication]]
> - [[docs/Features/Auth Experience]]
> - [[docs/Features/App Accounts and Downloads]] — регистрация и сброс пароля в приложениях через сайт; кнопки загрузки для Windows, Linux и Android на обзоре.
> - [[docs/Features/Onboarding]]
> - [[docs/Features/Account Profile]]
> - [[docs/Features/Profile Settings]]
> - [[docs/Features/Profile Media]]
> - [[docs/Features/Profile Time]] — часы в комнатах, любимые фандомы и сайты в профиле, время вместе с каждым другом.
> - [[docs/Features/Progression]]
> - [[docs/Features/Friends]]
> - [[docs/Features/Server Authorization]]

> [!note] 💻 Приложения
> - [[docs/Features/Native Desktop Client]] — собственное приложение для ПК на C++/Qt Quick: свой интерфейс в дизайне Katsodi, общий сервер через API `/api/native/v1`; в работе.
> - [[docs/Features/Native Linux Client]] — тот же клиент для Linux из общего кода: Secret Service, встроенный плеер на Qt WebEngine, показ через портал, AppImage и Flatpak; в работе.
> - [[docs/Features/Native Android Client]] — приложение для Android на Kotlin/Jetpack Compose: тот же API `/api/native/v1`; этапы 1–2 — главная, комнаты и чат, участники и приглашения, создание комнат, поиск, друзья и профили; в работе.
> - [[docs/Features/Native API Server]] — отдельный процесс с маршрутами `/api/native/v1`, чтобы приложение работало без запуска сайта.
> - [[docs/Features/Native Music Player]] — музыкальный плеер приложения: подборки как плейлисты, своя очередь, полоска и полный вид.
> - [[docs/Features/Native Shared Browser]] — общий браузер в приложении: работает у хозяина комнаты, управлять могут те, кому он дал доступ.
> - [[docs/Features/Native Discord Activity]] — статус в Discord: какая музыка играет и в какой комнате смотрят (у приватной — только «Приватная комната»); выключается в настройках.
> - [[docs/Features/Installable Web App]] — установка сайта как приложения (PWA) и офлайн-страница.
> - [[docs/Features/Low Resource Mode]] — общий режим экономии ресурсов в настройках.

> [!quote] 🎨 Интерфейс и дизайн
> - [[docs/Features/Platform UX]]
> - [[docs/Features/Responsive Shell]]
> - [[docs/Features/Collapsible Navigation]]
> - [[docs/Features/Quick Search]]
> - [[docs/Features/Settings]]
> - [[docs/Features/Themes]]
> - [[docs/Features/Localization]] — английский, русский и польский; меню языка с флагами.
> - [[docs/Features/Apple Emoji]] — эмодзи в стиле iOS на сайте и во всех приложениях.
> - [[docs/Features/Search Visibility]] — robots.txt, sitemap, canonical, превью ссылок и структурированные данные сайта.
> - [[docs/Features/Visual Redesign]]
> - [[docs/Features/Liner Aesthetics Redesign]]
> - [[docs/Features/Landing Page]]
> - [[docs/Features/Project Overview]] — презентация, ролик с крупной паузой, анимации, карта возможностей и общий большой футер всех страниц.
> - [[docs/Features/Brand Pages]]
> - [[docs/Features/Page Loading Performance]]

> [!warning] ⚖️ Право и публикация
> - [[docs/Features/Legal Pages]]
> - [[docs/Features/Publication Content Cleanup]]

## 🔗 Связанные заметки

- [[docs/Roadmap]]
- [[docs/Architecture]]
