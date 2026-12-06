/**
 * Thin adapters over providers' OFFICIAL player APIs, so one synced player
 * can drive YouTube, Vimeo and SoundCloud the same way:
 * - YouTube IFrame Player API  https://developers.google.com/youtube/iframe_api_reference
 * - Vimeo Player SDK           https://developer.vimeo.com/player/sdk
 * - SoundCloud Widget API      https://developers.soundcloud.com/docs/api/html5-widget
 * - VK Video player API        https://vk.com/js/api/videoplayer.js (its postMessage protocol)
 * - TikTok embed player        https://developers.tiktok.com/doc/embed-player (postMessage)
 * - Katsodi's own stream page (/embed/stream, hls.js) for a direct HLS link
 * Each SDK script is loaded once, only in rooms whose source can be synced.
 * Playing state is tracked from the providers' own events.
 */
import { loadYouTubeApi, YT_STATE } from "./youtube-api";

export type SyncKind =
  | "youtube"
  | "vimeo"
  | "soundcloud"
  | "vk"
  | "stream"
  | "tiktok";
export type AdapterEvent = "play" | "pause" | "ended" | "seek" | "error";
export type PlayerAdapter = {
  /** Resolves false when the browser refused playback (autoplay policy). */
  play(): Promise<boolean>;
  pause(): void;
  seek(seconds: number): void;
  time(): Promise<number>;
  playing(): boolean;
  duration?(): Promise<number>;
  volume?(value: number): void;
  /** A catch-up speed for the room's sync (0.9..1.1), where the player has one. */
  rate?(value: number): void;
  /** A live stream: no position to seek to; play and pause only. */
  live?(): boolean;
  destroy(): void;
};
/** What the stream page plays (the server-checked HLS link) and how. */
export type StreamOptions = { src: string; controls: boolean };

function loadScript(src: string, ready: () => boolean): Promise<void> {
  if (ready()) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>(
    `script[data-katsodi-sdk="${src}"]`,
  );
  return new Promise((resolve, reject) => {
    const script = existing || document.createElement("script");
    const done = () => (ready() ? resolve() : reject(new Error("sdk")));
    script.addEventListener("load", done, { once: true });
    script.addEventListener(
      "error",
      () => {
        script.remove();
        reject(new Error("sdk"));
      },
      {
        once: true,
      },
    );
    if (!existing) {
      script.src = src;
      script.async = true;
      script.dataset.katsodiSdk = src;
      document.head.appendChild(script);
    }
  });
}

type Emit = (event: AdapterEvent) => void;

async function youtube(frame: HTMLIFrameElement, emit: Emit) {
  const YT = await loadYouTubeApi();
  let state: number = YT_STATE.UNSTARTED;
  const player = await new Promise<{
    playVideo(): void;
    pauseVideo(): void;
    seekTo(s: number, a: boolean): void;
    getCurrentTime(): number;
    getDuration(): number;
    setVolume(value: number): void;
    getPlayerState(): number;
    getAvailablePlaybackRates?(): number[];
    getPlaybackRate?(): number;
    setPlaybackRate?(rate: number): void;
    destroy(): void;
  }>((resolve) => {
    const instance = new YT.Player(frame, {
      events: {
        onReady: () => resolve(instance),
        onError: () => emit("error"),
        onStateChange: ({ data }) => {
          state = data;
          if (data === YT_STATE.PLAYING) emit("play");
          else if (data === YT_STATE.PAUSED) emit("pause");
          else if (data === YT_STATE.ENDED) emit("ended");
        },
      },
    });
  });
  return {
    async play() {
      player.playVideo();
      await new Promise((r) => setTimeout(r, 1500));
      return [YT_STATE.PLAYING, YT_STATE.BUFFERING].includes(
        player.getPlayerState() as 1 | 3,
      );
    },
    pause: () => player.pauseVideo(),
    seek: (s) => player.seekTo(s, true),
    time: async () => player.getCurrentTime() || 0,
    duration: async () => player.getDuration() || 0,
    volume: (value: number) =>
      player.setVolume(Math.max(0, Math.min(100, value))),
    // YouTube offers a fixed list of speeds: the closest one near normal, if any.
    rate: (value: number) => {
      const near = (player.getAvailablePlaybackRates?.() ?? [1])
        .filter((x) => x >= 0.85 && x <= 1.15)
        .reduce((best, x) => (Math.abs(x - value) < Math.abs(best - value) ? x : best), 1);
      if (player.getPlaybackRate?.() !== near) player.setPlaybackRate?.(near);
    },
    playing: () => state === YT_STATE.PLAYING,
    destroy: () => player.destroy(),
  } satisfies PlayerAdapter;
}

