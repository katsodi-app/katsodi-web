# Katsodi: audit report (2026-11-30)

> Result of the audit described in [[CODE_AUDIT_SPEC]]. Project rules: [[AGENTS]].

## Summary

| # | Severity | Area | Finding | Status |
|---|---|---|---|---|
| 1 | Medium | Native desktop (QML) | Names, titles and links from other people were shown with Qt's automatic rich-text detection | **Fixed** |
| 2 | High (dependency) | Website server | `sharp` 0.34.5 has advisories in libvips / libheif / librsvg; uploads were parsed before their format was checked | **Fixed** (signature check + `sharp` 0.35.6) |
| 3 | Low | Website server | An empty link field could start a "window demo" from the website, which cannot show a window | **Fixed** |
| 5 | High (dependency) | Website server | `zod` 3.25.76: memory exhaustion on oversized constrained collections (GHSA-mrhx-c7xc-m3w5), patched only in zod 4.6.6 | **Fixed** (zod 4.6.7) |
| 4 | Low | Database | A window demo posts no chat message, so it no longer passes the chat's 1-second throttle | Accepted (see below) |

No critical issues found. Every table has row-level security; every `security definer` function sets `search_path`; internal routes compare secrets in constant time and fail closed; website mutations check `Origin`; native routes require a bearer token; server fetches of outside pages go through the guarded fetcher (public addresses only, no redirects or limited ones, size and time caps); Electron windows are sandboxed with context isolation; the desktop token is in Windows Credential Manager; local servers bind to 127.0.0.1; no secrets are tracked in git (`discord-bot/.env` is ignored).

## Findings

### 1. Rich text from other people in the desktop app — fixed

A QML `Text` without `textFormat` uses `Text.AutoText`: if the string *looks* like markup it is rendered as styled text, which supports `<img src="http://…">` (fetched over the network) and `<font>`/`<a>`.
- **Scenario:** someone names a room, their profile or a YouTube video `<img src=http://attacker/x.png>`. Every desktop viewer of the room list loads that address, leaking their IP and when they are online, and the name can impersonate other UI.
- **Fix:** all 276 `Text` elements without an explicit format now use `Text.PlainText`. The chat lines that need markup already escape every character from other people (`RoomScreen.escaped`) and keep `StyledText`. Translation strings contain no markup or entities, so nothing visible changes. The app builds (`npm run native:build`, QML compiled ahead of time).

### 2. `sharp` / libvips advisories — fixed

`npm audit` reports `sharp <= 0.35.5` (GHSA-f88m-g3jw-g9cj, GHSA-rgj7-g3m4-5g8c, GHSA-wq5f-xc86-pv6w). The site uses 0.34.5 for chat images and profile media. `metadata()` was called before the format check, so any format libvips knows (HEIF, SVG, TIFF…) had its header parsed.
- **Fix now:** `src/lib/server/image-signature.ts` recognises JPEG, PNG and WebP by their first bytes; uploads of anything else are refused before sharp sees them (stored media must be WebP). Unit test: `tests/unit/image-signature.test.ts`.
- **Upgrade:** `sharp` 0.35.6 in the site (lockfile still carries the linux-x64 build Vercel uses) and in `discord-bot` (`npm audit`: 0 vulnerabilities there). Unit tests and `npm run build` pass with it.

### 3. Window demo from an empty link — fixed

`requestDemo` treated a missing/empty `url` as a window demo. The website never sends one, but the server action is callable directly, and such a demo cannot be shown from a browser. A window demo now needs `window=1`, which only the native route sets for `{ "url": null }`.

### 4. Window demos and throttling — accepted

Link demos post the link through `send_room_message` (1 message per second). Window demos post nothing. Requests are still bounded: one demo per room at a time (`demo_current`: a pending request blocks for 10 minutes, a live one while it beats), and only members can ask. No change.

### 5. `zod` advisory — fixed

`pnpm audit --prod` reported GHSA-mrhx-c7xc-m3w5 for `zod < 4.6.6` (the site was on 3.25.76; no 3.x fix exists). Migrated to zod 4.6.7 and `@hookform/resolvers` 5.9.2 (3.x read `ZodError.errors`, which zod 4 no longer has, so the create-room form would have thrown on invalid input). zod 4's `.uuid()` accepts only RFC 9562 versions and would have refused bot accounts (`md5(...)::uuid`), so every `z.string().uuid()` is now `z.guid()`, which matches what zod 3 accepted (test: `tests/unit/uuid-contract.test.ts`). Form errors show translated text, so zod 4's new default messages never reach users. `pnpm audit --prod`: no known vulnerabilities.

## Checks

- `npm run lint`, `npm run typecheck`: pass.
- `npm run unit`: pass (79 files, 476 tests).
- `npm run docs:check`: pass.
- `npm run native:build`: pass.
- `npm run build`: pass (with `sharp` 0.35.6 and zod 4).
- Not run: `npm run e2e`, native unit tests (`native:test`).
