---
title: "Reactions, readiness and the 3-2-1"
type: feature
status: implemented-awaiting-cloud-migration
created: 2026-12-23
updated: 2026-12-23
tags: [katsodi/feature, katsodi/rooms]
---
# Reactions, readiness and the 3-2-1

> English · [[docs/Features/Room Moments|Russian original]]

## Purpose
To make watching together feel like it: emoji fly over the video for everyone, you see who has it loaded, and the host starts it with a shared countdown.

## Users and roles
Every active member, guests included, can react and be ready. The owner and moderators start and cancel the countdown.

## User journeys
- Press an emoji under the video: it flies at once for you, and with your name for the others.
- Open a room: the player itself reports that the video has loaded. The counter shows, for example, 2 of 3.
- The host starts the 3-2-1: the room pauses, everyone counts together, then the video starts.

## Behavior
- Ten reactions, at most 15 in 10 seconds per person. They are not messages: they live for a minute.
- A new video starts readiness from nobody. Where a player cannot report loading, there is a manual button.
- The countdown lasts 4.5 seconds by the server's clock. It does not require everyone to be ready: the host decides.
- At zero the first client that asks starts the room, so the start does not depend on one device.

## Interface and states
A bar under the video, a layer over it (clicks go through to the player) and large countdown digits. Without migration 3700 there is no bar.

## Implementation
- Migration `20261223003700_room_moments.sql`; `src/lib/room-moments.ts`, `src/lib/server/moment-actions.ts`, `src/components/room-moments.tsx`.
- App API: `rooms/{id}/moments`, `reactions`, `ready`, `countdown`. The website gets an empty Realtime signal, "moment"; the apps poll every 2 seconds while the room is on screen.
- Desktop: `MomentsController`, `MomentsOverlay.qml` (on Windows a separate transparent window over the player), `MomentsBar.qml`. Android: `domain/Moments.kt`, `ui/room/MomentsBar.kt`.

## Data and access
`room_reactions`, `room_ready` and `room_countdowns` are closed by RLS; access only through functions for active members.

## Security and privacy
The Realtime signal carries no content. Only members of the room see who reacted and who is ready.

## Acceptance criteria
- Checked: database (PGlite) and API tests, logic tests in the apps; two real copies of the Windows app in the test room became ready by themselves, counted down and started playing.
- Not checked: the live Supabase, Android on a device, Linux.

## Limitations and next steps
- In the apps another person's reaction can appear up to 2 seconds late.
- On a phone the chat always keeps over a third of the screen: in the app everything above it scrolls by itself; on the website the reactions stay on one line and the readiness list does not lie over the chat.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Shared Playback]]
- [[docs/en/Features/Unified Room]]
- [[docs/en/Features/Player Test Launcher]]
