"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { Play } from "lucide-react";
import { updatePlayback } from "@/lib/server/room-actions";
import { initialResult } from "@/lib/server/contracts";
import {
  catchUpRate,
  drifted,
  expectedPosition,
  fixGap,
  nextLead,
  REVERT_GAP_MS,
  seekAway,
  seekJump,
  SETTLE_MS,
  SLOW_LOAD_MS,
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
import { PictureOverlay } from "./room-moments";
import { STREAM_PAGE } from "@/lib/stream-page";
import { seconds, syncLog, syncLogSample } from "@/lib/sync-log";

/** Programmatic changes are ignored as user actions for this long. */
const SUPPRESS_MS = 2500;

/**
 * An official provider player (YouTube, Vimeo or SoundCloud) bound to the
 * room's server-side timeline.
 * - Hosts (owner/moderators) use the provider's own controls; their seeks,
 *   end, and a play or pause the room does not have yet are published.
 * - Everyone follows (hosts too: a host's device that buffered catches up
 *   rather than pulling the room back): re-synced on every new state; further
 *   than DRIFT_TOLERANCE (3 s) off, a seek aimed ahead by the learned lead,
 *   the wait between seeks growing while they do not help; closer, the gap
 *   stays (or a slightly faster or slower speed where the player has one).
 *   A host's jump that lands where the room is (its own catch-up seek) is
 *   not published. A member's own play, pause or seek is undone, also right
 *   after a sync.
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
  personal = false,
  clock,
  onReady,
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
  /**
   * Plays for this person only (a music room where everyone has their own
   * player): nothing is published or followed, and it starts by itself.
   */
  personal?: boolean;
  /** Set to a reader of the player's position while it is ready (lyrics follow it). */
  clock?: RefObject<(() => Promise<number>) | null>;
  /** The player has this source loaded (the room shows who is ready). */
  onReady?: (source: string) => void;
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
  // Loads the player again from scratch (one that hangs): a new frame.
  const [attempt, setAttempt] = useState(0);
  // Still loading after SLOW_LOAD_MS: offer to load again and support.
  const loadKey = `${frameSrc}#${attempt}`;
  const [slowFor, setSlowFor] = useState<string | null>(null);
  useEffect(() => {
    if (ready) return;
    const timer = window.setTimeout(() => setSlowFor(loadKey), SLOW_LOAD_MS);
    return () => window.clearTimeout(timer);
  }, [ready, loadKey]);
  const slow = !ready && slowFor === loadKey;
  useEffect(() => {
    if (ready && !personal) onReady?.(roomUrl);
  }, [ready, personal, roomUrl, onReady]);
  // Latest props for handlers registered once.
  const latest = useRef({
    playback,
    receivedAt,
    canControl,
    roomId,
    roomUrl,
    onEnded,
    personal,
  });
  useEffect(() => {
    latest.current = {
      playback,
      receivedAt,
      canControl,
      roomId,
      roomUrl,
      onEnded,
      personal,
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
  const near = useRef(false);
  // Catch-up seeks in a row that left the player out of reach.
  const misses = useRef(0);
  const lastRevert = useRef(-Infinity);
  // The play or pause this client last asked its player for, and whether the
  // player has been seen in it since: a change after that is the person's own.
  const commanded = useRef<{ play: boolean; at: number } | null>(null);
  const reached = useRef(false);
  const command = (play: boolean) => {
    commanded.current = { play, at: performance.now() };
    reached.current = false;
  };
  const ownChange = (playing: boolean) =>
    reached.current &&
    commanded.current !== null &&
    commanded.current.play !== playing;
  const rate = useRef(1);
  const setRate = (value: number) => {
    if (value === rate.current) return;
    syncLog(`do speed ${seconds(value)}`);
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
    if (!target || latest.current.personal) return;
    inFlight.current += 1;
    try {
      const position = Math.max(0, await target.time());
      syncLog(`do publish ${state} ${seconds(position)}`);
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
    const needsSeek =
      !target.live?.() && drifted(current, expected, state.state === "paused");
    const needsState = (state.state === "playing") !== playing;
    if (!force && !needsSeek && !needsState) return;
    setRate(1);
    // Only this client's own seek or play/pause needs its events ignored. A
    // host's own state can come back with a room refresh before the publish
    // call returns; suppressing then would swallow the host's next seek.
    if (!needsSeek && !needsState) return;
    syncLog(
      `do ${needsSeek ? `seek ${seconds(expected + (state.state === "playing" ? lead.current : 0))}, ` : ""}${state.state === "playing" ? "play" : "pause"} after room (player ${seconds(current)}, room ${seconds(expected)}, host ${latest.current.canControl})`,
    );
    suppressUntil.current = Date.now() + SUPPRESS_MS;
    command(state.state === "playing");
    if (needsSeek) {
      const ahead = state.state === "playing" ? lead.current : 0;
      measureLead.current = state.state === "playing";
      near.current = false;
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
      // A play or pause after the player had reached what this client asked
      // for is the person's own, even right after a catch-up seek.
      const own =
        (event === "play" || event === "pause") && ownChange(event === "play");
      if (
        !latest.current.canControl ||
        (Date.now() < suppressUntil.current && !own)
      )
        return;
      if (event === "play" || event === "pause") {
        commanded.current = { play: event === "play", at: performance.now() };
        reached.current = true;
      }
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
      } else if (event === "seek" && sampled) {
        // Only a seek away from where the room is: this client's own
        // catch-up seek can finish after the suppression.
        void sampled.time().then((position) => {
          const { playback: state, receivedAt } = latest.current;
          if (seekAway(position, state, performance.now() - receivedAt))
            void publish(sampled.playing() ? "playing" : "paused");
        });
      }
    };
    createAdapter(kind, frame.current, onEvent, {
      src,
      controls: latest.current.canControl,
    })
      .then((adapter) => {
        if (!alive) return adapter.destroy();
        player.current = adapter;
        if (clock) clock.current = () => adapter.time();
        setLive(!!adapter.live?.());
        setCanVolume(!!adapter.volume);
        setReady(true);
        // A track picked for oneself plays at once (a blocked autoplay
        // shows the usual button).
        if (latest.current.personal)
          void adapter.play().then((started) => {
            if (!started && alive) setBlocked(true);
          });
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
      if (clock) clock.current = null;
    };
    // publish/follow read refs only; the adapter is created once per iframe
    // (a stream also once per link, which the stream page receives by message).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the clock ref is stable.
  }, [kind, frameSrc, src, attempt]);

  // Apply each new server state (another host's action, or the host's own
  // state from a previous visit).
  const version = playback?.updated_at;
  useEffect(() => {
    if (version && playback)
      syncLog(
        `room ${playback.state} at ${seconds(playback.position)} (changed ${version})`,
      );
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
      syncLogSample(() => {
        const { playback: room, receivedAt: got } = latest.current;
        const where = room ? expectedPosition(room, at - got) : null;
        return `player ${playing ? "playing" : "paused"} at ${seconds(position)} room ${seconds(where)} gap ${seconds(where === null ? null : where - position)} speed ${seconds(rate.current)}`;
      });
      const changed = !!last && last.playing !== playing;
      // A member's play or pause after the player had reached the room's state
      // is undone even right after a sync.
      const own = changed && ownChange(playing);
      const asked = commanded.current;
      if (asked && asked.play === playing && at - asked.at >= SETTLE_MS)
        reached.current = true;
      if (Date.now() < suppressUntil.current && !own) return;
      const { playback: state, receivedAt, canControl } = latest.current;
      const jumped = !!last && !target.live?.() && seekJump(last, position, at);
      if (canControl && jumped && seekAway(position, state, at - receivedAt)) {
        void publish(playing ? "playing" : "paused");
        return;
      }
      if (!state) return;
      // A host is never pulled back to the state its own publish replaces.
      if (canControl && awaitingOwn(state.updated_at)) return;
      const roomPlaying = state.state === "playing";
      if (roomPlaying !== playing) {
        // A member's own play or pause comes back; a host's was published.
        if (
          !canControl &&
          (changed || at - lastRevert.current >= REVERT_GAP_MS)
        ) {
          lastRevert.current = at;
          await follow(true);
        }
        return;
      }
      if (target.live?.()) return;
      const expected = expectedPosition(state, at - receivedAt);
      if (!roomPlaying) {
        // A member's seek while the room is paused goes back to its frame.
        if (!canControl && jumped && drifted(position, expected, true)) {
          syncLog(
            `do seek ${seconds(expected)} after player (member moved a paused room)`,
          );
          suppressUntil.current = Date.now() + SUPPRESS_MS;
          target.seek(expected);
        }
        return;
      }
      const drift = expected - position;
      // A jump from out of reach is a catch-up seek landing, or the player
      // correcting itself: not a member's seek.
      const wasNear = near.current;
      near.current = !drifted(position, expected);
      if (measureLead.current) {
        // The first sample after a seek: what it missed by, and whether it helped.
        measureLead.current = false;
        lead.current = nextLead(lead.current, drift);
        misses.current = drifted(position, expected) ? misses.current + 1 : 0;
      }
      if (drifted(position, expected)) {
        // A member who moved the player away comes back at once; otherwise
        // seeks wait, longer after each one that did not help.
        const memberSeek = !canControl && jumped && wasNear;
        if (!memberSeek && at - lastFix.current < fixGap(misses.current))
          return;
        lastFix.current = at;
        syncLog(
          `do seek ${seconds(expected + lead.current)} after player (gap ${seconds(drift)}, misses ${misses.current}, member seek ${memberSeek})`,
        );
        suppressUntil.current = Date.now() + SUPPRESS_MS;
        command(true);
        measureLead.current = true;
        setRate(1);
        target.seek(expected + lead.current);
        return;
      }
      if (Math.abs(drift) <= 1) misses.current = 0;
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
              key={attempt}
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
              key={attempt}
              ref={frame}
              src={frameSrc}
              title={p.frameTitle}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
            />
          ))}
        <PictureOverlay />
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
        {personal
          ? t.network.playingForMe
          : canControl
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
      {slow && !failed && !broken && !refused && (
        <div className="sync-slow" role="status">
          <p>{p.slowLoad}</p>
          <div className="sync-slow-actions">
            <button
              type="button"
              className="button button-primary button-small"
              onClick={() => {
                setReady(false);
                setAttempt((n) => n + 1);
              }}
            >
              {p.slowLoadRetry}
            </button>
            <a
              className="button button-secondary button-small"
              href="/contact"
              target="_blank"
              rel="noopener"
            >
              {p.slowLoadSupport}
            </a>
          </div>
        </div>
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
