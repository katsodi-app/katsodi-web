import {
  embedCodeSource,
  frameEmbed,
  inspectSource,
  mediaFilePath,
  providers,
  spotifyEmbed,
  streamingService,
  tiktokEmbed,
  tiktokHosts,
  tiktokShortLink,
  twitchEmbed,
  vkEmbed,
  vkHosts,
  vkVideoId,
  youtubeVideoId,
} from "./providers";
import { knownPlayer } from "./player";
import { retiredParserSource } from "./player-recipes";
import { manifestPath, type StreamInfo } from "./stream-manifest";

/**
 * One truthful answer to "can Katsodi play this link, and how?", shared by
 * the website, the desktop app and the Android app (they get it from the
 * server: /api/native/v1/rooms/<id>/resolve and the website's server action).
 *
 * It only describes what is implemented today. The provider is decided by
 * the exact host of a validated https URL (never by a name in the input),
 * the embed is the provider's own official player, and the per-client
 * capabilities mirror each client's actual player code:
 * - website: src/components/room-player.tsx + src/lib/player-adapters.ts
 * - desktop: desktop/ PlayerController (helper page and frame helper)
 * - Android: android/ Embeds.plan / PlayerHost
 * Nothing here fetches anything; the server adds lookups (VK API, oEmbed).
 */

export type Client = "web" | "desktop" | "android";
export const clients: readonly Client[] = ["web", "desktop", "android"];

export type MediaType =
  | "video"
  | "live"
  | "clip"
  | "playlist"
  | "track"
  | "album"
  | "episode"
  | "file"
  | "title";

/** What a client does with this link once it is the room's source. */
export type ClientSupport = {
  /** The provider's own player shows inside Katsodi on this client. */
  embed: boolean;
  /** Play and pause follow the room's shared timeline. */
  playPause: boolean;
  /** Seeking follows the shared timeline (false for live streams). */
  seek: boolean;
  /** Everyone stays on one timeline (play/pause, and seek where offered). */
  sync: boolean;
  /** Plays only inside the desktop app's signed-in service view. */
  companion?: boolean;
};

export type MediaStatus =
  /** A concrete official embed is known from the link alone. */
  | "ready"
  /** A known provider; the server asks its official API/oEmbed for the player. */
  | "lookup"
  /** A subscription service: each person plays it signed in (desktop app). */
  | "companion"
  /** The provider forbids embedding outside its partners' players. */
  | "blocked"
  /** A recognised provider, but this link is not a playable item. */
  | "unsupported"
  /** A public site Katsodi has no reviewed adapter for. */
  | "unverified"
  /** Not a safe https link. */
  | "invalid"
  /** Server only: the provider's lookup gave no player right now. */
  | "unavailable"
  /** A direct HLS stream: the apps play it on the shared timeline. */
  | "stream"
  /** Server only: an encrypted or DRM-protected stream; never played here. */
  | "protected";

export type Limitation =
  | "livePauseOnly"
  | "perPersonOnWebsite"
  | "perPersonEverywhere"
  | "desktopOnly"
  | "vkExportCode"
  | "partnerOnly"
  | "accountRequired"
  | "noSyncFile"
  | "unverifiedSite"
  | "lookupNeeded"
  /** Direct DASH links are recognised, not played. */
  | "streamNoPlayer"
  /** A direct HLS stream plays in the apps; the website does not play it. */
  /** HLS AES-128 / SAMPLE-AES: the site's own player holds the keys. */
  | "encrypted"
  /** A DRM system (Widevine, PlayReady, FairPlay …). */
  | "drm"
  /** The site answers automated checks with a bot challenge (never bypassed). */
  | "botProtection"
  /** The site refused the request (401/403/429). */
  | "accessDenied"
  /** The player's page forbids embedding (X-Frame-Options / frame-ancestors). */
  | "embedBlocked"
  /** The site's own page is shown, with its controls and ads. */
  | "originalPage"
  /** A player found on the page by discovery, not a reviewed adapter. */
  | "discoveredPlayer"
  /** The page's HTML names no player Katsodi can show. */
  | "noPlayerFound";

export type EmbedConfig = {
  kind: "iframe" | "video";
  /** The provider's official player URL (or the public file itself). */
  src: string;
};

/**
 * What the server read from a public page or stream manifest for the
 * preview (src/lib/server/media-scan.ts). Facts only: no stream, file or
 * key URL is ever included.
 */
