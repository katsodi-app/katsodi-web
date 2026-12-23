---
title: "Guest access by link"
type: feature
status: implemented-awaiting-cloud-migration
created: 2026-12-23
updated: 2026-12-23
tags: [katsodi/feature, katsodi/rooms]
---
# Guest access by link

> English · [[docs/Features/Guest Access|Russian original]]

## Purpose
To invite someone to watch together without making them register.

## Users and roles
A guest is a person without an account, with a nickname. The owner and moderators decide whether guests may enter.

## User journeys
- Open a room link or an invitation on the website, type a nickname, enter.
- A host turns guest entry on or off in the room. Turning it off puts guests out at once.
- A guest can create an account later.

## Behavior
- By default private rooms admit guests (an invitation is needed) and public ones do not.
- A guest watches, writes text and stickers, reacts, marks readiness, reports and leaves.
- Not available: pictures, voice, demos, the queue, playback control, own rooms, friends and XP.
- Against spam: one message in 3 seconds and 8 a minute, up to 500 characters, no links; up to 30 guests a room.

## Interface and states
A nickname form on the room and invitation pages, a guest mark and a switch for hosts. When guest entry is not set up, the usual sign-in is offered.

## Implementation
- A guest is a Supabase anonymous user. Migration `20261223003900_guests.sql`; `src/lib/server/guest-actions.ts`, `guest-entry.ts`, `src/components/guest-entry.tsx`.
- "Allow anonymous sign-ins" has to be on in Supabase. The limit on anonymous sign-ins (30 an hour by default) is counted by the web server's IP, so it has to be raised.

## Data and access
`profiles.is_guest`, `rooms.guests_allowed`. The scheduler deletes a guest with their messages after a day when they are in no open room and wrote nothing, otherwise after 30 days.

## Security and privacy
Every other action goes through `private.verified_user()`, which refuses guests. A nickname cannot look like a @username.

## Acceptance criteria
- Checked: database and server action tests, e2e of the form.
- Not checked: anonymous sign-in on the live Supabase, where it is off.

## Limitations and next steps
- Website only: the apps need an account.
- There is no CAPTCHA; if bots come, Supabase can require one and the form would need it added.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Room Invitations]]
- [[docs/en/Features/Private Rooms and Invites]]
- [[docs/en/Features/Moderation]]
- [[docs/en/Backend Setup]]
