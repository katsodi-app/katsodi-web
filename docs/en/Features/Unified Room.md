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
Shared player sync is the same on all three platforms: every device, hosts included, follows the server timeline, and a gap of a few seconds is fine. Watching together does not need frame accuracy, and every seek makes a player buffer: chasing a small gap made players stutter in place.

- More than 3 s off while the room plays (1 s while paused): a seek to the expected position plus a learned lead. Seeks are at least 8 s apart; each one in a row that did not bring the player within 3 s doubles the wait (up to 60 s).
- 1–3 s: the speed is nudged (±10%) where the player supports it; otherwise the gap stays.
- A host publishes a play or pause the room does not have yet, and a seek that leaves the room's position. A jump to where the room already is (the device's own catch-up seek finishing late) is not published, so devices no longer pull each other back and forth.
- For 2.5 s the app's own changes are not read as the person's, except a play or pause after the player had reached the state it was asked for: that is the person's own, even right after a catch-up seek, so a host's pause is never lost.
- A buffering stall is not a seek and does not pull the room back.
- A play, pause or seek by a member without control is undone at once; a member's own Play button works only while the room has no shared timeline.
- A player still loading after 10 s offers "Load again" and "Contact support" (the contact page).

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
