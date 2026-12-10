<div align="center">

<img src="./public/icons/icon-192.png" alt="Katsodi" width="88" />

# Katsodi

**Watch, listen and spend time together. Rooms for films, music and conversation with a shared player, voice, chat and screen demos — on the web, Windows, Linux and Android.**

[![Quality](https://img.shields.io/github/actions/workflow/status/katsodi-app/katsodi-web/ci.yml?branch=main&style=flat-square&label=quality&logo=githubactions&logoColor=white&labelColor=0d0d10)](https://github.com/katsodi-app/katsodi-web/actions/workflows/ci.yml)
[![Website](https://img.shields.io/badge/website-katsodi.watch-c6f36b?style=flat-square&labelColor=0d0d10)](https://katsodi.watch)
[![Platforms](https://img.shields.io/badge/platforms-Web%20·%20Windows%20·%20Linux%20·%20Android-2ec4b6?style=flat-square&labelColor=0d0d10)](#apps)
[![Next.js](https://img.shields.io/badge/Next.js-16-ffffff?style=flat-square&logo=nextdotjs&logoColor=white&labelColor=0d0d10)](#tech-stack)
[![Supabase](https://img.shields.io/badge/Supabase-Postgres%20·%20Auth-3ecf8e?style=flat-square&logo=supabase&logoColor=white&labelColor=0d0d10)](#tech-stack)
[![Discord](https://img.shields.io/badge/Discord-community-5865f2?style=flat-square&logo=discord&logoColor=white&labelColor=0d0d10)](https://discord.gg/hDpZq49wCU)
[![License](https://img.shields.io/badge/license-AGPL--3.0-534dff?style=flat-square&labelColor=0d0d10)](./LICENSE)

[Preview](#preview) • [Features](#features) • [Apps](#apps) • [Tech stack](#tech-stack) • [Architecture](#architecture) • [Getting started](#getting-started) • [Testing](#testing) • [Deployment](#deployment) • [Docs](#docs) • [License](#license)

<br/>

<img src="./.github/assets/overview.webp" alt="Katsodi overview page" width="100%" />

</div>

---

## Preview

<div align="center">
<table>
  <tr>
    <td align="center" width="50%"><img src="./.github/assets/home.webp" alt="Katsodi Home" /><br/><sub><b>Home</b></sub></td>
    <td align="center" width="50%"><img src="./.github/assets/rooms.webp" alt="Katsodi Shared rooms" /><br/><sub><b>Shared rooms</b></sub></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="./.github/assets/fandoms.webp" alt="Katsodi Fandoms" /><br/><sub><b>Fandoms</b></sub></td>
    <td align="center" width="50%"><img src="./.github/assets/music.webp" alt="Katsodi Music" /><br/><sub><b>Music</b></sub></td>
  </tr>
  <tr>
    <td align="center" colspan="2"><img src="./.github/assets/search.webp" alt="Katsodi quick search for блич" width="50%" /><br/><sub><b>Quick search (Ctrl K)</b></sub></td>
  </tr>
</table>
</div>

> [!NOTE]
> Katsodi plays films and music through the providers' own players (YouTube, VK Video, Twitch, Vimeo, SoundCloud, Spotify and others) and live screen sharing. It does not host or download anyone's films or music.

---

## Features

- **Rooms.** Public and private rooms with invitations, owner and moderator roles, a shared queue and rooms that tidy themselves away when nobody uses them.
- **Shared player.** Play, pause and seek reach everyone at once wherever the provider's player allows it; a link check tells in advance what will sync.
- **Voice and chat.** LiveKit voice with a microphone check, chat with stickers, pictures, spoilers and replies right next to the video.
- **Screen demos with annotations.** Show a tab, a window or a website to the room and draw on top: pen, arrows, boxes, text and stamps.
- **Shared browser.** An optional Hyperbeam browser the host can hand over to members.
- **Music.** The 150 most-streamed songs, weekly Spotify and YouTube charts, collections, a personal player and music rooms.
- **Fandoms.** 150 worlds of film, anime, games, books, music and sport with official links; members can suggest new ones.
- **People.** Profiles, friends, levels, achievements and time spent together; "For you" recommendations with consent.
- **Polish.** Russian and English, five themes plus System, an installable web app with an offline page, a low-resource mode, WCAG 2.1 AA checks.

---

## Apps

The website is also the server for the native apps: they call its versioned `/api/native/v1` API, so accounts, rooms and rules are the same everywhere. Accounts are created and passwords reset on the website; the apps link here for both.

| Platform | Repository | Get it |
| --- | --- | --- |
| Web | this repository | [katsodi.watch](https://katsodi.watch) |
| Windows | [katsodi-app/katsodi-desktop](https://github.com/katsodi-app/katsodi-desktop) | [Katsodi-Setup.exe](https://github.com/katsodi-app/katsodi-desktop/releases/latest) |
| Linux | [katsodi-app/katsodi-linux](https://github.com/katsodi-app/katsodi-linux) | [AppImage](https://github.com/katsodi-app/katsodi-linux/releases/latest) (beta) |
| Android | [katsodi-app/katsodi-mobile-android](https://github.com/katsodi-app/katsodi-mobile-android) | [Katsodi.apk](https://github.com/katsodi-app/katsodi-mobile-android/releases/latest) (beta) |

There is no iOS version yet.

---

## Tech stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16 (App Router, Turbopack), React 19, TypeScript 5 |
| Styling | Tailwind CSS 4 and hand-written CSS design tokens, Phosphor icons shared with the apps, local Manrope and Oswald fonts |
| Data and auth | Supabase: Postgres with row-level security, Auth (e-mail and password), Storage |
| Real time | LiveKit (voice and screen demos), polling with deltas for rooms and chat |
| Media | Provider SDKs (YouTube IFrame, Vimeo, SoundCloud Widget, VK, Twitch), hls.js, Hyperbeam |
| Forms and validation | Zod 4, React Hook Form, Radix Tabs |
| Images | sharp (posters, avatars, chat pictures) |
| Tests | Vitest and PGlite (unit and database), Playwright with axe-core (end to end and accessibility) |
| Hosting | Vercel, GitHub Actions |

---

## Architecture

```
katsodi-web/
├── src/
│   ├── app/                   # Routes: pages, API routes, the native API (api/native/v1)
│   ├── components/            # React components: shell, rooms, player, chat, music, overview
│   ├── lib/                   # Domain logic: rooms, playback, providers, music, search, i18n
│   │   ├── server/            # Server-only: Supabase access, room actions, voice, demos
│   │   └── supabase/          # Clients and the request-scoped actor
│   ├── content/legal/         # Terms, privacy, cookies, about (RU and EN)
│   ├── data/                  # Fandom catalogue, music charts, editorial data
│   ├── instrumentation-client.ts  # Client set-up before hydration
│   └── proxy.ts               # Routing guards, session refresh, real 404s
├── supabase/
│   ├── migrations/            # Postgres schema, RLS policies and functions
│   ├── seed/                  # Catalogue seed data
│   └── tests/                 # SQL checks
├── native-api/                # The native API as a standalone server (port 8787)
├── public/                    # Images, fonts, icons, the service worker
├── scripts/                   # Voice worker, music charts, asset and docs tools
├── tests/
│   ├── unit/                  # Vitest
│   └── e2e/                   # Playwright
├── docs/                      # Product, architecture and feature notes (Obsidian vault)
└── next.config.ts             # Security headers and the Content Security Policy
```

---

## Getting started

### Requirements

- **Node.js** `22` (`20.9+` works)
- **pnpm** `12.16.1` (or run it through `npm exec`, below)
- Optional: a **Supabase** project and a **LiveKit** project for accounts, shared rooms and voice

### Setup

```bash
# Clone
git clone https://github.com/katsodi-app/katsodi-web.git
cd katsodi-web

# Install dependencies
npm exec --yes --package=pnpm@12.16.1 -- pnpm install

# Environment (optional: without it you get the local prototype)
cp .env.example .env.local
```

### Running in development

```bash
# The website on http://127.0.0.1:3000
pnpm dev

# Voice and demo housekeeping (needs VOICE_WORKER_SECRET), in a second terminal
pnpm voice:worker

# The native API alone on http://127.0.0.1:8787, for the desktop and Android apps
pnpm native:api
```

Without environment variables the site runs as a local prototype: catalogue, local rooms and drafts work, and everything that needs the server says so honestly.

### Environment

| Variable | Needed for |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Accounts and shared rooms |
| `SUPABASE_SERVICE_ROLE_KEY` | Server tasks: room lifecycle, music charts (server only) |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `VOICE_ENABLED` | Voice and screen demos |
| `VOICE_WORKER_SECRET`, `ROOMS_LIFECYCLE_SECRET` | The scheduled workers |
| `HYPERBEAM_API_KEY` | The shared browser (hidden without it) |
| `YOUTUBE_API_KEY`, `SPOTIFY_CLIENT_ID`, `SOUNDCLOUD_CLIENT_ID`, `VK_ACCESS_TOKEN` | Playlist imports and provider lookups |

See [`.env.example`](./.env.example) for the full list. Apply the database with the migrations in `supabase/migrations` (see [`supabase/README.md`](./supabase/README.md)).

---

## Testing

```bash
# Lint, types, unit tests and the docs check
pnpm lint && pnpm typecheck && pnpm unit && pnpm docs:check

# Production build
pnpm build

# End-to-end and accessibility tests (desktop and mobile Chrome)
pnpm exec playwright install chromium
pnpm e2e
```

CI runs all of them on every push. End-to-end tests run against the production build (`next start`), the same way the site is served.

---

## Deployment

The site is deployed on **Vercel** from `main`. Set the environment variables above in the project, point the Supabase Site URL at your domain, and schedule `POST /api/internal/voice-worker` every 30 seconds and `POST /api/internal/rooms-lifecycle` with their secrets. The weekly music chart refresh runs in GitHub Actions once its secrets are set.

---

## Docs

The `docs/` folder is an [Obsidian](https://obsidian.md) vault: open the repository root as a vault.

- [Home](./docs/Home.md): the index of every note
- [Architecture](./docs/en/Architecture.md), [Data Model](./docs/en/Data%20Model.md), [Security and Privacy](./docs/en/Security%20and%20Privacy.md)
- [Development Setup](./docs/en/Development%20Setup.md), [Backend Setup](./docs/en/Backend%20Setup.md), [Deployment](./docs/en/Deployment.md)
- [Features](./docs/en/Features): one note per feature

---

## Contributing

Ideas, bug reports and pull requests are welcome in [Issues](https://github.com/katsodi-app/katsodi-web/issues); see [CONTRIBUTING.md](./CONTRIBUTING.md), and report security problems privately as [SECURITY.md](./SECURITY.md) describes. New user-facing text goes into both locales in `src/lib/i18n.ts`. Run the checks above before opening a pull request. Join the community on [Discord](https://discord.gg/hDpZq49wCU) or [Telegram](https://t.me/katsodi).

---

## License

**The code is released under the [GNU AGPL-3.0](./LICENSE) with the additional terms in [NOTICE](./NOTICE):** keep the author attribution "Based on Katsodi by Veracept" in the interface and the sources, mark a modified version as different from the original, and do not use the Katsodi name or logo. A modified version you distribute or run for others as a website must be open under the same licence.

- **Covered:** the source code, scripts, tests and documentation.
- **Not covered:** posters, covers, photographs and other images in `public/images`, music and fandom data in `src/data`, and the fonts in `public/fonts`. They belong to their owners; the sources are listed on [katsodi.watch/credits](https://katsodi.watch/credits).

<!-- Obsidian vault index: [[docs/Home]] -->
