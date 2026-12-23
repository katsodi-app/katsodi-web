---
title: "Player test launcher"
type: feature
status: development-only
created: 2026-12-17
updated: 2026-12-17
tags: [katsodi/feature, katsodi/player, katsodi/native]
---
# Player test launcher

> English · [[docs/Features/Player Test Launcher|Russian original]]

## Purpose
Check on one computer that a source's player works and that everyone in the room is at the same time ([[docs/en/Features/Shared Playback]]). For tests only: it is in no release or installer, publishes nothing and never talks to the production server.

## Users and roles
A developer. The test room has made-up people: `host` owns it, everyone else is a member. Any password is accepted.

## User scenarios
- Windows: double-click `desktop/tools/player-test.cmd`.
- Windows or Linux, with a link of your own: `node desktop/tools/player-test.mjs https://vimeo.com/22439234 --guests 2`.
- Windows and Linux (WSL) in one room: add `--linux 1`. Build Linux inside WSL with `KATSODI_BUILD_ROOT=~/katsodi-build desktop/tools/native.sh build linux-dev`; another folder: `--linux-build`.
- Android in the same room: while the test runs, `./gradlew installDebug -Pkatsodi.apiOrigin=http://10.0.2.2:8790` in `android/`, sign in as `android1@test.invalid` with any password, then open `katsodi://room/20000000-0000-4000-8000-000000000001`.

## Rules
The host's window and the members' windows open. Every two seconds the console says where each one is and how far from the host. A new link and Enter changes the source; Enter alone, or closing the host's window, ends everything. `--play` starts the video by itself, `--sound` turns the sound on, `--seconds N` ends after N seconds, `--build` builds the app first.

## Interface and states
The ordinary development build. The test people have their own settings and single-instance lock, so the installed Katsodi is not touched.

## Implementation
- `desktop/tools/player-test.mjs` is the launcher; `player-test-tunnel.py` carries connections from WSL, which has a loopback of its own.
- `web/native-api/test-room.mjs` is the in-memory room on `127.0.0.1:8790`. The player page and the link resolver are the website's code from the working copy, so changes show without publishing. Port 8791 serves the same page over https (VK does not play on http) with a certificate made for one run by `openssl`.
- `desktop/src/app/TestSession.h`: sign-in, the position log and the host's actions from the `KATSODI_TEST_*` variables, all inside `if constexpr (build::development)`.

## Data and access
Only the process's memory and a temporary folder of logs, removed at the end.

## Security and privacy
The server listens on loopback only. Certificate checking is off in the test copies alone. A release build does not read the `KATSODI_TEST_*` variables.

## Acceptance criteria
Every copy gets to "plays", and its difference from the host stays within a fraction of a second.

## Limits and next steps
- An age question (Rutube, Twitch) is the viewer's own to answer.
- Linux in WSL draws on the CPU: the shared GPU does not pass video frames on.
- Players that need H.264/AAC play on Linux only with a Qt WebEngine built with codecs (`tools/build-qtwebengine.sh`); results per service are in [[docs/en/Features/Native Linux Client]].
- TikTok refuses for a while after many starts.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Shared Playback]]
- [[docs/en/Features/Native Desktop Client]]
- [[docs/en/Features/Room Moments]]