type VimeoPlayer = {
  ready(): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  setCurrentTime(s: number): Promise<number>;
  getCurrentTime(): Promise<number>;
  setPlaybackRate?(rate: number): Promise<number>;
  setVolume?(volume: number): Promise<number>;
  on(event: string, handler: () => void): void;
  destroy(): Promise<void>;
};
async function vimeo(frame: HTMLIFrameElement, emit: Emit) {
  const w = window as unknown as {
    Vimeo?: { Player: new (el: HTMLIFrameElement) => VimeoPlayer };
  };
  await loadScript("https://player.vimeo.com/api/player.js", () => !!w.Vimeo);
  const player = new w.Vimeo!.Player(frame);
  await player.ready();
  let playing = false;
  player.on("play", () => {
    playing = true;
    emit("play");
  });
  player.on("pause", () => {
    playing = false;
    emit("pause");
  });
  player.on("ended", () => {
    playing = false;
    emit("ended");
  });
  player.on("seeked", () => emit("seek"));
  return {
    async play() {
      try {
        await player.play();
        return true;
      } catch {
        return false; // NotAllowedError: autoplay refused by the browser.
      }
    },
    pause: () => void player.pause().catch(() => {}),
    seek: (s) => void player.setCurrentTime(s).catch(() => {}),
    rate: (value) => void player.setPlaybackRate?.(value).catch(() => {}),
    volume: (value) => void player.setVolume?.(value / 100).catch(() => {}),
    time: () => player.getCurrentTime().catch(() => 0),
    playing: () => playing,
    destroy: () => void player.destroy().catch(() => {}),
  } satisfies PlayerAdapter;
}

type SoundCloudWidget = {
  bind(event: string, handler: () => void): void;
  unbind(event: string): void;
  play(): void;
  pause(): void;
  seekTo(ms: number): void;
  getPosition(callback: (ms: number) => void): void;
  getDuration(callback: (ms: number) => void): void;
  setVolume(value: number): void;
};
async function soundcloud(frame: HTMLIFrameElement, emit: Emit) {
  const w = window as unknown as {
    SC?: {
      Widget: ((el: HTMLIFrameElement) => SoundCloudWidget) & {
        Events: Record<"READY" | "PLAY" | "PAUSE" | "FINISH" | "SEEK", string>;
      };
    };
  };
  await loadScript("https://w.soundcloud.com/player/api.js", () => !!w.SC);
  const SC = w.SC!;
  const widget = SC.Widget(frame);
  // READY can fire before this binding if the widget loaded first; the
  // widget accepts commands anyway, so stop waiting after 5 seconds.
  await Promise.race([
    new Promise<void>((resolve) =>
      widget.bind(SC.Widget.Events.READY, () => resolve()),
    ),
    new Promise<void>((resolve) => setTimeout(resolve, 5000)),
  ]);
  let playing = false;
  widget.bind(SC.Widget.Events.PLAY, () => {
    playing = true;
    emit("play");
  });
  widget.bind(SC.Widget.Events.PAUSE, () => {
    playing = false;
    emit("pause");
  });
  widget.bind(SC.Widget.Events.FINISH, () => {
    playing = false;
    emit("ended");
  });
  widget.bind(SC.Widget.Events.SEEK, () => emit("seek"));
  return {
    async play() {
      widget.play();
      await new Promise((r) => setTimeout(r, 1500));
      return playing;
    },
    pause: () => widget.pause(),
    seek: (s) => widget.seekTo(Math.round(s * 1000)),
    time: () =>
      new Promise<number>((resolve) =>
        widget.getPosition((ms) => resolve((ms || 0) / 1000)),
      ),
    duration: () =>
      new Promise<number>((resolve) =>
        widget.getDuration((ms) => resolve((ms || 0) / 1000)),
      ),
    volume: (value: number) =>
      widget.setVolume(Math.max(0, Math.min(100, value))),
    playing: () => playing,
    destroy: () => {
      for (const event of Object.values(SC.Widget.Events)) widget.unbind(event);
    },
  } satisfies PlayerAdapter;
}

