"use client";
import { useEffect, useRef, useState } from "react";
import { Play } from "lucide-react";
import { updatePlayback } from "@/lib/server/room-actions";
import { initialResult } from "@/lib/server/contracts";
import {
  catchUpRate,
  drifted,
  expectedPosition,
  FIX_GAP_MS,
  nextLead,
  seekJump,
  type PlaybackState,
} from "@/lib/playback";
import {
  createAdapter,
  tiktokFrameSrc,
  type AdapterEvent,
  type PlayerAdapter,
  type SyncKind,
} from "@/lib/player-adapters";
import { useWorkspace } from "./workspace-provider";
import { KIcon } from "./icons/k-icon";
import { STREAM_PAGE } from "@/lib/stream-page";

/** Programmatic changes are ignored as user actions for this long. */
const SUPPRESS_MS = 2500;

/**
 * An official provider player (YouTube, Vimeo or SoundCloud) bound to the
 * room's server-side timeline.
 * - Hosts (owner/moderators) use the provider's own controls; their seeks,
 *   end, and a play or pause the room does not have yet are published.
 * - Everyone follows (hosts too: a host's device that buffered catches up
 *   rather than pulling the room back): re-synced on every new state; further
 *   than DRIFT_TOLERANCE seconds off, a seek aimed ahead by the learned lead;
 *   closer, a slightly faster or slower speed where the player has one. A
 *   member's own play or pause is undone.
 * Autoplay that the browser blocks becomes an explicit "join" button rather
 * than a silent stall. Nothing here sends audio or video anywhere.
 */
