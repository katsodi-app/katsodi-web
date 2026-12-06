/**
 * What a public page says about its players, read from its HTML only (no
 * script is run). Used to describe a page in the "add to room" preview and
 * to find a provider's official embed that the page builds from data
 * attributes. Stream and file URLs found in a page are only classified by
 * format here; they are never handed out or played outside the page.
 */

export type MediaFormat =
  | "hls"
  | "dash"
  | "mp4"
  | "webm"
  | "ogg"
  | "mp3"
  | "aac"
  | "flac"
  | "wav"
  | "opus";

export type PageInventory = {
  /** Player libraries the page loads or declares (display names). */
  players: string[];
  /** <video> and <audio> elements (including custom player elements). */
  video: number;
  audio: number;
  /** Media formats named by sources, types, metadata or inline config. */
  formats: MediaFormat[];
  /** Subtitles or captions tracks. */
  captions: boolean;
  /** Hosts of embedded players found on the page (not ads, captchas, trackers). */
  embeds: string[];
  /** The page declares an ads SDK (Google IMA and similar). */
  ads: boolean;
};

type Fingerprint = {
  name: string;
  /** Script src (path or host). */
  src?: RegExp;
  /** Inline script code. */
  code?: RegExp;
  /** class attribute token. */
  className?: RegExp;
  /** Element names (custom elements). */
  tags?: string[];
  /** Attribute names that only this player uses. */
  attr?: string;
};

/**
 * Widely used web video and audio players. A match is evidence of a player,
 * not proof that something plays: the page itself stays the authority.
 */