/**
 * VK Video: its player answers postMessage commands (init, play, pause,
 * seek) and reports events with its state, time and duration, as VK's own
 * videoplayer.js does; the frame needs js_api=1 (vkEmbed adds it).
 */
async function vk(frame: HTMLIFrameElement, emit: Emit) {
  const target = new URL(frame.src).origin;
  let state = "uninited",
    time = 0,
    length = 0,
    listener: (event: MessageEvent) => void = () => {};
  const send = (message: Record<string, unknown>) =>
    frame.contentWindow?.postMessage(message, target);
  await new Promise<void>((resolve, reject) => {
    // The player answers "init" once it has loaded: ask until it does.
    const poke = setInterval(() => send({ method: "init" }), 500);
    const timer = setTimeout(() => {
      clearInterval(poke);
      reject(new Error("sdk"));
    }, 20000);
    listener = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== target)
        return;
      const data = (event.data ?? {}) as Record<string, unknown>;
      if (typeof data.time === "number") time = data.time;
      if (typeof data.duration === "number") length = data.duration;
      if (typeof data.state === "string") state = data.state;
      switch (data.event) {
        case "inited":
          clearInterval(poke);
          clearTimeout(timer);
          resolve();
          break;
        case "started":
        case "resumed":
          state = "playing";
          emit("play");
          break;
        case "paused":
          state = "paused";
          emit("pause");
          break;
        case "ended":
          state = "ended";
          emit("ended");
          break;
        case "seeked":
          emit("seek");
          break;
        case "error":
          emit("error");
          break;
      }
    };
    window.addEventListener("message", listener);
  });
  return {
    async play() {
      send({ method: "play" });
      return true;
    },
    pause: () => send({ method: "pause" }),
    seek: (s) => send({ method: "seek", time: s }),
    time: async () => time,
    duration: async () => length,
    playing: () => state === "playing",
    volume: (value) => send({ method: "set_volume", volume: value / 100 }),
    destroy: () => window.removeEventListener("message", listener),
  } satisfies PlayerAdapter;
}

/** TikTok's player origin: commands go only there, events count only from there. */
export const TIKTOK_ORIGIN = "https://www.tiktok.com";
/** onStateChange codes of TikTok's embed player. */
export const TIKTOK_STATE = {
  INIT: -1,
  ENDED: 0,
  PLAYING: 1,
  PAUSED: 2,
  BUFFERING: 3,
} as const;
/**
 * The frame URL for TikTok's player: autoplay=1 makes the player start (and
 * answer its API) without a click on its cover; the room pauses it at once
 * when the timeline is paused. Hosts get TikTok's controls, members none.
 */
export function tiktokFrameSrc(src: string, controls: boolean): string {
  const url = new URL(src);
  url.searchParams.set("autoplay", "1");
  url.searchParams.set("controls", controls ? "1" : "0");
  url.searchParams.set("rel", "0");
  url.searchParams.set("music_info", "0");
  url.searchParams.set("description", "0");
  return url.href;
}
/**
 * One TikTok player message ({type, value, "x-tiktok-player": true}) folded
 * into the adapter's state. Pure, for tests. TikTok reports no seek event:
 * a jump of the reported time against the time expected since the last
 * report is a seek (TikTok reports the time while playing and after seeks).
 */
