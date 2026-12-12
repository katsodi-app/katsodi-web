"use client";
import { useEffect, useRef, useState, type RefObject } from "react";
import { z } from "zod";
import { useWorkspace } from "./workspace-provider";
import { KIcon } from "./icons/k-icon";

const lyricsSchema = z
  .object({
    synced: z
      .array(z.object({ time: z.number(), text: z.string().max(300) }))
      .max(1000),
    plain: z.string().max(20000).nullable(),
    instrumental: z.boolean(),
  })
  .nullable();
type Lyrics = z.infer<typeof lyricsSchema>;

/** Each track's offset in seconds while the tab is open (+ shows the words later). */
const shifts = new Map<string, number>();
const WORDS_KEY = "katsodi:lyrics-words";
const STEP = 0.5;

/** The line being sung at `position`: the last one whose time has come. */
export function lineAt(lines: { time: number }[], position: number) {
  let found = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].time <= position + 0.25) found = i;
    else break;
  }
  return found;
}

/** "+0.5 s", "−1.0 s", "0.0 s". */
export function shiftLabel(shift: number) {
  if (shift === 0) return "0.0 s";
  return `${shift > 0 ? "+" : "−"}${Math.abs(shift).toFixed(1)} s`;
}

/**
 * The lyrics of a music room's track (LRCLIB through /api/lyrics), with
 * Liner's tools as in the apps: lines or word by word, find again, the
 * offset (− 0.0 s +) and "wrong lyrics" to LRCLIB. Timed lines follow the
 * player's position when it can be read (`clock`).
 */
