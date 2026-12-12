---
title: "Music Room Mode"
type: feature
status: implemented-awaiting-cloud-migration
created: 2026-12-10
updated: 2026-12-11
tags: [katsodi/feature, katsodi/rooms, katsodi/music]
---

# Music Room Mode

> English · [[docs/Features/Music Room Mode|Russian original]]

## Why
Some people want to listen together; others want a shared queue and chat while each listens to their own track. The mode is chosen when a [[docs/en/Features/Music Rooms|music room]] is created.

## Users and roles
- The owner chooses the mode when creating the room. The choice is required, and nothing is selected at first.
- The owner and moderators switch it in the room at any time.
- In "everyone their own" any member plays tracks for themselves, whatever their role.
- Since 2026-12-11 (migration 3500) the owner and moderators decide whether members add tracks: the "Members add and play tracks" switch (on by default). Off, only they add and switch tracks; in "everyone their own" members still play any queued track for themselves.

## User scenarios
- **Shared player** (`synced`): as before. Everyone hears the same track at the same moment, and any member switches tracks.
- **Everyone their own** (`own`): the queue is shared, but a track's ▶ plays it only for that person. The next track comes from the queue and music stops after the last one; "Next" wraps around.

## Behaviour rules
- Rooms created before the migration or by older apps stay `synced`.
- Video rooms are always `synced` and show no choice.
- In `own` the room's shared player is not used: nothing is published or followed, and the shared source form is hidden.
- Changing the mode or the queue switch never touches the queue: the tracks stay.
- Video rooms are not affected: members add links, hosts switch.

## Interface and states
- Creation: a "How music plays" block with two options. Until one is chosen the create button is disabled and a hint shows.
- In the room the owner and moderators see a "Music in the room" switch.
- In `own` the track playing for you is highlighted in the queue, with "Playing for you" under the player.
- Under the mode switch: "Members add and play tracks". When it is off, members see no add or import fields, only a line saying who adds tracks.

## Technical implementation
- Migration `20261210003400_music_room_mode.sql`: the `rooms.music_mode` column, `create_room` with `p_music_mode`, `set_room_music_mode`, and the `rooms_signal` trigger now fires on mode changes.
- Website: `MusicModePicker` (creation), `MusicModeSetting` and `useOwnTrack` (`components/music-mode.tsx`), `personal` on `SyncedPlayer`, `own` on `RoomQueue`.
- Your own track is kept on the device: `localStorage` `katsodi.ownTrack.<room>`.
- App API: `musicMode` in `POST /api/native/v1/rooms`, and `POST /api/native/v1/rooms/{id}/music-mode`.
- The apps read `room.music_mode` from the room snapshot (missing means `synced`). In `own` their player neither follows the shared timeline nor publishes anything; your own track is resolved through `POST rooms/{id}/resolve` (the `player` route only knows the shared source).
- Android: `RoomPlayback` (personal mode), `OwnMusic` and `MusicMode` in `domain`, your track in DataStore (`ownTracks`), the switch in `MusicRoom.kt`, the choice in `CreateRoomScreen`.
- Windows/Linux: `RoomController` (`ownMusic`, `playItem`, `playNext`, `setMusicMode`), `PlayerController`, QSettings `ownTracks/<room>`, `MusicRoomHero.qml` and `CreateRoomDialog.qml`.
- Migration `20261211003500_music_queue_open.sql`: `rooms.members_queue` (default `true`), `private.can_add_queue` in `add_room_queue` and `add_room_queue_many`, `private.can_switch_track` follows the setting, `set_room_members_queue` (owners and moderators of an open music room only), and `rooms_signal` fires on it too. Website: `MembersQueueSetting`, `membersQueue` on `RoomQueue`; apps: `POST /api/native/v1/rooms/{id}/members-queue` `{ open }`, `canAddQueue` in `RoomController` (Windows/Linux) and `RoomSnapshot` (Android).
- The mode's strings are shared by the website and the apps (`musicModeCopy` in `web/src/lib/i18n.ts`, `native` section).

## Data and access
Only active owners and moderators of an open music room change the mode (checked in SQL). Your own track is never sent to the server.

## Security and privacy
No rights are widened: the queue and its rules are unchanged, and personal listening is not visible to others.

## Acceptance criteria
- A music room cannot be created without choosing a mode.
- A member without a role in `own` plays a track for themselves, and nothing changes for others.
- A moderator switches the mode and the room refreshes for everyone.
- Before the migration "everyone their own" gives a clear error, and the shared mode still works.
- A moderator turns "Members add and play tracks" off: a member can no longer add or switch tracks (the server answers `forbidden`) and the queued tracks stay; turning it on restores everything.

## Limits and next steps
- Migration 3400 must be applied in Supabase.
- Migration 3500 must be applied; before it the website hides the switch and the apps say the setting is not enabled yet.
- With the shared player the Windows/Linux and Android apps still let only hosts switch tracks, as before.
- The apps (Android, Windows/Linux) support both modes and are tested.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Music Rooms]]
- [[docs/en/Features/Music Player]]