export function tiktokMessage(
  state: {
    ready: boolean;
    playing: boolean;
    time: number;
    duration: number;
    at: number;
  },
  data: unknown,
  now: number,
): AdapterEvent | "ready" | null {
  if (!data || typeof data !== "object") return null;
  const message = data as Record<string, unknown>;
  if (message["x-tiktok-player"] !== true || typeof message.type !== "string")
    return null;
  const value = message.value;
  switch (message.type) {
    case "onPlayerReady":
      state.ready = true;
      return "ready";
    case "onStateChange":
      if (value === TIKTOK_STATE.PLAYING) {
        if (state.playing) return null;
        state.playing = true;
        state.at = now;
        return "play";
      }
      if (value === TIKTOK_STATE.PAUSED) {
        if (!state.playing) return null;
        state.playing = false;
        return "pause";
      }
      if (value === TIKTOK_STATE.ENDED) {
        state.playing = false;
        return "ended";
      }
      return null;
    case "onCurrentTime": {
      const time = (value as { currentTime?: unknown } | null)?.currentTime;
      const length = (value as { duration?: unknown } | null)?.duration;
      if (typeof length === "number" && Number.isFinite(length) && length > 0)
        state.duration = length;
      if (typeof time !== "number" || !Number.isFinite(time) || time < 0)
        return null;
      const expected = state.playing
        ? state.time + Math.max(0, now - state.at) / 1000
        : state.time;
      // TikTok loops a clip to 0 at its end; that is no seek.
      const looped = state.duration > 0 && time < 1 && expected >= state.duration - 1.5;
      const jumped = Math.abs(time - expected) > 1.5 && !looped;
      state.time = time;
      state.at = now;
      return jumped ? "seek" : null;
    }
    // onError is deprecated in favour of onPlayerError; both arrive together.
    // 3002 AUTOPLAY_ERROR: the browser refused to start it; it still plays
    // on the room's play (after a gesture on this page), so it is no failure.
    case "onPlayerError": {
      state.playing = false;
      const code = (value as { errorCode?: unknown } | null)?.errorCode;
      return code === 3002 ? null : "error";
    }
    default:
      return null;
  }
}

/**
 * TikTok's embed player: it answers postMessage commands (play, pause,
 * seekTo, mute, unMute) and reports onPlayerReady, onStateChange,
 * onCurrentTime and onPlayerError. Autoplay in the browser starts muted, so
 * playing unmutes (allowed after a gesture on this page). The start that
 * autoplay=1 causes is not the room's: it is paused at once and not
 * reported, unless the room has already given a command.
 */
async function tiktok(frame: HTMLIFrameElement, emit: Emit) {
  const state = { ready: false, playing: false, time: 0, duration: 0, at: 0 };
  let listener: (event: MessageEvent) => void = () => {};
  let failed = false;
  // Until the room asks to play or autoplay's start has been undone.
  let autoplay = true;
  let swallowPause = false;
  const loaded = performance.now();
  const send = (type: string, value?: unknown) =>
    frame.contentWindow?.postMessage(
      { type, value, "x-tiktok-player": true },
      TIKTOK_ORIGIN,
    );
  const command = () => {
    autoplay = false;
    swallowPause = false;
  };
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("sdk")), 20000);
    listener = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== TIKTOK_ORIGIN)
        return;
      const result = tiktokMessage(state, event.data, performance.now());
      if (result === "ready") {
        clearTimeout(timer);
        resolve();
      } else if (result === "play" && autoplay) {
        autoplay = false;
        if (performance.now() - loaded < 15000) {
          swallowPause = true;
          send("pause");
        } else emit(result);
      } else if (result === "pause" && swallowPause) {
        swallowPause = false;
      } else if (result === "error") {
        failed = true;
        emit("error");
      } else if (result) emit(result);
    };
    window.addEventListener("message", listener);
  });
  return {
    async play() {
      if (failed) return false;
      command();
      send("unMute");
      send("play");
      await new Promise((r) => setTimeout(r, 1500));
      return state.playing;
    },
    pause: () => send("pause"),
    seek: (s) => {
      state.time = s;
      state.at = performance.now();
      send("seekTo", s);
    },
    time: async () =>
      state.playing
        ? state.time + Math.max(0, performance.now() - state.at) / 1000
        : state.time,
    duration: async () => state.duration,
    playing: () => state.playing,
    volume: (value) => send(value > 0 ? "unMute" : "mute"),
    destroy: () => window.removeEventListener("message", listener),
  } satisfies PlayerAdapter;
}

/**
 * Katsodi's stream page (src/lib/server/stream-player-page.ts). The frame
 * has an opaque origin (sandbox without allow-same-origin), so messages are
 * matched by their source window, not an origin.
 */
