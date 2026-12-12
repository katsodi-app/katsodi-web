---
title: "Home screen feed (Windows/Linux and Android)"
type: feature
status: implemented
created: 2026-12-12
updated: 2026-12-12
tags: [katsodi/feature, katsodi/desktop, katsodi/music]
---
# Home screen feed (Windows/Linux and Android)

> English · [[docs/Features/Home Feed|Russian original]]

## Why
The app's home screen ended with its shelves. The feed carries on: something to watch, to hear, and more people to find, without leaving home.

## Users and roles
Everyone, guests included. Room picks for signed-in people follow their account history ([[docs/en/Features/Recommendations]]).

## User scenarios
- Scroll past the shelves into room, track and fandom cards, mixed; the feed loads 12 more at a time.
- A track's ▶ is "Listen in a room" (as in Music); the card itself opens Music on the track's collection.
- A fandom card opens its page; the star adds it to My fandoms.

## Behaviour rules
- Order: room, track, fandom, track; a kind that runs out is skipped. Each thing once.
- Rooms: the "For you" picks after the first ten (those are on the shelf), then open rooms the shelves don't show.
- Tracks: Trending, Popular, then the services' charts and Spotify Top 150, in turns; a link never repeats.
- Fandoms: from the categories of the fandoms the person follows, leaving out those followed and the first twenty (on the category shelf); with none followed, from every category.
- The home filters (rooms, music, fandoms) keep only their kind in the feed.
- Real data only: the line under a card is the reason it is in the feed.

## Interface and states
A full-width grid with columns from 340 px. Every card has the same shape and height (112 px), like the quick tiles: the picture on the left, the name, a second line and the reason on the right. A track shows ▶ on hover, a fandom a star. At the end, "Show more" (for the keyboard) and "That's all for now". An empty feed is hidden.

## Technical implementation
- `desktop/qml/screens/HomeScreen.qml`: the `feed` property, `feedShown`, loading on `contentY`; a `Flow` grid.
- `desktop/qml/screens/FeedCard.qml`: a track or fandom card.
- `MusicController::feedTracks` takes every collection in turns; `RoomListModel::reloadForYou` asks for 24 rooms (10 before).
- Android: shelves in the manner of a music app's home: "For you" (with reasons), "Open now", collection covers ("Your music"), "Trending" and "Popular" as square covers; `ui/screens/HomeFeed.kt`, `HomeScreen.kt`. A collection cover opens Music on it (`ShellViewModel.pendingMusicShelf`), a track cover is "Listen in a room".
- `homeFeed*` strings in `web/src/lib/i18n.ts` (`native` section).

## Data and access
No new server requests: the feed is built from the `/recommendations`, `/rooms`, `/music` answers and the fandom catalogue already loaded.

## Security and privacy
Nothing new is collected or sent.

## Acceptance criteria
- A feed shows under the shelves; scrolling down adds cards, and "That's all for now" ends it.
- A track's ▶ puts it in a room; a fandom card opens the fandom.
- The Music filter leaves only tracks in the feed.

## Limits and next steps
- Tracks are not personalised: the server has no listening history.
- The website has no feed.

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Recommendations]]
- [[docs/en/Features/Native Desktop Client]]
- [[docs/en/Features/Music Discovery]]
