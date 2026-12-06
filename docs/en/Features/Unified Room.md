---
title: "Unified Room"
type: feature
status: implemented
created: 2026-12-06
updated: 2026-12-06
tags: [katsodi/feature, katsodi/rooms, katsodi/ui]
---
# One room on the website, Windows and Android

> English · [[docs/Features/Unified Room|Russian original]]

## Why
The same room looks and works the same on every device. The Windows app's room is the reference.

## Users and roles
Room members. Any member may queue links; starting media and running the shared browser or room website stay with hosts, as before. Roles and access checks are unchanged.

## User scenarios
- Stage tabs in one order: **Player · Services · Screen sharing · Browser · Search**.
- Player: the queue sits under the player, with a link check and an info button on each queued item. A link the player cannot show offers "Screen sharing" and "Shared browser", with the link filled in.
- Services: pick a service, add a link, and you are back on Player.
- Browser: where hosting is not possible (website without Hyperbeam, phones) the tab stays with an explanation and the "Open on each device" card (the room website, see [[docs/en/Features/Room Website]]).
- Search: YouTube and Rutube videos; a click adds one to the queue. Below the results, "Search elsewhere" opens VK Video, Yandex Video and a web search in the external browser; a link found there can be pasted into the queue (VK needs a sign-in and the search engines show bot checks, so they are not searched inside the app).
- Volume: a prominent button in the player corner for every player type that exposes volume; the level is remembered on the device.
- Full screen: on Windows, "Hide the bars" leaves only the shared browser picture; on phones, screen sharing and the shared browser open full screen, with the voice strip at the top.
- Chat: avatars, reply and copy text, and a resizable width (website and Windows).
- Voice is a strip above the chat; a prominent People button opens the list with avatars, names, roles and a "Hide bot messages" switch.

## Behaviour rules
Shared player sync is the same on all three platforms: every device, hosts included, follows the server timeline. A drift above 0.75 s seeks to the expected position plus a learned lead; 0.2–0.75 s nudges the speed (±10%) where the player supports it. A buffering stall is not a seek and does not pull the room back; a host publishes only their own seek, or a play or pause the room does not have yet. A play or pause by a member without control is undone at once.

Unsupported, protected and blocked links get an honest explanation; no restriction is bypassed. Sync is only claimed where it is real.

## Interface and states
One icon set (Phosphor) everywhere. Screen sharing and the browser show no black borders. Strings live in both locales of `src/lib/i18n.ts`; the apps read the generated `strings.json`.

## Technical implementation
Website: `src/components/network-rooms.tsx`, `room.css`. Windows: `RoomScreen.qml`, `LinkCheckView.qml`, `RoomSearchPanel.qml`. Android: `ui/room/*` (`RoomSearchPane.kt`, `ChatPanel.kt`, `VideoStage.kt`).

## Data and access
Replies need the migration `20261205003000_message_replies.sql` (`room_messages.reply_to`); until it is applied, Reply is not offered. "Hide bot messages" is stored locally on the device.

## Security and privacy
Only official embeds and authorised players. The room website opens sandboxed or in a new tab.

## Acceptance criteria
Every tab and feature exists on all three platforms, in Russian and English; lint, typecheck, unit, docs:check, build, e2e and the app builds and tests pass.

## Limits and next steps
Shared-browser fps needs re-measuring on a quiet machine. Phone screen sharing: H.264, long side up to 1920, 15 or 30 fps with frame rate preferred. Checks are in [[docs/en/Verification]].

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Room Player]]
- [[docs/en/Features/Room Queue]]
- [[docs/en/Features/Shared Browser]]
- [[docs/en/Features/Room Chat]]
