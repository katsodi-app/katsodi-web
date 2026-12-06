"use client";
import { useEffect, useRef, useState } from "react";
import { addToQueue } from "@/lib/server/room-actions";
import { initialResult } from "@/lib/server/contracts";
import type { VideoHit } from "@/lib/server/video-search";
import type { QueueItem } from "@/lib/server/network-data";
import { KIcon } from "./icons/k-icon";
import { useWorkspace } from "./workspace-provider";

type SearchState =
  | { phase: "idle" }
  | { phase: "short" }
  | { phase: "loading" }
  | { phase: "done"; videos: VideoHit[] }
  | { phase: "failed" }
  | { phase: "signin" };

/**
 * Where else to look (opened on this device: VK Video searches only for a
 * signed-in person, and search engines refuse programs, so the server does
 * not search them).
 */
export function elsewhereLinks(query: string) {
  const q = encodeURIComponent(query.trim());
  return [
    {
      key: "vk",
      url: q ? `https://vkvideo.ru/?q=${q}` : "https://vkvideo.ru/",
    },
    {
      key: "yandex",
      url: q
        ? `https://yandex.ru/video/search?text=${q}`
        : "https://yandex.ru/video/",
    },
    {
      key: "web",
      url: q
        ? `https://www.google.com/search?tbm=vid&q=${q}`
        : "https://www.google.com/",
    },
  ] as const;
}

function duration(seconds: number) {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = seconds % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/**
 * The room's Search tab: videos from YouTube and Rutube (the same lookup as
 * the apps); a click puts one in the room's queue, which every member may
 * do. Starting it stays with the host, as with any queued link. Under the
 * results: VK Video, Yandex Video and Google with the same words, opened on
 * this device, and where to paste what is found there.
 */
export function RoomSearch({
  roomId,
  queue,
  active,
  onAdded,
}: {
  roomId: string;
  queue: QueueItem[] | undefined;
  /** The tab is on screen: focus the field once. */
  active: boolean;
  onAdded: () => void;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const [query, setQuery] = useState("");
  const [state, setState] = useState<SearchState>({ phase: "idle" });
  const [adding, setAdding] = useState("");
  const [added, setAdded] = useState<string[]>([]);
  const [failed, setFailed] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    if (active) field.current?.focus({ preventScroll: true });
  }, [active]);
  useEffect(() => () => request.current?.abort(), []);
  const queued = new Set([...(queue ?? []).map((item) => item.url), ...added]);

  async function search(text: string) {
    const q = text.trim();
    request.current?.abort();
    if (q.length < 2) return setState({ phase: q ? "short" : "idle" });
    const controller = new AbortController();
    request.current = controller;
    setState({ phase: "loading" });
    try {
      const response = await fetch(
        `/api/search/videos?q=${encodeURIComponent(q)}`,
        { cache: "no-store", signal: controller.signal },
      );
      if (response.status === 401) return setState({ phase: "signin" });
      if (!response.ok) return setState({ phase: "failed" });
      const data = (await response.json()) as { videos?: VideoHit[] };
      setState({ phase: "done", videos: data.videos ?? [] });
    } catch (error) {
      if ((error as Error).name !== "AbortError") setState({ phase: "failed" });
    }
  }

  async function add(video: VideoHit) {
    setAdding(video.url);
    setFailed("");
    const form = new FormData();
    form.set("room", roomId);
    form.set("url", video.url);
    const result = await addToQueue(initialResult, form).catch(() => null);
    setAdding("");
    if (result?.status === "success") {
      setAdded((list) => [...list, video.url]);
      onAdded();
    } else setFailed(video.url);
  }

  return (
    <section className="room-search" aria-labelledby="room-search-title">
      <header>
        <h2 id="room-search-title">{n.searchTabTitle}</h2>
        <p>{n.searchTabHint}</p>
      </header>
      <form
        className="room-search-form"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          void search(query);
        }}
      >
        <label className="sr-only" htmlFor="room-search-field">
          {n.searchTabTitle}
        </label>
        <KIcon name="search" size={17} />
        <input
          ref={field}
          id="room-search-field"
          type="search"
          value={query}
          maxLength={120}
          autoComplete="off"
          placeholder={n.searchTabPlaceholder}
          onChange={(event) => setQuery(event.target.value)}
        />
        <button className="button button-primary button-small">
          {n.stageSearch}
        </button>
      </form>
      <div role="status" aria-live="polite" className="room-search-status">
        {state.phase === "short" && <p>{n.searchTabShort}</p>}
        {state.phase === "loading" && <p>{n.mediaChecking}</p>}
        {state.phase === "failed" && <p>{n.searchTabFailed}</p>}
        {state.phase === "signin" && <p>{n.searchTabSignIn}</p>}
        {state.phase === "done" && !state.videos.length && (
          <p>{n.searchTabEmpty}</p>
        )}
      </div>
      {state.phase === "done" && state.videos.length > 0 && (
        <ul className="room-search-results">
          {state.videos.map((video) => {
            const inQueue = queued.has(video.url);
            return (
              <li key={video.url}>
                <button
                  type="button"
                  className="room-search-hit"
                  disabled={inQueue || adding === video.url}
                  aria-label={`${inQueue ? n.searchTabAdded : n.searchTabAdd}: ${video.title}`}
                  onClick={() => void add(video)}
                >
                  <span className="room-search-cover">
                    {video.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element -- remote platform thumbnail.
                      <img
                        src={video.cover}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <KIcon name="video" size={28} />
                    )}
                    {video.live ? (
                      <em className="is-live">{n.searchTabLive}</em>
                    ) : video.duration > 0 ? (
                      <em>{duration(video.duration)}</em>
                    ) : null}
                  </span>
                  <span className="room-search-text">
                    <strong>{video.title}</strong>
                    <small>
                      {video.author}
                      {video.author ? " · " : ""}
                      {video.source === "youtube" ? "YouTube" : "Rutube"}
                    </small>
                    <span className="room-search-add">
                      <KIcon name={inQueue ? "check" : "plus"} size={14} />
                      {inQueue ? n.searchTabAdded : n.searchTabAdd}
                    </span>
                  </span>
                </button>
                {failed === video.url && (
                  <p className="error" role="alert">
                    {n.failed}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {state.phase !== "loading" && (
        <section
          className="room-search-elsewhere"
          aria-labelledby="room-search-elsewhere"
        >
          <h3 id="room-search-elsewhere">{n.searchTabElsewhere}</h3>
          <p>{n.searchTabElsewhereHint}</p>
          <div className="room-search-elsewhere-links">
            {elsewhereLinks(query).map((link) => (
              <a
                key={link.key}
                className="button button-secondary button-small"
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                <KIcon
                  name={link.key === "web" ? "globe" : "video"}
                  size={15}
                />
                {link.key === "vk"
                  ? n.searchTabVk
                  : link.key === "yandex"
                    ? n.searchTabYandex
                    : n.searchTabWeb}
              </a>
            ))}
          </div>
          <small>{n.searchTabElsewhereWhy}</small>
        </section>
      )}
      <p className="room-search-note">{n.searchTabMembersHint}</p>
    </section>
  );
}