export type MediaScan = {
  source: "page" | "stream";
  /** Player libraries named by the page (e.g. "hls.js", "Video.js"). */
  players: string[];
  video: number;
  audio: number;
  /** Formats the page names: hls, dash, mp4, webm, ogg, mp3, aac, flac, wav, opus. */
  formats: string[];
  captions: boolean;
  /** Hosts of embedded players on the page. */
  embeds: string[];
  ads: boolean;
  stream: Omit<StreamInfo, "variants" | "playlist"> | null;
  refusal: "challenge" | "frame" | "denied" | "notFound" | null;
};

export type MediaDetection = {
  status: MediaStatus;
  /** The normalised link; null when invalid. */
  url: string | null;
  /** Registry id ("youtube", "vimeo", …) or "external"; null when invalid. */
  provider: string | null;
  providerName: string | null;
  mediaType: MediaType | null;
  embed: EmbedConfig | null;
  support: Record<Client, ClientSupport>;
  limitations: Limitation[];
};

const none: ClientSupport = {
  embed: false,
  playPause: false,
  seek: false,
  sync: false,
};
const synced: ClientSupport = {
  embed: true,
  playPause: true,
  seek: true,
  sync: true,
};
const syncedLive: ClientSupport = { ...synced, seek: false };
const perPerson: ClientSupport = { ...none, embed: true };
const everywhere = (support: ClientSupport) => ({
  web: support,
  desktop: support,
  android: support,
});
const noneAnywhere = everywhere(none);

function detection(
  status: MediaStatus,
  rest: Partial<Omit<MediaDetection, "status">> = {},
): MediaDetection {
  return {
    status,
    url: null,
    provider: null,
    providerName: null,
    mediaType: null,
    embed: null,
    support: noneAnywhere,
    limitations: [],
    ...rest,
  };
}

function providerName(id: string, fallback: string) {
  return providers.find((p) => p.id === id)?.name ?? fallback;
}

const serviceNames: Record<string, string> = {
  netflix: "Netflix",
  hbomax: "HBO Max",
  primevideo: "Prime Video",
  disneyplus: "Disney+",
  crunchyroll: "Crunchyroll",
};

/**
 * Identifies the provider and media type of a pasted link (or an <iframe>
 * embed code) and reports how each Katsodi client can play it.
 */