export function SyncedPlayer({
  kind,
  src,
  roomId,
  roomUrl,
  playback,
  receivedAt,
  canControl,
  onEnded,
}: {
  kind: SyncKind;
  /** The embed URL (for YouTube, built here with the API enabled). */
  src: string;
  roomId: string;
  /** The room's stored source, exactly as the server compares it. */
  roomUrl: string;
  playback: PlaybackState | null;
  /** performance.now() when `playback` arrived from the server. */
  receivedAt: number;
  canControl: boolean;
  /** Called on the host when the media ends (queue auto-advance). */
  onEnded?: () => void;
}) {
  const { t } = useWorkspace();
  const p = t.player;
  const frame = useRef<HTMLIFrameElement>(null);
  const player = useRef<PlayerAdapter | null>(null);
  // YouTube needs this page's origin for its API channel, known only in the
  // browser; other providers use the validated embed URL as-is.
  // A direct stream plays in Katsodi's isolated stream page, which gets the
  // checked link by message.
  const [frameSrc, setFrameSrc] = useState(
    kind === "youtube"
      ? ""
      : kind === "stream"
        ? STREAM_PAGE
        : kind === "tiktok"
          ? tiktokFrameSrc(src, canControl)
          : src,
  );
  useEffect(() => {
    if (kind !== "youtube") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- keep in sync with a new source.
      setFrameSrc(
        kind === "stream"
          ? STREAM_PAGE
          : kind === "tiktok"
            ? tiktokFrameSrc(src, canControl)
            : src,
      );
      return;
    }
    const url = new URL(src);
    url.searchParams.set("enablejsapi", "1");
    url.searchParams.set("origin", window.location.origin);
    url.searchParams.set("controls", canControl ? "1" : "0");
    url.searchParams.set("disablekb", canControl ? "0" : "1");
    setFrameSrc(url.href);
  }, [kind, src, canControl]);
  const [ready, setReady] = useState(false);
  // The player has a volume the page can set (most official players do).
  const [canVolume, setCanVolume] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  // The stream page could not play the stream (refused, unsupported, encrypted).
  const [broken, setBroken] = useState(false);
  const [live, setLive] = useState(false);
  // TikTok's player reported it cannot play this video here (onPlayerError).
  const [refused, setRefused] = useState(false);
  // Latest props for handlers registered once.
  const latest = useRef({
    playback,
    receivedAt,
    canControl,
    roomId,
    roomUrl,
    onEnded,
  });
  useEffect(() => {
    latest.current = {
      playback,
      receivedAt,
      canControl,
      roomId,
      roomUrl,
      onEnded,
    };
  });
  const suppressUntil = useRef(0);
  // updated_at values this client published itself; not re-applied locally.
  const own = useRef(new Set<string>());
  // The last sample of the local player (seeks that raised no event).
  const lastSample = useRef<{
    position: number;
    at: number;
    playing: boolean;
  } | null>(null);
  // What a seek lands behind by (the player buffers after it), learned.
  const lead = useRef(0);
  const measureLead = useRef(false);
  const lastFix = useRef(-Infinity);
  const rate = useRef(1);
  const setRate = (value: number) => {
    if (value === rate.current) return;
    rate.current = value;
    player.current?.rate?.(value);
  };

  // A host's own change is ahead of the room state until it comes back:
  // publishes still in flight, and the newest version this client wrote.
  const inFlight = useRef(0);
  const awaited = useRef<string | null>(null);
  const awaitingOwn = (updatedAt: string) => {
    if (inFlight.current > 0) return true;
    const mine = awaited.current;
    if (!mine) return false;
    if (Date.parse(updatedAt) >= Date.parse(mine)) {
      awaited.current = null;
      return false;
    }
    return true;
  };

  const publish = async (state: "playing" | "paused") => {
    const target = player.current;
    if (!target) return;
    inFlight.current += 1;
    try {
      const position = Math.max(0, await target.time());
      const form = new FormData();
      form.set("room", latest.current.roomId);
      form.set("source", latest.current.roomUrl);
      form.set("state", state);
      form.set("position", String(position));
      const result = await updatePlayback(initialResult, form);
      if (result.status === "success" && result.playback) {
        own.current.add(result.playback.updated_at);
        awaited.current = result.playback.updated_at;
      }
      // A burst inside the server's rate limit is superseded by the next one.
      setFailed(result.status === "error" && result.code !== "rateLimit");
    } catch {
      setFailed(true);
    } finally {
      inFlight.current -= 1;
    }
  };

  /** Moves the local player onto the shared timeline. */
  const follow = async (force: boolean) => {
    const target = player.current;
    const { playback: state, receivedAt: at } = latest.current;
    if (!target || !state) return;
    const current = await target.time();
    const expected = expectedPosition(state, performance.now() - at);
    const playing = target.playing();
    // A live stream has no shared position: play and pause only.
    const needsSeek = !target.live?.() && drifted(current, expected);
    const needsState = (state.state === "playing") !== playing;
    if (!force && !needsSeek && !needsState) return;
    setRate(1);
    // Only this client's own seek or play/pause needs its events ignored. A
    // host's own state can come back with a room refresh before the publish
    // call returns; suppressing then would swallow the host's next seek.
    if (!needsSeek && !needsState) return;
    suppressUntil.current = Date.now() + SUPPRESS_MS;
    if (needsSeek) {
      const ahead = state.state === "playing" ? lead.current : 0;
      measureLead.current = state.state === "playing";
      lastFix.current = performance.now();
      target.seek(expected + ahead);
    }
    if (state.state === "playing" && !playing) {
      // Browsers may refuse playback without a gesture on this page.
      const started = await target.play();
      if (!started && latest.current.playback?.state === "playing")
        setBlocked(true);
    } else if (state.state === "paused" && playing) target.pause();
  };

  // Create the provider player once the iframe exists.
  useEffect(() => {
    if (!frameSrc || !frame.current) return;
    let alive = true;
    const onEvent = (event: AdapterEvent) => {
      if (event === "error" && kind === "stream") setBroken(true);
      if (event === "error" && kind === "tiktok") setRefused(true);
      if (event === "play") setBlocked(false);
      if (!latest.current.canControl || Date.now() < suppressUntil.current)
        return;
      // The event itself is published below. Sample the player now, so the
      // timer measures later seeks from here and does not publish this same
      // change a second time.
      const sampled = player.current;
      if (sampled)
        void sampled.time().then((position) => {
          lastSample.current = {
            position,
            at: performance.now(),
            playing: sampled.playing(),
          };
        });
      // A player starting (or stopping) along with the room follows it.
      const room = latest.current.playback?.state;
      if (event === "play" && room !== "playing") void publish("playing");
      else if (event === "pause" && room !== "paused") void publish("paused");
      else if (event === "ended") {
        void publish("paused");
        latest.current.onEnded?.();
      } else if (event === "seek")
        void publish(player.current?.playing() ? "playing" : "paused");
    };
    createAdapter(kind, frame.current, onEvent, {
      src,
      controls: latest.current.canControl,
    })
      .then((adapter) => {
        if (!alive) return adapter.destroy();
        player.current = adapter;
        setLive(!!adapter.live?.());
        setCanVolume(!!adapter.volume);
        setReady(true);
      })
      .catch(() => {
        if (!alive) return;
        if (kind === "stream") setBroken(true);
        else setFailed(true);
      });
    return () => {
      alive = false;
      player.current?.destroy();
      player.current = null;
    };
    // publish/follow read refs only; the adapter is created once per iframe
    // (a stream also once per link, which the stream page receives by message).
  }, [kind, frameSrc, src]);

  // Apply each new server state (another host's action, or the host's own
  // state from a previous visit).
  const version = playback?.updated_at;
  useEffect(() => {
    if (!ready || !version || own.current.has(version)) return;
    // The host's own state can arrive before its publish call returns, and an
    // older state after it; neither moves the host.
    if (latest.current.canControl && awaitingOwn(version)) return;
    void follow(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow reads refs only.
  }, [ready, version]);

  // Everyone: follow the timeline (seek, or a gentle speed). Hosts: publish
  // seeks that raised no event.
  useEffect(() => {
    if (!ready) return;
    const timer = window.setInterval(async () => {
      const target = player.current;
      if (!target) return;
      const at = performance.now();
      const position = await target.time();
      const playing = target.playing();
      const last = lastSample.current;
      lastSample.current = { position, at, playing };
      if (Date.now() < suppressUntil.current) return;
      const { playback: state, receivedAt, canControl } = latest.current;
      if (
        canControl &&
        last &&
        !target.live?.() &&
        seekJump(last, position, at)
      ) {
        void publish(playing ? "playing" : "paused");
        return;
      }
      if (!state) return;
      // A host is never pulled back to the state its own publish replaces.
      if (canControl && awaitingOwn(state.updated_at)) return;
      const roomPlaying = state.state === "playing";
      if (roomPlaying !== playing) {
        // A member's own play or pause comes back; a host's was published.
        if (!canControl) await follow(true);
        return;
      }
      if (!roomPlaying || target.live?.()) return;
      const drift = expectedPosition(state, at - receivedAt) - position;
      if (measureLead.current) {
        measureLead.current = false;
        lead.current = nextLead(lead.current, drift);
      }
      if (drifted(position, position + drift)) {
        if (at - lastFix.current < FIX_GAP_MS) return;
        lastFix.current = at;
        suppressUntil.current = Date.now() + SUPPRESS_MS;
        measureLead.current = true;
        setRate(1);
        target.seek(position + drift + lead.current);
        return;
      }
      setRate(catchUpRate(drift, rate.current));
    }, 500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- follow reads refs only.
  }, [ready]);

  return (
    <>
      <div
        className={`room-player-frame synced-player${kind === "tiktok" ? " is-vertical" : ""}`}
      >
        {frameSrc &&
          (kind === "stream" ? (
            // Opaque origin: the stream page reaches nothing of Katsodi.
            <iframe
              ref={frame}
              src={frameSrc}
              title={p.streamFrameTitle}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="no-referrer"
              sandbox="allow-scripts"
            />
          ) : (
            <iframe
              ref={frame}
              src={frameSrc}
              title={p.frameTitle}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
            />
          ))}
        {canVolume && (
          <PlayerVolume
            labels={p}
            onChange={(value) => player.current?.volume?.(value)}
          />
        )}
        {blocked && !canControl && (
          // Covers the paused player so the click is a gesture on this page,
          // which is what the browser's autoplay policy requires.
          <div className="sync-join-layer">
            <button
              type="button"
              className="sync-join"
              onClick={() => {
                setBlocked(false);
                void follow(true);
              }}
            >
              <Play size={18} />
              {p.syncJoin}
            </button>
          </div>
        )}
      </div>
      <p className="sync-status" role="status">
        {canControl
          ? p.syncHost
          : playback
            ? blocked
              ? p.syncBlocked
              : p.syncFollower
            : p.syncWaiting}
      </p>
      {live && !broken && <p className="sync-status">{p.streamLive}</p>}
      {refused && (
        <p className="sync-error" role="alert">
          {p.tiktokFailed}
        </p>
      )}
      {broken && (
        <p className="sync-error" role="alert">
          {p.streamFailed}
        </p>
      )}
      {failed && (
        <p className="sync-error" role="alert">
          {p.syncFailed}
        </p>
      )}
    </>
  );
}

const VOLUME_KEY = "katsodi.player.volume";

/**
 * The player's own volume, in the corner of the picture for everyone (the
 * room's members get the provider's player without its controls). Kept
 * on this device for the next video.
 */
function PlayerVolume({
  labels,
  onChange,
}: {
  labels: { playerVolume: string; playerMute: string; playerUnmute: string };
  onChange: (value: number) => void;
}) {
  const [level, setLevel] = useState(100);
  const [before, setBefore] = useState(100);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const saved = Number(localStorage.getItem(VOLUME_KEY));
    const start =
      Number.isFinite(saved) &&
      saved >= 0 &&
      saved <= 100 &&
      localStorage.getItem(VOLUME_KEY) !== null
        ? saved
        : 100;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device.
    setLevel(start);
    if (start !== 100) onChange(start);
    // The adapter is the same for this player's life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const apply = (value: number) => {
    setLevel(value);
    onChange(value);
    localStorage.setItem(VOLUME_KEY, String(value));
  };
  return (
    <div
      className={`player-volume${open ? " is-open" : ""}`}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="player-volume-button"
        aria-label={level === 0 ? labels.playerUnmute : labels.playerMute}
        title={level === 0 ? labels.playerUnmute : labels.playerMute}
        onMouseEnter={() => setOpen(true)}
        onFocus={() => setOpen(true)}
        onClick={() => {
          if (level === 0) apply(Math.max(10, before));
          else {
            setBefore(level);
            apply(0);
          }
        }}
      >
        <KIcon name={level === 0 ? "volumeOff" : "volume"} size={20} />
      </button>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={level}
        aria-label={labels.playerVolume}
        onChange={(event) => apply(Number(event.target.value))}
        onFocus={() => setOpen(true)}
      />
    </div>
  );
}
