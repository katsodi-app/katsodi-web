"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Check, Timer, X } from "lucide-react";
import {
  cancelCountdown,
  finishCountdown,
  sendReaction,
  setRoomReady,
  startCountdown,
} from "@/lib/server/moment-actions";
import { initialResult, type ActionResult } from "@/lib/server/contracts";
import {
  countdownLeft,
  countdownStep,
  newerMoments,
  reactionEmoji,
  reactionIds,
  roomMomentsSchema,
  type ReactionId,
  type RoomMoments,
} from "@/lib/room-moments";
import { Emoji } from "./emoji";
import { useWorkspace } from "./workspace-provider";

type Flying = {
  id: string;
  reaction: ReactionId;
  user: string;
  /** Where it rises, in % of the width, and how long it takes. */
  left: number;
  seconds: number;
};
const FLY_MS = 4200;
const MAX_FLYING = 30;
/** Signals often come in bunches: one light refresh for all of them. */
const REFRESH_GAP_MS = 500;

/**
 * The room's moments: the newest of the room snapshot and the light refresh
 * that a "moment" signal asks for, and the reactions on their way up.
 */
export function useRoomMoments({
  roomId,
  fromRoom,
  userId,
}: {
  roomId: string;
  /** What the room snapshot carried; undefined before migration 3700. */
  fromRoom: RoomMoments | undefined;
  userId: string | null;
}) {
  const [held, setHeld] = useState<
    { moments: RoomMoments; at: number } | undefined
  >(() => fromRoom && { moments: fromRoom, at: performance.now() });
  const [flying, setFlying] = useState<Flying[]>([]);
  const seen = useRef(new Set<string>());
  const count = useRef(0);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  const fly = useCallback((id: string, reaction: ReactionId, user: string) => {
    const turn = count.current++;
    setFlying((list) => [
      ...list.slice(1 - MAX_FLYING),
      {
        id,
        reaction,
        user,
        // Spread across the picture without two in a row on one path.
        left: 8 + ((turn * 37) % 80),
        seconds: 3.2 + ((turn * 7) % 10) / 10,
      },
    ]);
    const timer = setTimeout(() => {
      timers.current.delete(timer);
      setFlying((list) => list.filter((item) => item.id !== id));
    }, FLY_MS);
    timers.current.add(timer);
  }, []);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const take = useCallback(
    (next: RoomMoments | undefined) => {
      if (!next) return;
      const at = performance.now();
      setHeld((current) =>
        newerMoments(current?.moments, next) === current?.moments
          ? current
          : { moments: next, at },
      );
      for (const item of next.reactions) {
        if (seen.current.has(item.id)) continue;
        seen.current.add(item.id);
        // One's own flew at the tap, before the server answered.
        if (item.user_id !== userId) fly(item.id, item.reaction, item.user_id);
      }
      if (seen.current.size > 500)
        seen.current = new Set([...seen.current].slice(-200));
    },
    [fly, userId],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new room snapshot arrived from outside React.
    take(fromRoom);
  }, [fromRoom, take]);

  const lastRefresh = useRef(-Infinity);
  const waiting = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const refresh = useCallback(() => {
    if (waiting.current || document.hidden) return;
    const wait = Math.max(
      0,
      REFRESH_GAP_MS - (performance.now() - lastRefresh.current),
    );
    waiting.current = setTimeout(async () => {
      waiting.current = undefined;
      lastRefresh.current = performance.now();
      try {
        const response = await fetch(`/api/rooms/${roomId}/moments`, {
          cache: "no-store",
        });
        if (!response.ok) return;
        const parsed = roomMomentsSchema.safeParse(await response.json());
        if (parsed.success) take(parsed.data);
      } catch {
        /* The next room refresh brings them. */
      }
    }, wait);
  }, [roomId, take]);
  useEffect(() => () => clearTimeout(waiting.current), []);

  const react = useCallback(
    async (reaction: ReactionId): Promise<ActionResult> => {
      fly(`own-${count.current}`, reaction, userId ?? "");
      const form = new FormData();
      form.set("room", roomId);
      form.set("reaction", reaction);
      return sendReaction(initialResult, form).catch(() => ({
        status: "error" as const,
        code: "failed" as const,
      }));
    },
    [fly, roomId, userId],
  );
  return { held, flying, refresh, react };
}
export type Moments = ReturnType<typeof useRoomMoments>;