export function detectMedia(input: string): MediaDetection {
  if (typeof input !== "string") return detection("invalid");
  const raw = embedCodeSource(input);
  if (!raw || retiredParserSource(raw)) return detection("invalid");
  const source = inspectSource(raw);
  if (!source) return detection("invalid");
  const url = new URL(source.url);
  const host = url.hostname;
  const base = { url: source.url };
  const named = (id: string, name: string) => ({
    ...base,
    provider: id,
    providerName: providerName(id, name),
  });

  // Subscription services: never embedded; the desktop app's service view.
  const service = streamingService(url);
  if (service)
    return detection("companion", {
      ...base,
      provider: service.id,
      providerName: serviceNames[service.id] ?? service.id,
      mediaType: "title",
      support: {
        web: none,
        desktop: {
          embed: false,
          playPause: true,
          seek: true,
          sync: true,
          companion: true,
        },
        android: none,
      },
      limitations: ["desktopOnly", "accountRequired"],
    });

  // YouTube: a single video is synced everywhere; a playlist plays per person.
  if (["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"].includes(host)) {
    const player = knownPlayer(source.url);
    if (player.kind !== "iframe")
      return detection("unsupported", named("youtube", "YouTube"));
    const id = youtubeVideoId(url);
    const live = id !== null && url.pathname.startsWith("/live/");
    return detection("ready", {
      ...named("youtube", "YouTube"),
      mediaType: id ? (live ? "live" : "video") : "playlist",
      embed: { kind: "iframe", src: player.src },
      support: everywhere(id ? (live ? syncedLive : synced) : perPerson),
      limitations: id ? (live ? ["livePauseOnly"] : []) : ["perPersonEverywhere"],
    });
  }

  // Vimeo: the official player URL comes from Vimeo's oEmbed (server).
  if (["vimeo.com", "www.vimeo.com"].includes(host)) {
    if (!/^\/(?:\d{1,12}(?:\/[0-9a-f]{6,20})?|channels\/[\w-]+\/\d{1,12})\/?$/i.test(url.pathname))
      return detection("unsupported", named("vimeo", "Vimeo"));
    return detection("lookup", {
      ...named("vimeo", "Vimeo"),
      mediaType: "video",
      support: everywhere(synced),
      limitations: ["lookupNeeded"],
    });
  }

  // SoundCloud: a track is synced (Widget API); a set plays per person.
  // A set's track known only by id (api.soundcloud.com/tracks/<id>, as a
  // set is read without API keys): the same track, by its other address.
  if (host === "api.soundcloud.com" && /^\/tracks\/\d{1,15}\/?$/.test(url.pathname))
    return detection("lookup", {
      ...named("soundcloud", "SoundCloud"),
      mediaType: "track",
      support: everywhere(synced),
      limitations: ["lookupNeeded"],
    });
  if (["soundcloud.com", "www.soundcloud.com", "m.soundcloud.com"].includes(host)) {
    const track = /^\/[^/]+\/[^/]+\/?$/.test(url.pathname);
    const set = /^\/[^/]+\/sets\/[^/]+\/?$/.test(url.pathname);
    if (!set && (!track || /^\/[^/]+\/(?:sets|tracks|likes|reposts|albums|popular-tracks|followers|following)\/?$/.test(url.pathname)))
      return detection("unsupported", named("soundcloud", "SoundCloud"));
    return detection("lookup", {
      ...named("soundcloud", "SoundCloud"),
      mediaType: set ? "playlist" : "track",
      support: everywhere(set ? perPerson : synced),
      limitations: set ? ["lookupNeeded", "perPersonEverywhere"] : ["lookupNeeded"],
    });
  }

  // VK Video: the export code embeds directly; a plain video page needs the
  // server's VK API lookup (VK never plays without the per-video hash).
  if (vkHosts.includes(host)) {
    const embed = vkEmbed(url);
    if (embed)
      return detection("ready", {
        ...named("vk", "VK Видео"),
        mediaType: "video",
        embed: { kind: "iframe", src: embed },
        support: everywhere(synced),
      });
    if (vkVideoId(url))
      return detection("lookup", {
        ...named("vk", "VK Видео"),
        mediaType: url.pathname.startsWith("/live") ? "live" : "video",
        support: everywhere(synced),
        limitations: ["lookupNeeded", "vkExportCode"],
      });
    return detection("unsupported", {
      ...named("vk", "VK Видео"),
      limitations: ["vkExportCode"],
    });
  }

  // Spotify: a track follows the timeline in the apps; everything else, and
  // the website, plays per person in Spotify's widget.
  if (host === "open.spotify.com") {
    const embed = spotifyEmbed(url);
    if (!embed) return detection("unsupported", named("spotify", "Spotify"));
    const type = new URL(embed).pathname.split("/")[2] as
      | "track"
      | "album"
      | "playlist"
      | "episode";
    const track = type === "track";
    return detection("ready", {
      ...named("spotify", "Spotify"),
      mediaType: type,
      embed: { kind: "iframe", src: embed },
      support: {
        web: perPerson,
        desktop: track ? synced : perPerson,
        android: track ? synced : perPerson,
      },
      limitations: track ? ["perPersonOnWebsite"] : ["perPersonEverywhere"],
    });
  }

  // Twitch: the Embed API keeps the apps on one timeline; channels are live.
  const twitch = twitchEmbed(url);
  if (twitch) {
    const embedUrl = new URL(twitch);
    const live = embedUrl.searchParams.has("channel");
    const clip = embedUrl.hostname === "clips.twitch.tv";
    const app = live ? syncedLive : synced;
    return detection("ready", {
      ...named("twitch", "Twitch"),
      mediaType: live ? "live" : clip ? "clip" : "video",
      embed: { kind: "iframe", src: twitch },
      support: { web: perPerson, desktop: app, android: app },
      limitations: live
        ? ["perPersonOnWebsite", "livePauseOnly"]
        : ["perPersonOnWebsite"],
    });
  }
  if (["twitch.tv", "www.twitch.tv", "m.twitch.tv", "clips.twitch.tv"].includes(host))
    return detection("unsupported", named("twitch", "Twitch"));

  // TikTok: its embed player's postMessage API (play, pause, seekTo, state
  // and time) keeps every client on one timeline. A short share link needs
  // the server to read its redirect first.
  if (tiktokHosts.includes(host)) {
    const embed = tiktokEmbed(url);
    if (embed)
      return detection("ready", {
        ...named("tiktok", "TikTok"),
        mediaType: "video",
        embed: { kind: "iframe", src: embed },
        support: everywhere(synced),
      });
    if (tiktokShortLink(url))
      return detection("lookup", {
        ...named("tiktok", "TikTok"),
        mediaType: "video",
        support: everywhere(synced),
        limitations: ["lookupNeeded"],
      });
    return detection("unsupported", named("tiktok", "TikTok"));
  }

  // Kick, Google Drive, Rutube, OK: their own players; the apps follow the
  // <video> inside them, the website plays them per person.
  const frame = frameEmbed(url);
  if (frame) {
    const frameUrl = new URL(frame);
    const id =
      frameUrl.hostname === "player.kick.com"
        ? "kick"
        : frameUrl.hostname === "drive.google.com"
          ? "googledrive"
          : frameUrl.hostname === "rutube.ru"
            ? "rutube"
            : "ok";
    const live =
      (id === "kick" && !frameUrl.pathname.startsWith("/video/")) ||
      (id === "ok" && url.pathname.startsWith("/live/"));
    const app = live ? syncedLive : synced;
    return detection("ready", {
      ...named(id, id),
      mediaType: live ? "live" : id === "googledrive" ? "file" : "video",
      embed: { kind: "iframe", src: frame },
      support: { web: perPerson, desktop: app, android: app },
      limitations: live
        ? ["perPersonOnWebsite", "livePauseOnly"]
        : ["perPersonOnWebsite"],
    });
  }
  const frameHosts = ["kick.com", "www.kick.com", "drive.google.com", "rutube.ru", "www.rutube.ru", "ok.ru", "www.ok.ru", "m.ok.ru"];
  if (frameHosts.includes(host)) {
    const id = providers.find((p) => p.hosts.includes(host))!.id;
    return detection("unsupported", named(id, host));
  }

  // Dailymotion's player embeds only with a partner account's player id.
  if (["dailymotion.com", "www.dailymotion.com", "dai.ly"].includes(host))
    return detection("blocked", {
      ...named("dailymotion", "Dailymotion"),
      mediaType: "video",
      limitations: ["partnerOnly"],
    });

  // A public video file: the website's <video>; the apps do not play files.
  if (mediaFilePath(url))
    return detection("ready", {
      ...base,
      provider: "file",
      providerName: host,
      mediaType: "file",
      embed: { kind: "video", src: source.url },
      support: { web: perPerson, desktop: none, android: none },
      limitations: ["noSyncFile"],
    });

  // A direct HLS/DASH manifest: the server reads it (format, live or on
  // demand, encryption/DRM). A clear HLS stream plays on the shared
  // timeline: on the website in Katsodi's isolated stream page (hls.js), in
  // the apps in their player page's <video> (the server hands it over only
  // once it has read it as unencrypted); DASH is recognised only.
  const stream = manifestPath(url);
  if (stream === "hls")
    return detection("stream", {
      ...base,
      provider: "stream",
      providerName: host,
      support: { web: synced, desktop: synced, android: synced },
      limitations: [],
    });
  if (stream === "dash")
    return detection("unsupported", {
      ...base,
      provider: "stream",
      providerName: host,
      limitations: ["streamNoPlayer"],
    });

  // Any other public site: no reviewed adapter. The website's room player
  // may still find a public player on the page when it plays (bounded
  // discovery, see docs/Features/Generic Player Discovery); nothing is
  // promised here and no iframe is invented.
  return detection("unverified", {
    ...base,
    provider: "external",
    providerName: host,
    limitations: ["unverifiedSite"],
  });
}

/**
 * Statuses the add form offers "Add to queue" for. Blocked and unsupported
 * links get "Open on the site" instead; the server's own queue rules
 * (add_room_queue) are unchanged either way.
 */
export function canQueue(status: MediaStatus) {
  return (
    status === "ready" ||
    status === "lookup" ||
    status === "companion" ||
    status === "unverified" ||
    status === "stream"
  );
}

/** A short public table of the registry, for docs and the clients' help. */
export const supportedProviders = [
  "youtube",
  "vimeo",
  "soundcloud",
  "vk",
  "spotify",
  "twitch",
  "kick",
  "googledrive",
  "rutube",
  "ok",
  "tiktok",
] as const;