const fingerprints: Fingerprint[] = [
  { name: "hls.js", src: /(?:^|\/)hls(?:\.light)?(?:\.min)?\.js(?:$|\?)|\/hls\.js@|\/hls\.js\/dist\//i, code: /\bnew\s+Hls\s*\(|\bHls\.isSupported\s*\(/ },
  { name: "dash.js", src: /dash\.all\.(?:min|debug)\.js|\/dashjs@|\/dash\.js\//i, code: /\bdashjs\.MediaPlayer\s*\(/ },
  { name: "Shaka Player", src: /shaka-player\.(?:compiled|ui)/i, code: /\bnew\s+shaka\.Player\s*\(|\bshaka\.polyfill\./, className: /^shaka-video-container$/, attr: "data-shaka-player" },
  { name: "Video.js", src: /(?:^|\/)video(?:\.min|\.es)?\.js(?:$|\?)|\/video\.js@|vjs\.zencdn\.net|video-js(?:\.min)?\.css/i, code: /\bvideojs\s*\(/, className: /^video-js$/, tags: ["video-js"] },
  { name: "Plyr", src: /\/plyr(?:\.polyfilled)?(?:\.min)?\.js|\/plyr@|cdn\.plyr\.io|\/plyr\.css/i, code: /\bnew\s+Plyr\s*\(|\bPlyr\.setup\s*\(/, className: /^plyr(?:__video-embed)?$/ },
  { name: "JW Player", src: /jwplayer|cdn\.jwplayer\.com|jwpcdn\.com|jwpsrv\.com/i, code: /\bjwplayer\s*\(/, className: /^jwplayer$/ },
  { name: "Bitmovin", src: /bitmovin/i, code: /\bnew\s+bitmovin\.player\.Player\s*\(/ },
  { name: "Brightcove", src: /players\.brightcove\.net/i, code: /\bbc\s*\(\s*['"]|players\.brightcove\.net|\bbrightcove\b/i },
  { name: "Able Player", src: /ableplayer/i, attr: "data-able-player" },
  { name: "MediaElement.js", src: /mediaelement(?:-and-player)?(?:\.min)?\.js|mediaelementplayer(?:\.min)?\.css/i, code: /\bnew\s+MediaElementPlayer\s*\(/, className: /^mejs(?:__|-)(?:container|player)$/ },
  { name: "Flowplayer", src: /flowplayer/i, code: /\bflowplayer\s*\(/, className: /^flowplayer$/ },
  { name: "Clappr", src: /clappr/i, code: /\bnew\s+Clappr\.Player\s*\(/ },
  { name: "Playerjs", src: /playerjs/i, code: /\bnew\s+Playerjs\s*\(/ },
  { name: "THEOplayer", src: /theoplayer/i, code: /\bnew\s+THEOplayer\./ },
  { name: "Kaltura", src: /kaltura\.com|kWidget|kalturacdn/i, code: /\bkWidget\.(?:embed|thumbEmbed)\s*\(/ },
  { name: "Wistia", src: /fast\.wistia\.(?:com|net)/i, className: /^wistia_embed$/, tags: ["wistia-player"] },
  { name: "Vidstack", src: /vidstack/i, tags: ["media-player"] },
  { name: "Mux Player", src: /@mux\/mux-(?:player|video)|mux\.com\/(?:player|video)/i, tags: ["mux-player", "mux-video", "mux-audio"] },
  { name: "Media Chrome", src: /media-chrome/i, tags: ["media-controller"] },
  { name: "Cloudflare Stream", src: /embed\.(?:videodelivery\.net|cloudflarestream\.com)/i, tags: ["stream"] },
  { name: "Fluid Player", src: /fluidplayer/i, code: /\bfluidPlayer\s*\(/ },
  { name: "Radiant Media Player", src: /radiantmediaplayer|rmp\.js/i, code: /\bnew\s+RadiantMP\s*\(/ },
  { name: "Akamai AMP", src: /akamai.*\/amp\.(?:min\.)?js/i, code: /\bakamai\.amp\.AMP\.create\s*\(/ },
  { name: "PeerTube", src: /peertube/i },
  { name: "Howler.js", src: /howler(?:\.core)?(?:\.min)?\.js|\/howler@/i, code: /\bnew\s+Howl\s*\(/ },
  { name: "wavesurfer.js", src: /wavesurfer/i, code: /\bWaveSurfer\.create\s*\(/ },
  { name: "jPlayer", src: /jquery\.jplayer/i, code: /\.jPlayer\s*\(/, className: /^jp-jplayer$/ },
  { name: "APlayer", src: /APlayer(?:\.min)?\.js|\/aplayer@/i, code: /\bnew\s+APlayer\s*\(/, className: /^aplayer$/ },
  { name: "SoundManager 2", src: /soundmanager2/i, code: /\bsoundManager\.(?:setup|createSound)\s*\(/ },
  { name: "Amplitude.js", src: /amplitude(?:\.min)?\.js/i, code: /\bAmplitude\.init\s*\(/ },
  { name: "Podlove Web Player", src: /podlove/i, code: /\bpodlovePlayer\s*\(/ },
];

/** Third-party frames that are never a player: ads, analytics, captchas, consent. */
const notPlayers =
  /(?:^|\.)(?:doubleclick\.net|googlesyndication\.com|googleadservices\.com|googletagmanager\.com|google-analytics\.com|imasdk\.googleapis\.com|adnxs\.com|amazon-adsystem\.com|criteo\.com|taboola\.com|outbrain\.com|recaptcha\.net|hcaptcha\.com|challenges\.cloudflare\.com|consensu\.org|cookiebot\.com|onetrust\.com|facebook\.com|disqus\.com)$/i;
export function playerFrameHost(url: string) {
  try {
    const host = new URL(url).hostname;
    return notPlayers.test(host) || /\/recaptcha\//.test(url) ? null : host;
  } catch {
    return null;
  }
}

const extensions: Record<string, MediaFormat> = {
  m3u8: "hls",
  m3u: "hls",
  mpd: "dash",
  mp4: "mp4",
  m4v: "mp4",
  mov: "mp4",
  webm: "webm",
  ogg: "ogg",
  ogv: "ogg",
  oga: "ogg",
  mp3: "mp3",
  m4a: "aac",
  aac: "aac",
  flac: "flac",
  wav: "wav",
  opus: "opus",
};
const types: [RegExp, MediaFormat][] = [
  [/mpegurl/i, "hls"],
  [/dash\+xml/i, "dash"],
  [/^(?:video|audio)\/mp4/i, "mp4"],
  [/^(?:video|audio)\/webm/i, "webm"],
  [/^(?:video|audio)\/ogg|^application\/ogg/i, "ogg"],
  [/^audio\/(?:mpeg|mp3)/i, "mp3"],
  [/^audio\/(?:aac|x-m4a)/i, "aac"],
  [/^audio\/(?:x-)?flac/i, "flac"],
  [/^audio\/(?:x-)?wav/i, "wav"],
  [/^audio\/opus/i, "opus"],
];
export function formatOf(url: string, type?: string): MediaFormat | null {
  for (const [pattern, format] of types) if (type && pattern.test(type)) return format;
  if (/^(?:data|blob):/i.test(url)) return null;
  const path = url.split(/[?#]/)[0].toLowerCase();
  if (/\.ism\/manifest\(format=mpd/.test(path)) return "dash";
  if (/\.ism\/manifest(?:\(format=m3u8)?/.test(path)) return "hls";
  return extensions[path.match(/\.([a-z0-9]{2,5})$/)?.[1] ?? ""] ?? null;
}
/** Media URLs written in inline configuration (JSON, JS strings). */
const inlineMedia =
  /["'`](?:https?:)?\/\/[^"'`\s<>]{1,400}?\.(m3u8|mpd|mp4|webm|mp3|m4a|ogg|flac)(?:\?[^"'`\s<>]{0,400})?["'`]/gi;

export function inventoryCollector() {
  const players = new Set<string>();
  const formats = new Set<MediaFormat>();
  const embeds = new Set<string>();
  const state = { video: 0, audio: 0, captions: false, ads: false };
  const fingerprint = (test: (f: Fingerprint) => boolean) => {
    for (const f of fingerprints) if (test(f)) players.add(f.name);
  };
  return {
    element(tag: string, attrs: Record<string, string>) {
      if (tag === "video" || ["video-js", "mux-player", "mux-video", "media-player", "wistia-player", "stream"].includes(tag))
        state.video++;
      if (tag === "audio" || tag === "mux-audio") state.audio++;
      // Brightcove In-Page embeds: <video-js data-account …> (players.brightcove.net).
      if ((tag === "video-js" || tag === "video") && /^\d{1,20}$/.test(attrs["data-account"] || ""))
        players.add("Brightcove");
      if (tag === "track" && /^(?:subtitles|captions)$/i.test(attrs.kind || "subtitles")) state.captions = true;
      const classes = (attrs.class || "").split(/\s+/).filter(Boolean);
      fingerprint(
        (f) =>
          !!f.tags?.includes(tag) ||
          (!!f.className && classes.some((c) => f.className!.test(c))) ||
          (!!f.attr && f.attr in attrs),
      );
      if (["video", "audio", "source", "video-js"].includes(tag)) {
        const format = formatOf(attrs.src || attrs["data-src"] || "", attrs.type);
        if (format) formats.add(format);
      }
      if (tag === "meta") {
        const key = attrs.property || attrs.name || "";
        if (/^og:(?:video|audio)(?::(?:url|secure_url))?$|^twitter:player:stream$/.test(key)) {
          const format = formatOf(attrs.content || "");
          if (format) formats.add(format);
        }
        if (/^og:(?:video|audio):type$|^twitter:player:stream:content_type$/.test(key)) {
          const format = formatOf("", attrs.content);
          if (format) formats.add(format);
        }
        if (key === "og:platform" && /peertube/i.test(attrs.content || "")) players.add("PeerTube");
      }
      // Player configs kept in attributes (data-setup, data-config, data-hls…).
      for (const [name, value] of Object.entries(attrs))
        if (name.startsWith("data-") && value.length < 4096)
          for (const m of value.matchAll(inlineMedia)) formats.add(formatOf(`x.${m[1]}`)!);
    },
    script(src: string | undefined, code: string) {
      if (src) {
        fingerprint((f) => !!f.src?.test(src));
        if (/imasdk\.googleapis\.com|\/ima3(?:_debug)?\.js|googima|freewheel|springserve/i.test(src)) state.ads = true;
      }
      if (code) {
        const sample = code.slice(0, 256 * 1024);
        fingerprint((f) => !!f.code?.test(sample));
        if (/\bgoogle\.ima\.|\bAdsLoader\b/.test(sample)) state.ads = true;
        for (const m of sample.matchAll(inlineMedia)) formats.add(formatOf(`x.${m[1]}`)!);
      }
    },
    frame(url: string) {
      const host = playerFrameHost(url);
      if (host) embeds.add(host);
      else if (/imasdk|doubleclick/i.test(url)) state.ads = true;
    },
    result(): PageInventory {
      return {
        players: [...players].slice(0, 8),
        video: Math.min(state.video, 99),
        audio: Math.min(state.audio, 99),
        formats: [...formats],
        captions: state.captions,
        embeds: [...embeds].slice(0, 6),
        ads: state.ads,
      };
    },
  };
}

const id = (value: string | undefined, pattern: RegExp) =>
  value && pattern.test(value) ? value : null;

/**
 * Official embed URLs that a page builds from a provider's documented data
 * attributes. Each is the provider's own hosted player page, so the
 * provider's controls, ads, rights checks and frame policy stay in force;
 * the resolver still checks that page's X-Frame-Options/frame-ancestors.
 */
export function officialEmbedFrom(
  tag: string,
  attrs: Record<string, string>,
  scriptSrcs: string[],
): string | null {
  // Brightcove: <video-js data-account data-player data-embed data-video-id>
  // → https://players.brightcove.net/{account}/{player}_{embed}/index.html?videoId=
  const account = id(attrs["data-account"], /^\d{1,20}$/);
  if (account && (tag === "video-js" || tag === "video" || "data-video-id" in attrs)) {
    const script = scriptSrcs
      .map((s) => s.match(/players\.brightcove\.net\/(\d{1,20})\/([\w-]{1,40})_([\w-]{1,40})\/index(?:\.min)?\.js/))
      .find((m) => m?.[1] === account);
    const player = id(attrs["data-player"], /^[\w-]{1,40}$/) ?? script?.[2] ?? null;
    const embed = id(attrs["data-embed"], /^[\w-]{1,40}$/) ?? script?.[3] ?? "default";
    const video = id(attrs["data-video-id"], /^(?:ref:)?[\w.-]{1,80}$/);
    const playlist = id(attrs["data-playlist-id"], /^(?:ref:)?[\w.-]{1,80}$/);
    if (player && (video || playlist))
      return `https://players.brightcove.net/${account}/${player}_${embed}/index.html?${
        video ? `videoId=${encodeURIComponent(video)}` : `playlistId=${encodeURIComponent(playlist!)}`
      }`;
  }
  // Wistia: class "wistia_async_<id>" or <wistia-player media-id>.
  const wistia =
    id(attrs["media-id"], /^[a-z0-9]{6,20}$/i) && tag === "wistia-player"
      ? attrs["media-id"]
      : (attrs.class || "").match(/(?:^|\s)wistia_async_([a-z0-9]{6,20})(?:\s|$)/i)?.[1];
  if (wistia) return `https://fast.wistia.net/embed/iframe/${wistia}`;
  // Mux Player: <mux-player playback-id> (signed playback needs a token: skipped).
  if (tag === "mux-player" && !attrs["playback-token"] && !attrs.tokens) {
    const playback = id(attrs["playback-id"], /^[a-zA-Z0-9]{10,80}$/);
    if (playback) return `https://player.mux.com/${playback}`;
  }
  // Cloudflare Stream: <stream src="<32 hex uid>">.
  if (tag === "stream") {
    const uid = id(attrs.src, /^[a-f0-9]{32}$/);
    if (uid) return `https://iframe.videodelivery.net/${uid}`;
  }
  // Lite embeds that load the real player on click.
  if (tag === "lite-youtube") {
    const video = id(attrs.videoid, /^[\w-]{11}$/);
    if (video) return `https://www.youtube.com/watch?v=${video}`;
  }
  if (tag === "lite-vimeo") {
    const video = id(attrs.videoid, /^\d{1,12}$/);
    if (video) return `https://player.vimeo.com/video/${video}`;
  }
  return null;
}

/** JW Player cloud-hosted embed: players/{media}-{player}.js → .html. */
export function jwCloudEmbed(src: string): string | null {
  const m = src.match(/^https:\/\/cdn\.jwplayer\.com\/players\/([a-zA-Z0-9]{8})-([a-zA-Z0-9]{8})\.js$/);
  return m ? `https://cdn.jwplayer.com/players/${m[1]}-${m[2]}.html` : null;
}
