"use client";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, RotateCw, Film } from "lucide-react";
import {
  knownPlayer,
  readPlayerResolution,
  type PlayerResolution,
} from "@/lib/player";
import { useWorkspace } from "./workspace-provider";
import {
  formatDuration,
  mediaDetailsSchema,
  type MediaDetails,
} from "@/lib/media";
import { SyncedPlayer } from "./synced-player";
import { syncSource, type PlaybackState } from "@/lib/playback";
import { ExternalMedia, hostLabel } from "./external-media";
import { adapterKind } from "@/lib/player-adapters";
import { StreamPlayer } from "./stream-player";
import { RoomLyrics } from "./room-lyrics";
import { PictureOverlay } from "./room-moments";
/** Shared-timeline inputs from a server room; absent in local drafts. */
export type PlayerSync = {
  /** The room's stored source string, compared exactly by the server. */
  roomUrl: string;
  /** undefined: sync unavailable; null: nobody has started playback yet. */
  playback: PlaybackState | null | undefined;
  receivedAt: number;
  canControl: boolean;
  /** Host only: the synced player reached the end of the media. */
  onEnded?: () => void;
  /**
   * A music room where everyone plays for themselves: the same player, but
   * nothing is sent to or taken from the room; it starts on its own.
   */
  personal?: boolean;
  /** The synced player has this source loaded and can start. */
  onReady?: (source: string) => void;
};
export function RoomPlayer({
  url,
  roomId,
  sync,
  lyrics = false,
}: {
  url: string;
  roomId?: string;
  sync?: PlayerSync;
  /** A music room: the track's lyrics under the player. */
  lyrics?: boolean;
}) {
  const { t } = useWorkspace();
  const p = t.player;
  const [resolution, setResolution] = useState<PlayerResolution>(() =>
    knownPlayer(url),
  );
  const [retry, setRetry] = useState(0);
  // Reads the synced player's position (the lyrics follow it).
  const clock = useRef<(() => Promise<number>) | null>(null);
  // "Now playing" details from the provider's official oEmbed (shared rooms).
  const [details, setDetails] = useState<MediaDetails | null>(null);
  // The track that plays here, as the room stores it (in a room where
  // everyone plays their own, this person's pick from the queue).
  const stored = sync?.roomUrl ?? "";
  useEffect(() => {
    if (!roomId) return;
    const controller = new AbortController();
    fetch(
      `/api/rooms/${roomId}/media${stored ? `?url=${encodeURIComponent(stored)}` : ""}`,
      {
        cache: "no-store",
        signal: controller.signal,
      },
    )
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        const parsed = mediaDetailsSchema.nullable().safeParse(data?.details);
        setDetails(parsed.success ? parsed.data : null);
      })
      .catch(() => setDetails(null));
    return () => controller.abort();
  }, [url, roomId, stored]);
  useEffect(() => {
    if (knownPlayer(url).kind !== "discover" || !roomId) return;
    const controller = new AbortController();
    let active = true;
    fetch(`/api/rooms/${roomId}/player`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error("unavailable");
        const data = readPlayerResolution(await response.json());
        if (!data) throw Error("invalid_player");
        if (active) setResolution(data);
      })
      .catch(() => {
        if (active)
          setResolution({
            kind: "external",
            reason: "unavailable",
            sync: false,
          });
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [url, roomId, retry]);
  // Sync only when the room's source and the resolved player agree on the
  // same provider (YouTube, Vimeo, SoundCloud, VK) or on a direct stream
  // the server read as clear.
  const kind =
    resolution.kind === "iframe"
      ? adapterKind(resolution.src)
      : resolution.kind === "stream"
        ? ("stream" as const)
        : null;
  const synced =
    !!sync &&
    !!roomId &&
    !!kind &&
    (resolution.kind === "iframe" || resolution.kind === "stream") &&
    sync.playback !== undefined &&
    syncSource(sync.roomUrl) === kind;
  return (
    <section className="room-player" aria-label={p.title}>
      <header>
        <span>
          <Film size={17} />
          {p.title}
        </span>
        <span className="pill">
          {resolution.kind === "iframe" &&
          resolution.presentation === "source-page"
            ? p.originalPage
            : resolution.kind === "stream"
              ? p.stream
              : resolution.kind === "iframe" || resolution.kind === "video"
                ? p.embedded
                : resolution.kind === "discover"
                  ? p.discovery
                  : p.notAvailable}
        </span>
      </header>
      {details && (
        <div className="now-playing" aria-label={p.nowPlaying}>
          {details.thumbnail && (
            // eslint-disable-next-line @next/next/no-img-element -- remote provider cover, not optimized by Next.
            <img
              src={details.thumbnail}
              alt=""
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
            />
          )}
          <div>
            <strong title={details.title}>{details.title}</strong>
            <span>
              {[
                details.author,
                details.provider,
                details.duration !== null
                  ? formatDuration(details.duration)
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </div>
      )}
      {synced &&
      (resolution.kind === "iframe" || resolution.kind === "stream") ? (
        <ExternalMedia provider={hostLabel(resolution.src)}>
          <SyncedPlayer
            key={`${resolution.src}:${sync.canControl}:${!!sync.personal}`}
            kind={kind}
            src={resolution.src}
            roomId={roomId}
            roomUrl={sync.roomUrl}
            playback={sync.playback ?? null}
            receivedAt={sync.receivedAt}
            canControl={sync.canControl}
            onEnded={sync.onEnded}
            personal={sync.personal}
            onReady={sync.onReady}
            clock={clock}
          />
        </ExternalMedia>
      ) : resolution.kind === "iframe" ? (
        <ExternalMedia provider={hostLabel(resolution.src)}>
          <div
            className={`room-player-frame${kind === "tiktok" ? " is-vertical" : ""}`}
          >
            <iframe
              key={`${resolution.src}:${retry}`}
              src={resolution.src}
              title={p.frameTitle}
              allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
              onError={() =>
                setResolution({
                  kind: "external",
                  reason: "unavailable",
                  sync: false,
                })
              }
            />
            <PictureOverlay />
          </div>
        </ExternalMedia>
      ) : resolution.kind === "stream" ? (
        // Without the room's timeline (it could not be read): each person
        // plays the stream on their own.
        <ExternalMedia provider={resolution.provider}>
          <StreamPlayer src={resolution.src} />
        </ExternalMedia>
      ) : resolution.kind === "video" ? (
        <div className="room-player-frame">
          <video
            key={retry}
            controls
            playsInline
            preload="metadata"
            src={resolution.src}
            aria-label={p.frameTitle}
            onError={() =>
              setResolution({
                kind: "external",
                reason: "unavailable",
                sync: false,
              })
            }
          />
          <PictureOverlay />
        </div>
      ) : (
        <div className="player-state" role="status">
          <Film size={38} />
          <h2>
            {resolution.kind === "discover" && roomId
              ? p.finding
              : p.notAvailable}
          </h2>
          <p>
            {resolution.kind === "discover"
              ? roomId
                ? p.findingHint
                : p.sharedOnly
              : p[resolution.reason]}
          </p>
        </div>
      )}
      {lyrics && details && (
        <RoomLyrics
          title={details.title}
          artist={details.author ?? ""}
          duration={details.duration}
          clock={clock}
        />
      )}
      <footer>
        {resolution.kind === "iframe" &&
          resolution.presentation === "source-page" && (
            <p>{p.sourcePageHint}</p>
          )}
        {!synced && <p>{p.independent}</p>}
        <div>
          <a
            className="text-link"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {p.openSource}
            <ExternalLink size={15} />
          </a>
          {roomId && (
            <button
              className="text-link"
              onClick={() => {
                setResolution(knownPlayer(url));
                setRetry((value) => value + 1);
              }}
            >
              <RotateCw size={15} />
              {p.retry}
            </button>
          )}
        </div>
        <small>{p.providerNotice}</small>
      </footer>
    </section>
  );
}
