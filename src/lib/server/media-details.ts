import { readOembedDetails, type MediaDetails } from "../media";
import { inspectSource, youtubeVideoId } from "../providers";
import { spotifyTrackDetails } from "./spotify-embed";
import { knownOembed } from "./oembed-providers";
import { tiktokVideoPage } from "./tiktok-link";
import { publicPlayerPage } from "./public-player-request";
import { soundcloudTrackDuration } from "./soundcloud-page";
import { youtubeInfo } from "./youtube-music";

const cache = new Map<
  string,
  { until: number; details: MediaDetails | null }
>();
const pending = new Map<string, Promise<MediaDetails | null>>();

/**
 * Title, author, cover and (where offered) duration for a room source, from
 * the provider's official oEmbed endpoint only. Uses the same pinned public
 * fetcher as player discovery. Cached 10 minutes (1 minute for misses).
 */
/** YouTube's 4:3 pictures (hqdefault, sddefault) as mqdefault, the 16:9 one without black bars. */
export function unboxedThumbnail(url: string | null | undefined): string | null {
  if (!url) return url ?? null;
  return url.replace(/^(https:\/\/i\d?\.ytimg\.com\/vi(?:_webp)?\/[A-Za-z0-9_-]{11}\/)(?:hq|sd|)default(\.jpg|\.webp)(?:\?.*)?$/, "$1mqdefault$2");
}

export async function mediaDetails(url: string): Promise<MediaDetails | null> {
  // A Spotify track: its widget names the artists (Spotify's oEmbed does not).
  // Playlists and albums likewise get their cover and owner from the widget.
  // Shared links carry ?si=… (tracking): only the id counts.
  const spotify = inspectSource(url)?.url.match(
    /^https:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|playlist|album)\/([A-Za-z0-9]{22})\/?(?:[?#].*)?$/,
  );
  if (spotify) {
    const details = await spotifyTrackDetails(
      spotify[2],
      spotify[1] as "track" | "playlist" | "album",
    );
    if (details) return details;
  }
  // TikTok's oEmbed answers for its video page link only: a short share link
  // or an embed link is read as that page first.
  const tiktok = inspectSource(url)?.provider.id === "tiktok";
  const official = knownOembed(
    tiktok ? ((await tiktokVideoPage(url)) ?? url) : url,
  );
  if (!official) return null;
  const key = official.request;
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.details;
  const underway = pending.get(key);
  if (underway) return underway;
  const lookup = (async () => {
    try {
      const document = await publicPlayerPage(
        official.request,
        Date.now() + 8000,
        0,
        "json",
      );
      const details = readOembedDetails(
        JSON.parse(document.body),
        official.provider.name,
      );
      // SoundCloud's oEmbed has no length: a track page's data has it.
      if (
        details &&
        !details.duration &&
        official.provider.name === "SoundCloud" &&
        /^https:\/\/(?:www\.|m\.)?soundcloud\.com\/[^/?#]+\/[^/?#]+\/?$/.test(url) &&
        !/^https:\/\/[^/]+\/[^/]+\/(?:sets|tracks|likes|reposts|albums)\/?$/.test(url)
      )
        details.duration = await soundcloudTrackDuration(url);
      // YouTube's oEmbed has no length either.
      const video = official.provider.name === "YouTube" ? youtubeVideoId(new URL(url)) : null;
      // Its picture (hqdefault) is 4:3 with black bars: the song's square art
      // or the clip's 16:9 frame instead, else mqdefault (16:9, no bars).
      if (details && video) {
        const info = await youtubeInfo(video);
        if (!details.duration && info.seconds) details.duration = info.seconds;
        details.thumbnail = info.cover || unboxedThumbnail(details.thumbnail);
      }
      // A label's auto-made channel ("Artist - Topic") is the artist.
      if (details?.author && video) details.author = details.author.replace(/\s+-\s+Topic$/, "");
      return details;
    } catch {
      return null;
    }
  })();
  pending.set(key, lookup);
  try {
    const details = await lookup;
    if (cache.size >= 2000) cache.delete(cache.keys().next().value!);
    cache.set(key, {
      until: Date.now() + (details ? 600000 : 60000),
      details,
    });
    return details;
  } finally {
    pending.delete(key);
  }
}
