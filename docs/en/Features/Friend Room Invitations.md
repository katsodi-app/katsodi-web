---
title: "Invite a friend to a room"
type: feature
status: code-ready-awaiting-migration
created: 2026-12-18
updated: 2026-12-18
tags: [katsodi/feature, katsodi/native, katsodi/backend]
---
# Invite a friend to a room

> English · [[docs/Features/Friend Room Invitations|Russian original]]

## Purpose
Invite a friend to a room with one button, without a link. The friend sees the invitation on screen at once and in a system notification. Invite links ([[docs/en/Features/Room Invitations]]) stay for people who are not friends.

## Users and roles
A signed-in room member invites their friends ([[docs/en/Features/Friends]]). In a public room any member can invite; in a private one, the owner and moderators.

## User scenarios
- A member opens Members in the room and presses Invite next to a friend in the Invite friends block. The button then shows Invited and the time left.
- The friend gets a card at the top right, "host is calling you", with a three-minute bar and Not now and Join, and the system shows a notification. Join opens the room and joins it.

## Rules
- An invitation lasts 3 minutes, then the card leaves by itself. The time follows the server's clock, so a wrong clock on the friend's computer does not change it.
- Inviting the same friend to the same room again extends the invitation instead of adding a second one. At most once in 20 seconds and 20 invitations in 10 minutes.
- No inviting someone who is not a friend, is blocked either way, or was removed from the room. A private room adds the friend as a member on Join.
- The notification shows once per invitation. With several waiting, the card shows "+N".

## Interface and states
- Sender: a block in the members panel, up to 30 friends, errors "Wait a little", "This friend can't be invited", "The room has ended".
- Receiver: on Windows the card is a small window of its own above the player (the player is a separate window there); on Linux it is part of the scene. The tray icon is there only while an invitation is open.

## Technical implementation
- Migration `web/supabase/migrations/20261218003600_friend_room_invites.sql`: table `room_friend_invites` and functions `invite_friend_to_room`, `my_room_invites`, `answer_room_invite`.
- API: `POST /api/native/v1/rooms/{id}/invite-friend`, `GET /api/native/v1/me/invitations`, `POST /api/native/v1/me/invitations/{id}`.
- Desktop: `desktop/src/presentation/InviteController` polls every 8 seconds, `qml/screens/FriendInvitePanel.qml`, `qml/shell/InviteToast.qml`, the notification: on Windows a tray icon (`Qt.labs.platform`, `qml/Main.qml`), on Linux `org.freedesktop.Notifications` over D-Bus (`InviteController::notifyDesktop`), since Qt's tray icon needs Qt Widgets there.
- Android: `data/people/RoomInvitesManager.kt` polls every 8 seconds on screen and every 20 seconds in the background while the app runs; `domain/RoomInvites.kt` counts the time by the server's clock. The friends list is in the members panel (`ui/room/FriendInvites.kt`), the card over every screen (`ui/shell/AppShell.kt`), the notification in the `room-invitations` channel; POST_NOTIFICATIONS is asked after sign-in (Android 13+). Join in a public room opens it and joins.
- The test room `web/native-api/test-room.mjs` does the same; all test people are friends there.

## Data and access
Stored: the room, who invited whom, when it was made, ends and was answered. The table is closed by RLS; access only through functions for signed-in users.

## Security and privacy
The friend sees only the inviter's name and the room's name. People who blocked each other don't see each other and can't invite. The rate limit stops invitation spam.

## Acceptance criteria
- Checked: database tests (PGlite), `tst_core` (3 minutes, server clock, a single notification), a live run in the test room — the card and tray icon at the friend's, none at the sender's.
- Not checked: the system notification by eye, Linux as a whole.

## Limits and next steps
- Until the migration is applied on the production Supabase, the API answers "unavailable" and the block is hidden.
- Desktop (Windows and Linux) and Android. On the website invitations arrive as notices (the bell and push). Android has no push: a closed app gets no invitations.
- Polling every 8 seconds: the card can appear up to 8 seconds late.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Friends]]
- [[docs/en/Features/Room Invitations]]
- [[docs/en/Features/Private Rooms and Invites]]
- [[docs/en/Features/Events and Notifications]]
