---
title: "Media Scan"
type: feature
status: implemented-unit-verified
created: 2026-12-04
updated: 2026-12-05
tags: [katsodi/feature, katsodi/player]
---
# Media Scan

> English · [[docs/Features/Media Scan|Russian original]]

## Purpose
A universal answer to "is there a video or music player behind this link, and what is it?" for any public site Katsodi has no reviewed adapter for, and for direct HLS/DASH stream links. It powers the "add to room" preview ([[docs/en/Features/Media Link Check]]) and the website room player's discovery ([[docs/en/Features/Generic Player Discovery]]). It describes; it never extracts, unlocks or re-hosts anything.

## Users and roles
Active members of an open room, through the preview (website server action, `POST /api/native/v1/rooms/<id>/resolve` for the apps). The website room player uses the same scanner when an unreviewed link plays. Roles, RLS and migrations are unchanged.

## User scenarios
- A page with its own player (hls.js, Video.js, Able Player …) → "The <site> page with its own player", on the website and in both apps, each person on their own, with what was found: libraries, video/audio elements, formats, subtitles, ads.
- A page that embeds a provider's player (Brightcove, Wistia, JW Player, Mux, Cloudflare Stream, PeerTube, TED, Wikimedia Commons …) → "Player found on the page: <host>", the provider's own iframe.
- A direct `.m3u8`/`.mpd` link → "Stream": HLS/DASH, on demand / live / live with rewind, duration, qualities, highest resolution, subtitles, audio tracks, HDR, ad markers, and protection. A clear HLS stream can be added and plays on the website and in the desktop and Android apps on the shared timeline (live: play and pause only). DASH is recognised, not played. AES-128/SAMPLE-AES and DRM streams are "protected".
- A bot challenge, a refusal (401/403/429), a page that forbids framing, a page without a player in its HTML, a missing stream (404) → said as such; nothing is offered for the queue.

## Behaviour rules
| What was found | Status | Website | Apps | Queue |
|---|---|---|---|---|
| Provider player declared by the page (oEmbed, JSON-LD, `og:video`, `twitter:player`, data attributes, iframe) whose page allows framing | `ready` + `discoveredPlayer` | that iframe, each on their own | the same iframe in the player page (sandboxed), each on their own | yes |
| Native `<video>`/`<audio>` or a player library on a page that allows framing | `ready` + `originalPage` | the site's own page, each on their own | the same page (sandboxed), each on their own | yes |
| Clear HLS link | `stream` (+ `livePauseOnly` when live) | Katsodi's stream page (hls.js), shared timeline | the player page's `<video>`, shared timeline | yes |
| Clear DASH link | `unsupported` + `streamNoPlayer` | — | — | no |
| Encrypted / DRM stream | `protected` + `encrypted` / `drm` | — | — | no |
| Bot challenge / refusal / framing forbidden | `blocked` + `botProtection` / `accessDenied` / `embedBlocked` | — | — | no |
| No player in the HTML | `unsupported` + `noPlayerFound` | — | — | no |
| Unreachable / timeout / not HTML | `unavailable` | — | — | no |

A found player is never called "official" and never claims a shared timeline: Katsodi cannot drive a third-party page's player. Only a stream the room itself links to, read by the server as clear, plays in sync.

## Interface and states
RU/EN strings `mediaStatusStream`, `mediaStatusProtected`, `mediaStatusDiscovered`, `mediaStatusSourcePage`, `mediaLimit{Stream,Encrypted,Drm,Bot,Denied,Frame,Original,Discovered,NoPlayer}` and `mediaScan*` in `src/lib/i18n.ts` (`network` and `native`). The preview shows an "On the page" / "Stream" row of short facts under the client labels; desktop (`RoomScreen.qml`) and Android (`LinkCheckCard`) show the same facts.