export function RoomLyrics({
  title,
  artist,
  duration,
  clock,
}: {
  title: string;
  artist: string;
  duration: number | null;
  clock: RefObject<(() => Promise<number>) | null>;
}) {
  const { t } = useWorkspace();
  const n = t.native;
  const key = `${title}|${artist}`;
  const [reload, setReload] = useState(0);
  const [state, setState] = useState<{
    key: string;
    lyrics: Lyrics;
    done: boolean;
  }>({ key: "", lyrics: null, done: false });
  const [words, setWords] = useState(true);
  const [shift, setShift] = useState(0);
  const [position, setPosition] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device.
      setWords(localStorage.getItem(WORDS_KEY) !== "lines");
    } catch {
      // Private mode: word by word, as by default.
    }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- each track keeps its own offset.
    setShift(shifts.get(key) ?? 0);
  }, [key]);

  useEffect(() => {
    const controller = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a new track starts loading.
    setState({ key, lyrics: null, done: false });
    const query = new URLSearchParams({ title, artist });
    if (duration) query.set("duration", String(Math.round(duration)));
    fetch(`/api/lyrics?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const parsed = lyricsSchema.safeParse(data?.lyrics ?? null);
        setState({
          key,
          lyrics: parsed.success ? parsed.data : null,
          done: true,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ key, lyrics: null, done: true });
      });
    return () => controller.abort();
  }, [key, title, artist, duration, reload]);

  const lyrics = state.key === key ? state.lyrics : null;
  const done = state.key === key && state.done;
  const synced = lyrics?.synced ?? [];

  // Reads the player's position four times a second while there are timed lines.
  useEffect(() => {
    if (!synced.length) return;
    let alive = true;
    const tick = () => {
      const read = clock.current;
      if (!read) return setPosition(null);
      read()
        .then((value) => {
          if (alive && Number.isFinite(value)) setPosition(value);
        })
        .catch(() => undefined);
    };
    tick();
    const timer = window.setInterval(tick, 250);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [synced.length, clock]);

  const at = position === null ? null : position - shift;
  const current = at === null ? -1 : lineAt(synced, at);

  // The sung line stays a third of the way down the list.
  useEffect(() => {
    const box = list.current;
    const line = box?.children[current] as HTMLElement | undefined;
    if (!box || !line) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({
      top: line.offsetTop - box.offsetTop - box.clientHeight * 0.3,
      behavior: still ? "auto" : "smooth",
    });
  }, [current]);

  const nudge = (delta: number) => {
    const next = Math.max(
      -30,
      Math.min(30, Math.round((shift + delta) * 10) / 10),
    );
    shifts.set(key, next);
    setShift(next);
  };
  const toggleWords = () => {
    const next = !words;
    setWords(next);
    try {
      localStorage.setItem(WORDS_KEY, next ? "words" : "lines");
    } catch {
      // Not remembered in private mode; it still switches.
    }
  };
  const search = `https://lrclib.net/search/${encodeURIComponent(`${artist} ${title}`.trim())}`;

  return (
    <section className="room-lyrics" aria-label={n.musicRoomLyrics}>
      <header>
        <h3>
          <KIcon name="music" size={16} filled />
          {n.musicRoomLyrics}
        </h3>
        <div
          className="lyrics-tools"
          role="toolbar"
          aria-label={n.musicRoomLyrics}
        >
          {synced.length > 0 && (
            <button
              type="button"
              className="lyrics-mode"
              aria-pressed={words}
              onClick={toggleWords}
            >
              {words ? n.lyricsModeWords : n.lyricsModeLines}
            </button>
          )}
          <button
            type="button"
            className="lyrics-tool"
            aria-label={n.lyricsReload}
            title={n.lyricsReload}
            disabled={!done}
            onClick={() => setReload((value) => value + 1)}
          >
            <KIcon name="undo" size={16} />
          </button>
          {synced.length > 0 && (
            <>
              <button
                type="button"
                className="lyrics-tool"
                aria-label={n.lyricsEarlier}
                title={n.lyricsEarlier}
                onClick={() => nudge(-STEP)}
              >
                <KIcon name="minimize" size={16} />
              </button>
              <output
                className={`lyrics-shift${shift === 0 ? "" : " is-set"}`}
                aria-label={n.lyricsOffset}
              >
                {shiftLabel(shift)}
              </output>
              <button
                type="button"
                className="lyrics-tool"
                aria-label={n.lyricsLater}
                title={n.lyricsLater}
                onClick={() => nudge(STEP)}
              >
                <KIcon name="plus" size={16} />
              </button>
            </>
          )}
          <a
            className="lyrics-tool"
            href={search}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={n.lyricsReport}
            title={n.lyricsReport}
          >
            <KIcon name="info" size={16} />
          </a>
        </div>
      </header>
      {!done ? (
        <p className="lyrics-note" role="status">
          {n.lyricsLoading}
        </p>
      ) : !lyrics ? (
        <p className="lyrics-note">{n.lyricsNone}</p>
      ) : lyrics.instrumental ? (
        <p className="lyrics-note">{n.lyricsInstrumental}</p>
      ) : synced.length ? (
        <ol
          ref={list}
          className={`lyrics-lines${position === null ? " is-unsynced" : ""}`}
        >
          {synced.map((line, index) => {
            const sung = index === current;
            const text = line.text || "♪";
            if (!sung || !words || at === null)
              return (
                <li
                  key={`${line.time}-${index}`}
                  className={
                    sung ? "is-sung" : index < current ? "is-past" : ""
                  }
                  aria-current={sung || undefined}
                >
                  {text}
                </li>
              );
            const end = synced[index + 1]?.time ?? line.time + 5;
            const fraction = Math.max(
              0,
              Math.min(1, (at - line.time) / Math.max(0.1, end - line.time)),
            );
            // Lit by letters, so long words take longer.
            const total = Math.max(1, text.length);
            let seen = 0;
            return (
              <li
                key={`${line.time}-${index}`}
                className="is-sung is-words"
                aria-current
              >
                {text.split(" ").map((word, w) => {
                  const lit = seen / total < fraction;
                  seen += word.length + 1;
                  return (
                    <span key={w} className={lit ? "is-lit" : undefined}>
                      {w > 0 ? " " : ""}
                      {word}
                    </span>
                  );
                })}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="lyrics-plain">{lyrics.plain}</p>
      )}
      {done && lyrics && <small>{n.lyricsSource}</small>}
    </section>
  );
}
