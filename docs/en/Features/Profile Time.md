---
title: "Time on profiles and with friends"
type: feature
status: implemented
created: 2026-12-03
updated: 2026-12-03
tags: [katsodi/feature, katsodi/profile, katsodi/friends]
---

# Time on profiles and with friends

> English · [[docs/Features/Profile Time|Russian original]]

## Purpose
A profile tells how someone spends time in Katsodi: hours in rooms, what they watch most, which sites, and which friends they watched with the most.

## Users and roles
- The owner sees everything, including friends with time together.
- A friend or someone sharing an active room sees hours, fandoms and sites (the profile's own access rules) and the time spent with them personally.

## User scenarios
1. “Time in rooms” on a profile: “12 h in rooms”, “3 h watched with others”, and for a friend “together with you”.
2. “Favourite sites”: up to six hosts with their time.
3. No fandoms chosen: “Watches most”, from time in rooms.
4. On your own profile and the friends page each friend shows “N h together”, sorted by it.

## Behaviour rules
- A minute in a room counts through the presence ping at most once per 50 seconds (`room_presence_ping`, migration 1500).
- Time with a friend: each counted minute adds 30 seconds per friend also present in the last 90 seconds. Both ping, so a shared minute adds 60 seconds.
- Time with friends counts from migration 2900 on; the past is not estimated.
- Format: minutes under an hour, one decimal under 10 hours, whole hours after.

## Interface and states
Website `/profile/[username]`, `/friends`; desktop profile and friends. Without the migration the time block is hidden and friends show no time.

## Technical implementation
- SQL: `friend_time`, `profile_stats(user)`, `my_friend_time()`, `private.url_host`.
- Server: `loadProfileStats`, `loadFriendTime`, `loadFriendsWithTime` in `src/lib/server/public-profile.ts`; the native API adds `stats` and `together` to profiles and `seconds` to friends.
- The apps count time through the room occupancy ping they already send (`/rooms/{id}/occupancy`), which now also calls `room_presence_ping`.

## Data and access
`friend_time` cannot be read directly; `my_friend_time()` returns only the caller's pairs, and only with current friends. `profile_stats` checks `private.can_read_profile`.

## Security and privacy
The Privacy Policy (version 0.5) names minutes per room and time with friends, and who sees them. The list of visited rooms is never shown to other people.

## Acceptance criteria
- A minute two friends share adds the same time for both; nothing for non-friends.
- A profile without access returns no stats.
- Without migration 2900 profiles and friends work as before.

## Limits and next steps
- Time counts only while a client sends the presence ping; nothing is estimated afterwards.

## Related notes
- [[docs/en/Features/Recommendations]]
- [[docs/en/Features/Friends]]
- [[docs/en/Features/Progression]]
- [[docs/en/Home]]
