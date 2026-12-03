---
title: "Room recommendations “For you”"
type: feature
status: implemented
created: 2026-12-03
updated: 2026-12-03
tags: [katsodi/feature, katsodi/rooms, katsodi/privacy]
---

# Room recommendations “For you”

> English · [[docs/Features/Recommendations|Russian original]]

## Purpose
With many open rooms, “For you” lifts the ones a person is likely to enjoy: the same fandom, the same site, friends inside, or simply busy right now. Every card says why it is there.

## Users and roles
- Guest: live, new and same-language rooms; with consent, also what they opened on this device.
- Signed-in user: also their account history (time per fandom, site and format, followed fandoms) and friends who are in a room now.

## User scenarios
1. Rooms shows “For you” above the catalogue (website and desktop).
2. Each room carries a reason: “You often watch Naruto”, “Friends here: 2”, “Here now: 12”, “New room”.
3. Ticking “Personalized recommendations” on the cookie banner starts remembering opened rooms and fandom pages on the device.
4. Turning personalization off (cookie preferences) erases the record at once.

## Behaviour rules
One algorithm for every client, `src/lib/recommend.ts`. Each signal is 0..1, weight in brackets:
- fandom (0.28): time in that fandom's rooms, or following it;
- friends in the room now (0.20);
- live (0.12): people in the room, logarithmic;
- fandom category (0.10), source site (0.08), video/music format (0.06);
- the room name is in the interface language (0.06);
- fresh (0.05): created in the last 72 hours;
- familiar (0.05): the person spent time there before.

Plus a daily variation of up to 0.02 so the list moves from day to day. A diverse top is then picked: each further room of the same fandom costs −0.12, of the same site −0.04. The shown reason is the largest contributing signal (language is never the reason). Own, closed and private rooms are never offered.

Account history halves every 14 days over 90 days. The device record decays the same way; a room visit counts once a day as five minutes, a fandom page half as much.

## Interface and states
- Website: a “For you” block above the `/network` filters, hidden while searching or filtering by format; ranked after hydration, when language and cookie are known.
- Desktop: a horizontal row of cards on the rooms screen, the reason in place of the fandom line.
- Empty answer or error: the block is hidden and the catalogue works as before.

## Technical implementation
- `src/lib/recommend.ts` — signals, weights, diversity, reasons.
- `src/lib/taste.ts` — the `katsodi_taste` cookie: parsing, decay, limits (12 fandoms, 8 sites, 24 rooms, under 4 KB), written only with consent.
- `src/lib/server/recommendations.ts` — `recommendation_signals` and `public_room_live`; each part is empty without migration 2900.
- `/api/native/v1/recommendations`: GET (`locale`, `limit`) and POST (`{ locale, limit, taste }`) for the apps.
- Desktop `RoomListModel::reloadForYou` uses the account history.

## Data and access
Migration `20261203002900_time_and_recommendations.sql`: `recommendation_signals()` returns only the caller's own data (guests are refused); `public_room_live()` returns only head counts of open public rooms, no names.

## Security and privacy
- `katsodi_taste` is optional: set only after consent on the banner (consent version 2 asks everyone again) and deleted when withdrawn.
- It holds room and fandom ids, site hosts and counts only. The server uses it for one answer and never stores it.
- The record is checked for shape and size; a malformed one is dropped whole.
- The Cookie Policy and the Privacy Policy describe the cookie and the use of time in rooms.

## Acceptance criteria
- Without consent no cookie appears; withdrawing deletes it.
- A guest without history gets live, new and same-language rooms.
- A room of a favourite fandom ranks higher and is labelled with the reason.
- Three rooms of one fandom do not fill the top when others exist.
- The answer works without migration 2900.

## Limits and next steps
- Desktop does not send a device record yet, only the account history.
- Time with friends counts from migration 2900; other time from progression (1500).

## Related notes
- [[docs/en/Features/Profile Time]]
- [[docs/en/Features/Legal Pages]]
- [[docs/en/Features/Progression]]
- [[docs/en/Home]]