async function stream(
  frame: HTMLIFrameElement,
  emit: Emit,
  options: StreamOptions,
) {
  let time = 0,
    length = 0,
    paused = true,
    live = false,
    next = 0,
    listener: (event: MessageEvent) => void = () => {};
  const waiting = new Map<number, (ok: boolean) => void>();
  const send = (message: Record<string, unknown>) =>
    frame.contentWindow?.postMessage({ katsodiStream: 1, ...message }, "*");
  await new Promise<void>((resolve, reject) => {
    let sent = false;
    const poke = setInterval(() => send({ op: "hello" }), 300);
    const timer = setTimeout(() => {
      clearInterval(poke);
      reject(new Error("sdk"));
    }, 25000);
    const settle = (error?: Error) => {
      clearInterval(poke);
      clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    listener = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const data = (event.data ?? {}) as Record<string, unknown>;
      if (data.katsodiStream !== 1) return;
      if (typeof data.time === "number" && Number.isFinite(data.time))
        time = data.time;
      if (typeof data.duration === "number" && Number.isFinite(data.duration))
        length = data.duration;
      if (typeof data.paused === "boolean") paused = data.paused;
      if (typeof data.live === "boolean") live = data.live;
      switch (data.ev) {
        case "page":
          if (!sent) {
            sent = true;
            clearInterval(poke);
            send({ op: "load", src: options.src, controls: options.controls });
          }
          break;
        case "ready":
          settle();
          break;
        case "play":
          emit("play");
          break;
        case "pause":
          emit("pause");
          break;
        case "ended":
          emit("ended");
          break;
        case "seek":
          emit("seek");
          break;
        case "played": {
          const done = waiting.get(Number(data.id));
          waiting.delete(Number(data.id));
          done?.(data.ok === true);
          break;
        }
        case "error":
          settle(new Error(String(data.code ?? "stream")));
          emit("error");
          break;
      }
    };
    window.addEventListener("message", listener);
  });
  return {
    play: () =>
      new Promise<boolean>((resolve) => {
        const id = ++next;
        waiting.set(id, resolve);
        send({ op: "play", id });
        setTimeout(() => {
          if (waiting.delete(id)) resolve(false);
        }, 4000);
      }),
    pause: () => send({ op: "pause" }),
    seek: (s) => {
      if (live) return;
      time = s;
      send({ op: "seek", time: s });
    },
    time: async () => time,
    duration: async () => length,
    playing: () => !paused,
    live: () => live,
    volume: (value) => send({ op: "volume", value }),
    rate: (value) => {
      if (!live) send({ op: "rate", value });
    },
    destroy: () => {
      window.removeEventListener("message", listener);
      waiting.forEach((done) => done(false));
      waiting.clear();
    },
  } satisfies PlayerAdapter;
}

export function createAdapter(
  kind: SyncKind,
  frame: HTMLIFrameElement,
  emit: Emit,
  options?: StreamOptions,
): Promise<PlayerAdapter> {
  if (kind === "stream")
    return options
      ? stream(frame, emit, options)
      : Promise.reject(new Error("sdk"));
  return kind === "youtube"
    ? youtube(frame, emit)
    : kind === "vimeo"
      ? vimeo(frame, emit)
      : kind === "vk"
        ? vk(frame, emit)
        : kind === "tiktok"
          ? tiktok(frame, emit)
          : soundcloud(frame, emit);
}

/** The adapter for an embed URL, by its exact official player host. */
export function adapterKind(src: string): SyncKind | null {
  try {
    const { hostname, protocol } = new URL(src);
    if (protocol !== "https:") return null;
    if (["www.youtube.com", "www.youtube-nocookie.com"].includes(hostname))
      return "youtube";
    if (hostname === "player.vimeo.com") return "vimeo";
    if (hostname === "w.soundcloud.com") return "soundcloud";
    if (
      ["vk.com", "vk.ru", "vkvideo.ru"].includes(hostname) &&
      new URL(src).pathname === "/video_ext.php" &&
      new URL(src).searchParams.get("js_api") === "1"
    )
      return "vk";
    if (
      hostname === "www.tiktok.com" &&
      /^\/player\/v1\/\d{15,21}\/?$/.test(new URL(src).pathname)
    )
      return "tiktok";
  } catch {
    /* Not a URL. */
  }
  return null;
}
