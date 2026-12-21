---
title: "Music Rooms"
type: feature
status: implemented-awaiting-cloud-migration
created: 2026-11-08
updated: 2026-12-11
tags: [katsodi/feature, katsodi/rooms, katsodi/music]
---

# Music Rooms

> English · [[docs/Features/Music Rooms|Russian original]]

## Why
A room is created as video or music, and the two now behave differently. A music room is a shared track queue that every member listens to and switches, and it lasts a long time.

## Users and roles
- Any member of a music room: imports a playlist or track, switches tracks, pauses and seeks.
- Owner and moderators: additionally "Mix playlists".
- Video rooms are unchanged: only hosts change the source and playback.

## User scenarios
1. Paste a Spotify, YouTube or SoundCloud playlist or track link into "Playlist or track link" → Import: the tracks are queued in order ("Added to the queue: N of M").
2. Play next, or ▶ on a queued track — any member; when a track ends, the next one starts.
3. Mix playlists — members' tracks alternate, one from each person in turn, keeping each playlist's own order.
4. In a video room, a playlist or music-track link (in the queue or as the new source) shows "Create a music room" — the form opens with Music selected and, once created, the playlist is already queued — or "Add here anyway".

## Behaviour rules
- Synchronization depends on player capabilities. Spotify and a SoundCloud set added as one widget play independently; individually imported SoundCloud tracks support the shared timeline.
- Room responses include the full queue: up to 300 tracks for music and 50 for video. Before contacting an import API, the server checks active membership and an open music room; the database checks permissions again when inserting tracks.
- Creating a room from the suggestion resolves the playlist first: lookup errors appear on the creation form without creating a room. If the room exists but inserting its tracks fails, it shows a message asking the member to retry in Queue.
- Public links only, through official APIs. YouTube playlists require `YOUTUBE_API_KEY`. The Spotify adapter uses app credentials and the legacy playlist endpoint; current playlist access requires user OAuth plus ownership/collaboration and is not activated by keys alone. See [[docs/en/Features/Music Activation]]. Single tracks do not require import keys.
- Public SoundCloud sets import individual tracks through its official client-credentials API, using `SOUNDCLOUD_CLIENT_ID` and `SOUNDCLOUD_CLIENT_SECRET`. Without credentials, import explains that it is unavailable; the ordinary queue field can still add a set as one official widget. Single tracks need no API key.
- A music room's queue holds up to 300 tracks (video: 50); what does not fit is not added, and the message shows it.
- Spotify tracks play in Spotify's official player (a 30-second preview without a Spotify sign-in — Spotify's limit).
- 2026-12-20, links: any text with a link in it can be pasted ("Listen on SoundCloud … https://on.soundcloud.com/…"); only the link is taken (server, desktop and Android alike). Short links (on.soundcloud.com, spotify.link) are expanded on the server, to the services' own addresses only; music.youtube.com, m.soundcloud, shorts, youtu.be and `spotify:` addresses become the usual ones; tracking parameters (si, utm_*) are dropped. A YouTube Music album (`/browse/MPREb…`) becomes its `OLAK5uy…` playlist. Without `YOUTUBE_API_KEY` public YouTube playlists and albums are read from their page (up to 100 tracks; in the EU the consent "reject all" cookie `SOCS=CAI` is sent).
- 2026-12-20, Spotify: adding a Spotify link asks "How should Spotify tracks play?" — "From Spotify" (sign in to your own Spotify account; the password goes only into Spotify's page) or "Find on YouTube". It asks again until "Don't ask again" is ticked; Settings changes the choice ("Spotify tracks": ask / from Spotify / find on YouTube), kept on the device. "Find on YouTube": POST `/api/native/v1/rooms/:id/queue/match` {url, from} answers 6 tracks a call (title, artists and length from Spotify's widget; YouTube's results page is searched; a result counts when the title and the length ±15 s match, without cover/live/nightcore unless the original is one); tracks not found stay Spotify links. Then POST `…/queue` {urls} queues the list in one call (`add_room_queue_many`). The versions found are the best search result, not an official mapping.
- 2026-12-20, Spotify as a list: by default (setting "Spotify tracks" — "Find on YouTube Music") only the track list comes from Spotify — title, artists, length; with Spotify Web API keys every track of a playlist up to 300, without keys the first 100 from the widget page. Each track is looked up in the YouTube Music catalogue: the Songs shelf for "artist + title" first; when that is not sure, Videos and the ordinary YouTube search, then the title alone. A candidate counts only when the artist, the title (without feat., remaster, clip labels) and the length (up to 20 s apart) agree; another version — live, remix, cover, sped up and the like that the track title does not name — never counts. The official YouTube player plays it, in sync for everyone. Spotify's player on other sites plays 30 s without Premium, so "From Spotify" stays a choice for Premium; the Spotify sign-in is used by the player even when the choice was made once without "Don't ask again". Checked on live data: the album After Hours 14 of 14, a playlist 18 of its first 18, a track with ?si= found. Related: [[docs/en/Features/Native Android Client]].
- Spotify sign-in: desktop — accounts.spotify.com in the helper's service mode (the same kept Katsodi/accounts profile as subscriptions); players get `--keep 1` for Spotify only when "From Spotify" is chosen. Android — a WebView with Spotify's page; clearing the player keeps Spotify's cookies only. "Sign out of services" in desktop Settings removes this sign-in too. Whether whole tracks play after it is Spotify's decision; not tested live.
- Progress: desktop — a bar in "Add music" with "N of M" (YouTube matching, then the tracks' details loading) and the time left; Android — a turning ring with the share done, a bar under it, "About … left" and "N of M".
- 2026-12-21, search by name: in "Add music" a track name can be typed — the apps (desktop and Android) search YouTube Music and SoundCloud (`GET /api/native/v1/music/search?q=`, signed-in only; results interleaved, each with its cover, artist, length and the source's mark) and add the chosen track to the queue. SoundCloud is searched through its official API when keys are set, else through its public search page. A link in the field works as before.
- 2026-12-21, lengths: the server finds the length of YouTube and SoundCloud tracks (YouTube through the YouTube Music player, SoundCloud through the track page), so every track in the list shows MM:SS. A SoundCloud link by id (`api.soundcloud.com/tracks/<id>`) gets its title and cover.
- 2026-12-21, next track: the player page reports the end of a track even when the provider says nothing (the position held at the end for 2.5 s), and the queue moves on.
- Lifetime: never marked inactive; deleted only when nobody has opened it for 10 days (video rooms: 10/30 minutes, [[docs/en/Features/Room Lifecycle]]).
- 2026-12-21, a player like the music apps: shuffle and repeat-track at the sides, larger Previous, Pause and Next in the middle. Previous past the first 3 s starts the track over; otherwise it plays the queue's previous track for oneself, or a host's earlier room track (queued again and played). Shuffle picks a random queued track for Next and for a track's end. A track's end is handled once, so a slowly loading next track no longer skips tracks; a SoundCloud pause at the very end counts as the end. YouTube covers are square album art or a 16:9 frame without black bars; a music room card shows the playing track's cover.

## Interface and states
Queue tab: the import field (music rooms only), "Video or music link", Mix playlists (hosts, with more than one queued track), Play next, and a hint about the music-room rules. Errors: missing API key, private or missing playlist, empty playlist, full queue, too fast.

Lyrics (2026-12-11): on the website under a music room's player, in the desktop app and on Android in the full player. Everywhere the same bar, as in Liner: Lines or Word by word (the sung line lights up word by word), Find the lyrics again, the offset − 0.0 s + in 0.5 s steps (plus shows the words later; each track keeps its own offset while the window is open) and Wrong lyrics, a search on LRCLIB. On the website the lines follow the synced player's position; when it cannot be read the text shows without the light. States: looking, none found, instrumental, untimed text.

A music room in the desktop app (2026-12-19) looks like a playlist of the Music section ([[docs/en/Features/Native Music Player]]): the cover, a large title and one line "artists · tracks · length", then the row Play all, mix, bookmark, search, Add to queue, More, the tracks in one panel and the player. The chat is small by default, on the right of the header: its bottom edge drags up and down and the whole header grows with it (double-click: the default height). A button in the chat's header moves it to the full-height column on the right (about a quarter of the window) and back; the cross hides it, and the Chat button in the row brings it back. The choice and the height stay on the device (`Prefs.musicChat`, `Prefs.musicChatHeight`). Joining and the bookmark are in the row too; a narrow window keeps the old layout with the chat under the player.


Update 2026-12-21. Desktop: five compact rows in view at 100 % scale, clicking a track keeps the list where it was scrolled, a small spinner on the loading track and in the player bar. The room's art is the playing track's cover, without one four random covers of the room's tracks, drawn again every 15 minutes; clicking it opens nothing and switches between the covers and the people. Android: the same switch, the playing track's cover in the bar, a loading ring, search by name, and the system media player (notification and lock screen: title, artist, cover, pause, next track — hosts, or in "everyone their own"). Import texts are neutral ("Adding the tracks", "Ready: N of M").

## Technical implementation
- Migration `20261108002200_music_rooms.sql`: `private.can_switch_track` (hosts, or any member of a music room) in `set_room_source` and `set_room_playback`; `add_room_queue_many` (up to 300, in order, once per 10 s per person); `mix_room_queue` (round robin by who added); `run_room_lifecycle` with the 10-day rule for music.
- Migration `20261207003200_mix_queue_order.sql` (after 2200): Mix takes one time per call, so the order holds on a busy server. Without it mixing still works, but under load neighbouring tracks could occasionally swap.
- `src/lib/music-links.ts` — link recognition (shared by browser and server); `src/lib/server/playlist-import.ts` — reads playlists through the APIs; `importToQueue` / `mixQueue` in `room-actions.ts`; `spotifyEmbed` in `providers.ts`.
- `room-queue.tsx`, `room-source-form.tsx`, `music-suggestion.tsx`; the create form accepts `?format=music&import=`.
- Lyrics: `GET /api/lyrics` (signed-in only; the same `findLyrics` as `/api/native/v1/lyrics`), `room-lyrics.tsx` under `RoomPlayer`; `SyncedPlayer` gives the position (`clock`). `GET /api/rooms/[id]/media?url=` also describes a track from the room's queue, so in "everyone their own" Now playing and the lyrics are about one's own track. Desktop: `RoomNowPlaying.qml`, `Room.reloadLyrics()`; Android: `FullPlayer.kt`.

## Data and access
No new tables. The server sends YouTube/Spotify/SoundCloud only the playlist link, no user data ([[docs/en/Features/Legal Pages]] updated: music-room lifetime and import requests).

## Security and privacy
Permissions are checked in the database (security definer); https links only; the Spotify token stays on the server; keys never reach the browser.

## Acceptance criteria
- `tests/unit/music-room-actions.test.ts` and `room-snapshot-queue.test.ts`: reject before contacting providers, return all 300 tracks, retain the 50-item video limit, and report failures before and after creation without creating another room.
- e2e: select track 300 and show the failed-import message in Russian and English while keeping import available.
- `tests/unit/music-rooms-database.test.ts` (6): member switching and playback in music, refused in video; ordered import, music only, 300 limit, bad links; 50 limit for video; mixing and refusal for members; 10 days versus 30 minutes.
- `tests/unit/music-import.test.ts` (8): link recognition, Spotify embed, YouTube paging, Spotify token and paging, 300 cap, missing key, empty/private playlist.
- e2e `chat-design.spec.ts`: member import and switching, host mixing, the music-room suggestion in a video room.

## Limits and next steps
- Apply migration 22 and (optionally) add the API keys — steps in [[docs/en/Acceptance Checklist]].
- Private playlists (signing in to Spotify/YouTube) are not supported — the owner's decision.
- Current Spotify playlist support needs a permitted user OAuth flow and an updated adapter, beyond server app credentials. Existing mock tests are not live provider acceptance; the official references and activation steps are in [[docs/en/Features/Music Activation]].

## Related notes
- [[docs/en/Home]]
- [[docs/en/Features/Room Queue]]
- [[docs/en/Features/Room Lifecycle]]
