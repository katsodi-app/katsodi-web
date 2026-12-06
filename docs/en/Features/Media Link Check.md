---
title: "Media Link Check"
type: feature
status: implemented-unit-verified
created: 2026-12-04
updated: 2026-12-04
tags: [katsodi/feature, katsodi/player]
---
# Media Link Check

> English · [[docs/Features/Media Link Check|Russian original]]

## Purpose
While a member pastes a link into the room queue, Katsodi says what the source is, which official player it has, and what will actually be shared on the website, the desktop app and Android. Extends [[docs/en/Features/Room Queue]] and [[docs/en/Features/Content Providers]].

## Users and roles
Active members of an open room — the same people who may add to the queue. The check changes nothing: adding uses the existing queue action, and playing stays with owners and moderators (every member in music rooms). Permissions, RLS and migrations are unchanged.

## User scenarios
Paste a YouTube link into the queue field → "Checking the link…" → cover and title (the service's oEmbed), the type ("Video", "Live", "Playlist"…), "Official YouTube player" and three labels: "Website · Shared timeline", "Desktop · …", "Android · …" (the current client outlined) → "Add". The same for Vimeo, SoundCloud, VK Video, Spotify, Twitch, Kick, Google Drive, Rutube and OK.

## Behaviour rules
The registry `src/lib/media-support.ts` is the single answer for every client. The provider is decided only by the exact host of a validated https link (as `inspectSource` does), never by a name in the text. The player is only the provider's official embed; nothing is invented.

| Provider | Links | Website | Desktop | Android |
|---|---|---|---|---|
| YouTube | video, shorts, live | shared timeline (live: pause only) | same | same |
| YouTube | playlist | each on their own | each on their own | each on their own |
| Vimeo | video (player from Vimeo's oEmbed) | shared timeline | shared timeline | shared timeline |
| SoundCloud | track / set | shared timeline / each on their own | same | same |
| VK Video | video link (VK API) or Export code | shared timeline | shared timeline | shared timeline |
| Spotify | track / album, playlist, episode | each on their own | track: shared timeline, others: each on their own | same |
| Twitch | channel (live), past broadcast, clip | each on their own | shared timeline (live: pause only) | same |
| Kick, Google Drive, Rutube, OK | channel/recording, file, video | each on their own | shared timeline (live: pause only) | same |
| Netflix, HBO Max, Prime Video, Disney+, Crunchyroll | any | opens separately | own account in the service view, shared pause and seeking | opens separately |
| Public .mp4/.webm file | file | each on their own | does not play | does not play |
| Dailymotion | video | blocked: partner-only player | — | — |
| Any other public site, direct HLS/DASH link | page / stream | scanned: [[docs/en/Features/Media Scan]] | found player per person; HLS stream on the shared timeline | same |

States: `ready` (player known), `lookup` (the service's API gives the player on the server), `companion`, `blocked`, `unsupported` (a service page that is not a video), `unverified` (a site without a reviewed adapter, when the scan budget is spent), `invalid`, `unavailable` (the service gives no player now), `stream` (a clear direct HLS link: plays on the website and in the apps on the shared timeline) and `protected` (an encrypted or DRM stream). "Add" is offered for ready/lookup/companion/unverified/stream; a network failure does not block adding — the server checks the link itself.

## Interface and states
RU/EN, shared `media*` strings in `src/lib/i18n.ts` (the `network` and `native` sections; the apps get them through `npm run native:export`). Loading, a card with cover and title, type and status, client labels, limitations (live, each on their own, file, VK code). Blocked / not a video / unavailable — "Open on the site". Network — "Try again". Invalid link — a hint with no server request, "Add" disabled.

## Technical implementation
- `detectMedia` (registry, no network) — on top of the `src/lib/providers.ts` parsers and `knownPlayer`.
- `resolveMedia` (`src/lib/server/media-resolve.ts`): for `lookup`, the existing `resolvePlayer` (Vimeo/SoundCloud oEmbed, VK API); for `ready` and `lookup`, `mediaDetails` (official oEmbed); for other sites and streams, `scanSource` ([[docs/en/Features/Media Scan]]), at most 30 per room per minute.
- Website: server action `previewMedia`, component `src/components/media-preview.tsx` in the queue form `room-queue.tsx` (400 ms debounce).
- Apps: `POST /api/native/v1/rooms/<id>/resolve` `{ "url" }` → `{ media }`. Desktop: `RoomController::checkLink`/`linkCheck`, preview in `RoomScreen.qml`. Android: `RoomViewModel.checkLink`/`linkCheck`, `domain/LinkCheck.kt`, `ui/room/LinkCheckCard.kt` in the queue and the Services tab.

## Data and access
No new tables. The check is available only to an active member of an open room (`roomSource`); the link travels in the request body, not the query. Responses are `private, no-store`.

## Security and privacy
https without credentials, IPs, local names or unusual ports; look-alike hosts (`youtube.com.evil…`) are `unverified` with no player. No stream extraction, no bypassing DRM, sign-in, regions, ads or embed restrictions. For other sites the preview runs the bounded scan of [[docs/en/Features/Media Scan]] (members only, facts only, no page content or stream URL returned) — it is not a public proxy. API Anything is not used in the product: its catalogue only has YouTube metadata reads (`getVideo`, no player or embed permission), and the official oEmbed already gives titles. Nothing was learned or published to the shared catalogue.

## Acceptance criteria
`tests/unit/media-support.test.ts`: recognition and types, look-alike hosts, unsafe links rejected, normalisation, truthful per-client capabilities, companion, blocked/unsupported/unverified without an iframe, resolution through the provider API, no network for unknown sites, permissions (no token, non-member, member, extra fields). Desktop: `linkCheckReadsTheSharedRegistry` in `tst_core.cpp`. Android: `LinkCheckTest`.

## Limitations and next steps
Capabilities mirror the clients' current code: when a client's player changes, update the registry. Players found on other sites play on the website and in the apps, each person on their own; clear HLS streams play on the website and in the apps on the shared timeline, DASH is only recognised. Live checks with real accounts and services, browser e2e and manual app runs were not done in this task — see [[docs/en/Verification]].

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Room Queue]]
- [[docs/en/Features/Content Providers]]
- [[docs/en/Features/Shared Playback]]
- [[docs/en/Features/Streaming Services]]
- [[docs/en/Features/Generic Player Discovery]]