const OverlayContext = createContext<ReactNode>(null);
/**
 * Everything drawn over the picture. Players sit in different frames, so
 * each frame places {@link PictureOverlay} inside itself.
 */
export function PictureOverlay() {
  return useContext(OverlayContext);
}

/** The countdown's current step, ticking between the server's answers. */
function useCountdown(held: Moments["held"]) {
  const [step, setStep] = useState<ReturnType<typeof countdownStep>>(null);
  // When zero is, on this page's clock.
  const zero = useRef<number | null>(null);
  useEffect(() => {
    const left = held && countdownLeft(held.moments, 0);
    if (held && typeof left === "number") zero.current = held.at + left;
    // Gone before zero: called off. Gone after it: the room has started, and
    // "Go!" stays its full moment.
    else if (zero.current !== null && zero.current > performance.now())
      zero.current = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    const read = () => {
      const next =
        zero.current === null
          ? null
          : countdownStep(zero.current - performance.now());
      if (next === null) clearInterval(timer);
      setStep(next);
    };
    if (zero.current !== null) timer = setInterval(read, 100);
    read();
    return () => clearInterval(timer);
  }, [held]);
  return step;
}

export function MomentsProvider({
  moments,
  roomId,
  userId,
  nameOf,
  onStarted,
  children,
}: {
  moments: Moments;
  roomId: string;
  userId: string | null;
  nameOf: (id: string) => string;
  /** The room's timeline has just been put into play. */
  onStarted: () => void;
  children: ReactNode;
}) {
  const { t } = useWorkspace();
  const m = t.moments;
  const { held, flying } = moments;
  const step = useCountdown(held);
  const countdown = held?.moments.countdown;
  // At zero: the host who started it asks first, others a moment later in
  // case that device is gone. The database lets only one of them do it.
  const started = useRef(onStarted);
  useEffect(() => {
    started.current = onStarted;
  });
  const asked = useRef("");
  const countdownId = countdown?.id;
  const startedBy = countdown?.started_by;
  useEffect(() => {
    if (!countdownId || !held || asked.current === countdownId) return;
    const left = countdownLeft(held.moments, performance.now() - held.at);
    if (left === null) return;
    const behind = startedBy === userId ? 60 : 1200;
    const timer = setTimeout(
      () => {
        asked.current = countdownId;
        const form = new FormData();
        form.set("room", roomId);
        form.set("countdown", countdownId);
        void finishCountdown(initialResult, form)
          .then(() => started.current())
          .catch(() => {});
      },
      Math.max(0, left) + behind,
    );
    return () => clearTimeout(timer);
  }, [countdownId, startedBy, held, roomId, userId]);
  const overlay = useMemo(
    () => (
      <div className="moment-overlay">
        <div className="moment-reactions" aria-hidden="true">
          {flying.map((item) => (
            <span
              key={item.id}
              className="moment-reaction"
              style={
                {
                  left: `${item.left}%`,
                  "--fly": `${item.seconds}s`,
                } as CSSProperties
              }
            >
              <Emoji char={reactionEmoji[item.reaction]} label="" eager />
              {item.user !== userId && <small>{nameOf(item.user)}</small>}
            </span>
          ))}
        </div>
        {step !== null && (
          <div className="moment-countdown" role="status">
            <strong key={step}>
              {step === "ready" ? m.getReady : step === "go" ? m.go : step}
            </strong>
          </div>
        )}
      </div>
    ),
    // nameOf is rebuilt with every room refresh; the names here live 4 s.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flying, step, userId, m],
  );
  return (
    <OverlayContext.Provider value={overlay}>
      {children}
    </OverlayContext.Provider>
  );
}

/**
 * Reports once per video that this device has it loaded. The room's page can
 * be a moment ahead of the database (or behind), so a refusal is retried once.
 */
