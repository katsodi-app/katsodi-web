---
title: "Events and notifications"
type: feature
status: implemented-awaiting-cloud-migration
created: 2026-12-23
updated: 2026-12-23
tags: [katsodi/feature, katsodi/events]
---
# Events and notifications

> English · [[docs/Features/Events and Notifications|Russian original]]

## Purpose
To agree on watching in advance and not forget it.

## Users and roles
Signed-in people with a confirmed email plan, answer "I'm coming" and get reminders. Everyone sees public events. Guests cannot use this.

## User journeys
- Events → plan one: a title, a time, video or music, optionally a link and a fandom; for everyone or by link only.
- "I'm coming": a reminder 15 minutes before, then a notice when the room opens.
- The host opens the event's room; the others enter from the event or the notice.
- Settings: turn on push notifications in this browser.

## Behavior
- The start is 5 minutes to 90 days ahead; at most 10 new events an hour.
- The room can be opened from 30 minutes before the start until 3 hours after it.
- People who are coming are told when it moves or is cancelled. Friends' room invitations appear in the notices too.

## Interface and states
`/events`, `/events/new`, the event's page, the bell and `/notifications`, and push in Settings. Without the migration or the keys the site says the feature is unavailable.

## Implementation
- Migration `20261223004000_events_notifications.sql`; `src/lib/server/events.ts`, `event-actions.ts`, `web-push.ts` (RFC 8291 encryption and VAPID without a third-party library), `push-dispatch.ts`.
- `/api/internal/rooms-lifecycle` sends them: a scheduler has to call it every 30–60 seconds.
- `npm run push:keys` makes the keys: `WEB_PUSH_PUBLIC_KEY`, `WEB_PUSH_PRIVATE_KEY`, optionally `WEB_PUSH_SUBJECT`.
- The Windows and Android apps read `me/notifications` once a minute and show a card or a system notification.

## Data and access
`room_events`, `event_attendees`, `notifications` and `push_subscriptions` are closed by RLS. Events and notices are deleted after 30 days. A person has at most 10 browsers.

## Security and privacy
An event by link is not listed: its address is the secret. Push text is encrypted for the recipient's browser; the browser's push service sees only that something was sent.

## Acceptance criteria
- Checked: database, API and dispatch tests, the encryption; e2e of the event and notice pages with a WCAG check.
- Not checked: push delivery to a real browser, the live Supabase, the Android notification on a device.

## Limitations and next steps
- Planning and answering "I'm coming" are on the website only; the apps show reminders.
- A closed app gets no reminders: FCM and APNs are not connected.
- On iPhone push works only for the site added to the Home Screen.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Friend Room Invitations]]
- [[docs/en/Features/Installable Web App]]
- [[docs/en/Backend Setup]]