## Technical implementation
- `src/lib/stream-manifest.ts` — pure HLS/DASH analysers: master/media playlists, renditions, codecs, `RESOLUTION`/`height`, `ENDLIST`/`PLAYLIST-TYPE`/`type="dynamic"`, `EXT-X-KEY`/`EXT-X-SESSION-KEY` methods and `KEYFORMAT`, `ContentProtection` system ids (Widevine, PlayReady, FairPlay, ClearKey), byte ranges, discontinuities, SCTE-35/CUE markers, periods, duration.
- `src/lib/server/page-player-inventory.ts` — player fingerprints (about 30 video and audio players: hls.js, dash.js, Shaka, Video.js, Plyr, JW Player, Bitmovin, Brightcove, Able Player, MediaElement, Flowplayer, Clappr, Playerjs, THEOplayer, Kaltura, Wistia, Vidstack, Mux, Media Chrome, Cloudflare Stream, Fluid, Radiant, Akamai AMP, PeerTube, Howler, wavesurfer, jPlayer, APlayer, SoundManager 2, Amplitude, Podlove) from script/stylesheet URLs, inline code, classes, custom elements and attributes; formats from `<source>`, types, metadata and inline configs; ad, captcha, consent and tracker frames are excluded. Official embeds are built only from documented attributes: Brightcove `data-account/data-player/data-embed/data-video-id`, Wistia `wistia_async_<id>`, JW Player cloud script, `<mux-player playback-id>` (not signed), `<stream src>`, `<lite-youtube>`, `<lite-vimeo>`.
- `src/lib/server/page-player-parser.ts` — adds the inventory, AudioObject JSON-LD, `<audio>` and `<meta http-equiv="refresh">` redirects to the existing signals.
- `src/lib/server/media-scan.ts` — `scanSource(url)`: a manifest link reads the manifest and, for an HLS master, only the first rendition's playlist (two requests); an extensionless link answered with an HLS/DASH type is read as a stream; any other page goes through `genericPlayer` with a report. Cache 5 min (found) / 30 s, four scans at once. `resolvePlayer` uses it for unreviewed sites.
- `src/lib/server/media-resolve.ts` — turns the scan into the shared answer (`fromScan`); at most 30 scans per room per minute, then the preview answers without one.
- Playback on the website (2026-12-05, hls.js 1.7.4, Apache-2.0, light build — no subtitles, alternate audio or EME/DRM): the stream page `/embed/stream` (`src/lib/server/stream-player-page.ts`, routes under `src/app/embed/stream`; hls.js is served from this origin with a licence banner). The room frames it with `sandbox="allow-scripts"` and no `allow-same-origin` — an opaque origin: no Katsodi cookies, storage or DOM; control is postMessage, and only the parent's commands are accepted. Its own policy in `next.config.ts` (the last block replaces the site-wide one): `script-src 'self'`, `connect-src https:`, `media-src blob: https:`, `frame-ancestors 'self'`, `Referrer-Policy: no-referrer`; the site's own `connect-src` is unchanged and its `frame-src` only gains `'self'`. The page loads only an https `.m3u8` link without credentials, sends no cookies, and stops with "protected" at the first key request (AES-128/SAMPLE-AES). The server gives the website the stream as a `stream` `PlayerResolution` (`scanManifest`) for clear HLS only; `syncSource` now knows `stream`, so the shared timeline (`updatePlayback`, the room snapshot) works for the apps too. The `stream` adapter in `src/lib/player-adapters.ts`, `SyncedPlayer` and `StreamPlayer` (without a timeline).
- Playback in the apps (2026-12-05): `GET /api/native/v1/rooms/<id>/player` also returns `stream` — `playableStream()` gives `{src, format: "hls", live}` only for the room's own link whose manifest (and first rendition) the server read with no encryption or DRM; nothing is taken from a page. The provider-only player page (`src/lib/server/native-player-page.ts`) gained two kinds: `page` (a found player in an iframe sandboxed with `allow-scripts allow-same-origin allow-presentation allow-popups`, no top navigation; play/pause/seek do nothing) and `stream` (a `<video>` with the engine's native HLS — WebView2/Edge on the desktop, Chromium WebView on Android; no new dependency). Its CSP is `frame-src https:` and `media-src https:`: the page holds no Katsodi data. The desktop (`syncSource` → `stream`, `RoomController::allowedEmbed`/`allowedStream`, the helper's kind list) and Android (`Text.syncSource`, `Embeds.found`/`stream`/`plan`, `PlayerHost.KINDS`) accept only https, no credentials in the URL, and only what the server marked as found.
- `public-player-request.ts` — a `manifest` mode (512 KiB, manifest types), `PublicPageError.detail` (`challenge` from `cf-mitigated`, `notFound`, `type`) and an honest `User-Agent: Katsodi-LinkCheck (https://katsodi.watch)`.

## Data and access
No new tables. Only an active member of an open room can trigger a scan; the link travels in the body. The response is facts only: no stream, rendition, key or file URL leaves the server (`MediaScan` has no URLs; tests check it).

## Security and privacy
Same transport as discovery: https, public addresses only, pinned DNS, no cookies/credentials/Referer, size and time limits, at most six documents. No script runs; no server browser. Bot challenges, sign-in, paywalls, regions, ads and frame policies are reported and respected, never bypassed; Scrapling's stealth and challenge-solving modes are not used. Keys, licences and segments are never requested; DRM probing is not used as evidence. Pages' own players stay on their own origin with their UI and ads.

## Acceptance criteria
`tests/unit/media-scan.test.ts` (HLS/DASH analysis, encryption and DRM, page inventory, official embeds from attributes, ad frames, meta refresh, manifest probing with two requests at most, manifest-type fallback, challenge/notFound/frame refusals, cache, unsafe links), `tests/unit/media-support.test.ts` (status mapping, stream recognition, no URLs in the scan), desktop `linkCheckReadsTheSharedRegistry`, Android `LinkCheckTest`, e2e "members queue links" (protected stream facts, Add disabled). Live run on 2026-12-04 over 36 links: [[docs/en/Verification]].

## Limitations and next steps
HTML only: players that appear only after scripts run, a click or a sign-in are not seen (MDN, plyr.io's bundled player name). DASH plays nowhere (dash.js/ExoPlayer would be a new dependency to approve). A stream whose CDN refuses some clients (checks Referer, or on the website allows no CORS for hls.js requests) fails: "provider" in the apps, "The stream does not play" on the website. Hosts that refuse unidentified clients or are unreachable (archive.org timed out) answer "unavailable". Found players are per person on every client.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Media Link Check]]
- [[docs/en/Features/Generic Player Discovery]]
- [[docs/en/Features/Room Queue]]
- [[docs/en/Features/Content Providers]]
