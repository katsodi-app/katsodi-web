# Katsodi project map

> English · [[docs/Home|Russian original]]

> [!abstract] Katsodi
> A space for watching together: rooms with a shared player, voice and chat, music and 150 fandoms. The [katsodi.watch](https://katsodi.watch) website and the Windows, Linux and Android apps share one server and one account; there is no iOS version yet.

## 🗺️ Repositories

| Repository | Contents | Note |
| --- | --- | --- |
| [katsodi-web](https://github.com/katsodi-app/katsodi-web) (this one) | Website, the apps' API, migrations, tests | [[docs/en/Architecture]] |
| [katsodi-desktop](https://github.com/katsodi-app/katsodi-desktop) | Windows (C++/Qt) | [[docs/en/Features/Native Desktop Client]] |
| [katsodi-linux](https://github.com/katsodi-app/katsodi-linux) | Linux (C++/Qt) | [[docs/en/Features/Native Linux Client]] |
| [katsodi-mobile-android](https://github.com/katsodi-app/katsodi-mobile-android) | Android (Kotlin/Compose) | [[docs/en/Features/Native Android Client]] |

> [!tip] Paths in the notes
> Paths such as `src/…`, `public/…`, `supabase/…`, `tests/…` and `scripts/…` are relative to this repository's root. Working rules: [[AGENTS.en]]; overview: [[README]].

## 📚 Core notes

> [!note]- 🧭 Product and plans
> - [[docs/en/Product Overview]]
> - [[docs/en/Specification]]
> - [[docs/en/Roadmap]]
> - [[docs/en/Page Catalogue]]
> - [[docs/en/Acceptance Checklist]]
> - [[docs/en/Verification]]
> - [[docs/en/Final Report]]

> [!note]- 🏗️ Architecture and data
> - [[docs/en/Architecture]]
> - [[docs/en/Data Model]]
> - [[docs/en/Design System]]
> - [[docs/en/Security and Privacy]]
> - [[docs/en/Fandom Sources]]

> [!note]- 🛠️ Setup and launch
> - [[docs/en/Development Setup]]
> - [[docs/en/Backend Setup]]
> - [[docs/en/Voice Setup]]
> - [[docs/en/Deployment]]

> [!note]- ⚖️ Legal
> - [[docs/en/Privacy Policy Checklist]]

## ✨ Features

Each feature is a note made from [[docs/en/Features/Feature Template]]: status, scenarios, implementation, checks and limits.

> [!example] 🎬 Rooms and watching together
> - [[docs/en/Features/Unified Room]] — one room on the website, Windows and Android: tabs, search, replies, people and voice.
> - [[docs/en/Features/Room Experience]]
> - [[docs/en/Features/Room Studio]] — adjustable panes, demo expansion with chat and tools on the opposite edge.
> - [[docs/en/Features/Room Creation]]
> - [[docs/en/Features/Public Rooms]]
> - [[docs/en/Features/Saved Rooms]]
> - [[docs/en/Features/Server Rooms]]
> - [[docs/en/Features/Room Preview]]
> - [[docs/en/Features/Room Lifecycle]]
> - [[docs/en/Features/Room Invitations]]
> - [[docs/en/Features/Friend Room Invitations]] — invite a friend to a room: an on-screen card and a notification for 3 minutes (desktop and Android).
> - [[docs/en/Features/Guest Access]] — entering a room by link with a nickname, without an account (website).
> - [[docs/en/Features/Events and Notifications]] — planned evenings with "I'm coming", reminders, the bell and browser push.
> - [[docs/en/Features/Private Rooms and Invites]]
> - [[docs/en/Features/Fandom Rooms]]
> - [[docs/en/Features/Recommendations]] — “For you”: one algorithm for the website and the apps, a reason on every room, and the optional katsodi_taste cookie only with consent.
> - [[docs/en/Features/Home Feed]] — the home screen feed: on PC rooms, tracks and fandoms mixed and loading as you scroll, on Android shelves for "For you", collections, Trending and Popular.
> - [[docs/en/Features/Companion Dock]]

> [!tip] ▶️ Player and media
> - [[docs/en/Features/Room Player]]
> - [[docs/en/Features/Shared Playback]]
> - [[docs/en/Features/Room Moments]] — reactions over the video, who has it loaded and the shared 3-2-1 start.
> - [[docs/en/Features/Player Test Launcher]] — development only: several copies of the app in one test room.
> - [[docs/en/Features/Room Queue]]
> - [[docs/en/Features/Content Providers]]
> - [[docs/en/Features/Player Discovery]]
> - [[docs/en/Features/Generic Player Discovery]]
> - [[docs/en/Features/Media Link Check]]
> - [[docs/en/Features/Media Scan]]
> - [[docs/en/Features/Room Website]]
> - [[docs/en/Features/Shared Browser]]
> - [[docs/en/Features/Link Demo]]
> - [[docs/en/Features/Streaming Services]] — Netflix, HBO Max, Prime Video, Disney+ and Crunchyroll in an app video room: each through their own subscription, one shared timeline.

> [!info] 🎙️ Voice and chat
> - [[docs/en/Features/Voice Chat]]
> - [[docs/en/Features/Microphone Check]]
> - [[docs/en/Features/Room Chat]]
> - [[docs/en/Features/Chat Media]]
> - [[docs/en/Features/Moderation]] — reports, the administrator's decisions, account suspensions and the log.

> [!success] 🎵 Music
> - [[docs/en/Features/Music Player]]
> - [[docs/en/Features/Music Discovery]]
> - [[docs/en/Features/Music Rooms]] — full queues, access checks before import and visible creation errors.
> - [[docs/en/Features/Music Room Mode]] — a shared player or everyone their own; chosen at creation, moderators switch it.
> - [[docs/en/Features/Music Activation]]
> - [[docs/en/Features/Top 150 Music]]

> [!abstract] 🌌 Fandoms and catalogue
> - [[docs/en/Features/Fandoms]]
> - [[docs/en/Features/Fandom Detail]]
> - [[docs/en/Features/Official Fandom Links]]
> - [[docs/en/Features/Artwork Catalogue]]
> - [[docs/en/Features/Editorial Slideshow]]
> - [[docs/en/Features/Admin and Fandom Requests]]

> [!question] 👥 People and accounts
> - [[docs/en/Features/Authentication]]
> - [[docs/en/Features/Auth Experience]]
> - [[docs/en/Features/App Accounts and Downloads]] — sign-up and password reset in the apps go through the website; Windows, Linux and Android downloads on the overview.
> - [[docs/en/Features/Onboarding]]
> - [[docs/en/Features/Account Profile]]
> - [[docs/en/Features/Profile Settings]]
> - [[docs/en/Features/Profile Media]]
> - [[docs/en/Features/Profile Time]] — hours in rooms, favourite fandoms and sites on profiles, time together with each friend.
> - [[docs/en/Features/Progression]]
> - [[docs/en/Features/Friends]]
> - [[docs/en/Features/Server Authorization]]

> [!note] 💻 Apps
> - [[docs/en/Features/Native Desktop Client]] — Katsodi's own C++/Qt Quick desktop application: its own interface in the Katsodi design, the shared server through `/api/native/v1`; in progress.
> - [[docs/en/Features/Native Linux Client]] — the same client for Linux from the shared code: Secret Service, an in-window Qt WebEngine player, portal sharing, AppImage and Flatpak; in progress.
> - [[docs/en/Features/Native Android Client]] — the Kotlin/Jetpack Compose Android app: the same `/api/native/v1` API; milestones 1–2 — home, rooms and chat, members and invitations, room creation, search, friends and profiles; in progress.
> - [[docs/en/Features/Native API Server]] — a separate process serving `/api/native/v1`, so the app runs without the website.
> - [[docs/en/Features/Native Music Player]] — the app's music player: collections as playlists, its own queue, a bar and a full view.
> - [[docs/en/Features/Native Shared Browser]] — the app's shared browser: it runs on the room host's computer; the people they give access may control it.
> - [[docs/en/Features/Native Discord Activity]] — Discord status: the music playing and the room being watched in (a private one shows only "Private room"); can be turned off in settings.
> - [[docs/en/Features/Installable Web App]] — installing the site as an app (PWA) and the offline page.
> - [[docs/en/Features/Low Resource Mode]] — the shared low-resource setting.

> [!quote] 🎨 Interface and design
> - [[docs/en/Features/Platform UX]]
> - [[docs/en/Features/Responsive Shell]]
> - [[docs/en/Features/Collapsible Navigation]]
> - [[docs/en/Features/Quick Search]]
> - [[docs/en/Features/Settings]]
> - [[docs/en/Features/Themes]]
> - [[docs/en/Features/Localization]] — English, Russian and Polish; a language menu with flags.
> - [[docs/en/Features/Apple Emoji]] — iOS-style emoji on the website and in every app.
> - [[docs/en/Features/Search Visibility]] — robots.txt, sitemap, canonical links, link previews and structured data for the website.
> - [[docs/en/Features/Visual Redesign]]
> - [[docs/en/Features/Liner Aesthetics Redesign]]
> - [[docs/en/Features/Landing Page]]
> - [[docs/en/Features/Project Overview]] — standalone presentation, film with large pause control, motion, feature map and full footer across all pages.
> - [[docs/en/Features/Brand Pages]]
> - [[docs/en/Features/Page Loading Performance]]

> [!warning] ⚖️ Legal and publication
> - [[docs/en/Features/Legal Pages]]
> - [[docs/en/Features/Publication Content Cleanup]]

## 🔗 Related notes

- [[docs/en/Roadmap]]
- [[docs/en/Architecture]]
