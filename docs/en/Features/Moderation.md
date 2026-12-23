---
title: "Reports and moderation"
type: feature
status: implemented-awaiting-cloud-migration
created: 2026-11-01
updated: 2026-12-23
tags: [katsodi/feature]
---
# Reports and moderation

> English · [[docs/Features/Moderation|Russian original]]

## Purpose
To give people a way to report, and the administrator a way to look into it and act.

## Users and roles
Members of a room report, guests included; a public room or a person can be reported from outside too. Only the administrator decides ([[docs/en/Features/Admin and Fandom Requests]]).

## User journeys
- "Report" at a message, in a room or on a profile: a reason and an optional note.
- `/moderation`: your own reports and whether each is decided.
- Administrator's panel → reports: dismiss, delete the message or close the room, suspend the account for a time or for good, lift a suspension.

## Behavior
- At most 10 reports an hour; a second open report about the same thing is not created.
- One decision answers every open report about the same thing.
- A suspended account cannot act, leaves its rooms, and rooms it owns close. An administrator cannot be suspended.
- Messages from people you blocked are folded.

## Interface and states
A report window on the website, Windows, Linux and Android; the queue, suspensions and log in the panel; a notice to the suspended person with the reason and term.

## Implementation
- Migration `20261223003800_reports_moderation.sql`; `src/lib/reports.ts`, `src/lib/server/report-actions.ts`, `moderation.ts`, `src/components/report-button.tsx`, `admin-reports.tsx`.
- App API: `POST /api/native/v1/reports`.

## Data and access
`reports`, `account_suspensions` and `moderation_log` are closed by RLS. The reported words are copied into the report, because messages and rooms disappear.

## Security and privacy
Only the administrator sees what reports contain. The reported person is not told who reported them. Every measure stays in the log.

## Acceptance criteria
- Checked: database tests (access, limits, decisions), lint and types; the report window in the Windows app.
- Not checked: the live Supabase, Android on a device.

## Limitations and next steps
- Reports and the log are not deleted automatically; a retention period has to be chosen.
- There is no built-in appeal form, only email.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Architecture]]
- [[docs/en/Features/Room Chat]]
- [[docs/en/Features/Guest Access]]
- [[docs/en/Security and Privacy]]