export function useReadyReport(roomId: string, enabled: boolean) {
  const sent = useRef("");
  return useCallback(
    (source: string) => {
      if (!enabled || !source || sent.current === source) return;
      sent.current = source;
      const report = async (again: boolean) => {
        const form = new FormData();
        form.set("room", roomId);
        form.set("source", source);
        form.set("ready", "1");
        const result = await setRoomReady(initialResult, form).catch(
          () => initialResult,
        );
        if (result.status !== "success" && again && sent.current === source)
          setTimeout(() => void report(false), 3000);
      };
      void report(true);
    },
    [enabled, roomId],
  );
}

/** Under the picture: reactions, who is ready, and the hosts' 3-2-1. */
export function MomentBar({
  moments,
  roomId,
  source,
  memberIds,
  userId,
  nameOf,
  canHost,
  automatic,
  onChanged,
}: {
  moments: Moments;
  roomId: string;
  /** The room's current video; empty when there is nothing to start. */
  source: string;
  /** People in the room now, without bots. */
  memberIds: string[];
  userId: string | null;
  nameOf: (id: string) => string;
  canHost: boolean;
  /** The room starts and stops the player, which also reports itself ready. */
  automatic: boolean;
  onChanged: () => void;
}) {
  const { t } = useWorkspace();
  const m = t.moments;
  const { held, react, refresh } = moments;
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const step = useCountdown(held);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  if (!held) return null;
  const ready = new Set(held.moments.ready);
  const readyHere = memberIds.filter((id) => ready.has(id));
  const waiting = memberIds.filter((id) => !ready.has(id));
  const mine = !!userId && ready.has(userId);
  const counting = step !== null && step !== "go";
  const run = async (
    action: (prev: ActionResult, form: FormData) => Promise<ActionResult>,
    fields: Record<string, string>,
  ) => {
    setBusy(true);
    const form = new FormData();
    form.set("room", roomId);
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    const result = await action(initialResult, form).catch(() => null);
    setBusy(false);
    setNotice(
      result?.status === "success"
        ? ""
        : result?.code === "rateLimit"
          ? m.slow
          : m.failed,
    );
    refresh();
    onChanged();
  };
  return (
    <section className="moment-bar" aria-label={m.title}>
      <div className="moment-buttons" role="group" aria-label={m.react}>
        {reactionIds.map((id) => (
          <button
            key={id}
            type="button"
            aria-label={m[`reaction_${id}`]}
            title={m[`reaction_${id}`]}
            onClick={() =>
              void react(id).then((result) => {
                if (result.status === "error")
                  setNotice(result.code === "rateLimit" ? m.slow : m.failed);
              })
            }
          >
            <Emoji char={reactionEmoji[id]} label="" />
          </button>
        ))}
      </div>
      {source && (
        <div className="moment-start">
          <details className="moment-ready">
            <summary>
              <Check size={15} aria-hidden="true" />
              {m.readyCount
                .replace("{ready}", String(readyHere.length))
                .replace("{all}", String(memberIds.length))}
            </summary>
            <div className="moment-ready-list">
              <p>{automatic ? m.readyHint : m.readyManualHint}</p>
              <ul>
                {[...readyHere, ...waiting].map((id) => (
                  <li key={id} data-ready={ready.has(id)}>
                    {nameOf(id)}
                    <small>{ready.has(id) ? m.ready : m.loading}</small>
                  </li>
                ))}
              </ul>
            </div>
          </details>
          {!automatic && (
            <button
              type="button"
              className="button button-secondary button-small"
              aria-pressed={mine}
              disabled={busy}
              onClick={() =>
                void run(setRoomReady, { source, ready: mine ? "0" : "1" })
              }
            >
              {mine ? m.notReady : m.imReady}
            </button>
          )}
          {canHost &&
            (counting ? (
              <button
                type="button"
                className="button button-secondary button-small"
                disabled={busy}
                onClick={() => void run(cancelCountdown, {})}
              >
                <X size={15} />
                {m.cancel}
              </button>
            ) : (
              <button
                type="button"
                className="button button-primary button-small"
                disabled={busy}
                title={automatic ? m.startHint : m.startManualHint}
                onClick={() => void run(startCountdown, { source })}
              >
                <Timer size={15} />
                {m.start}
              </button>
            ))}
        </div>
      )}
      {notice && (
        <p className="moment-notice" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
