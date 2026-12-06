"use client";
import { useEffect, useState } from "react";
import { AlertCircle, ExternalLink, Loader2, RotateCw } from "lucide-react";
import {
  canQueue,
  clients,
  detectMedia,
  type Client,
  type ClientSupport,
  type Limitation,
  type MediaScan,
  type MediaStatus,
  type MediaType,
} from "@/lib/media-support";
import { previewMedia } from "@/lib/server/media-actions";
import type { MediaResolution } from "@/lib/server/media-resolve";
import type { Copy } from "@/lib/i18n";
import { KIcon } from "./icons/k-icon";
import { useWorkspace } from "./workspace-provider";

type Media = Copy["network"];
export type PreviewState =
  | { phase: "idle" }
  | { phase: "checking" }
  | { phase: "done"; media: MediaResolution }
  | { phase: "network" };

/**
 * Checks a link typed into the add form against the shared registry: the
 * local answer first (no request for invalid links), then the room's
 * server lookup (official players and titles), debounced.
 */
export function useMediaPreview(roomId: string, url: string) {
  const [state, setState] = useState<PreviewState>({ phase: "idle" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const value = url.trim();
    let active = true;
    const local = value ? detectMedia(value) : null;
    const timer = setTimeout(
      () => {
        if (!local) return setState({ phase: "idle" });
        if (local.status === "invalid")
          return setState({
            phase: "done",
            media: { ...local, details: null, scan: null },
          });
        setState({ phase: "checking" });
        previewMedia(roomId, value)
          .then((result) => {
            if (!active) return;
            if (result.ok) setState({ phase: "done", media: result.media });
            else setState({ phase: "network" });
          })
          .catch(() => active && setState({ phase: "network" }));
      },
      local && local.status !== "invalid" ? 400 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [roomId, url, attempt]);
  return { state, retry: () => setAttempt((n) => n + 1) };
}

/** Whether the add button may submit for this preview state. */
export function previewAllowsAdd(state: PreviewState) {
  // A failed check does not block: the server validates the link again.
  return state.phase !== "done" || canQueue(state.media.status);
}

const typeKey: Record<MediaType, keyof Media> = {
  video: "mediaTypeVideo",
  live: "mediaTypeLive",
  clip: "mediaTypeClip",
  playlist: "mediaTypePlaylist",
  track: "mediaTypeTrack",
  album: "mediaTypeAlbum",
  episode: "mediaTypeEpisode",
  file: "mediaTypeFile",
  title: "mediaTypeTitle",
};
const statusKey: Record<MediaStatus, keyof Media> = {
  ready: "mediaStatusReady",
  lookup: "mediaStatusLookup",
  companion: "mediaStatusCompanion",
  blocked: "mediaStatusBlocked",
  unsupported: "mediaStatusUnsupported",
  unverified: "mediaStatusUnverified",
  invalid: "mediaStatusInvalid",
  unavailable: "mediaStatusUnavailable",
  stream: "mediaStatusStream",
  protected: "mediaStatusProtected",
};
const limitKey: Partial<Record<Limitation, keyof Media>> = {
  livePauseOnly: "mediaLimitLive",
  perPersonOnWebsite: "mediaLimitWebsite",
  perPersonEverywhere: "mediaLimitEverywhere",
  noSyncFile: "mediaLimitFile",
  vkExportCode: "mediaLimitVk",
  streamNoPlayer: "mediaLimitStream",
  encrypted: "mediaLimitEncrypted",
  drm: "mediaLimitDrm",
  botProtection: "mediaLimitBot",
  accessDenied: "mediaLimitDenied",
  embedBlocked: "mediaLimitFrame",
  originalPage: "mediaLimitOriginal",
  discoveredPlayer: "mediaLimitDiscovered",
  noPlayerFound: "mediaLimitNoPlayer",
};

/** The status line's copy; a found player is never called "official". */
export function statusLabel(media: {
  status: MediaStatus;
  limitations: Limitation[];
}): keyof Media {
  if (media.status === "ready" && media.limitations.includes("originalPage"))
    return "mediaStatusSourcePage";
  if (
    media.status === "ready" &&
    media.limitations.includes("discoveredPlayer")
  )
    return "mediaStatusDiscovered";
  return statusKey[media.status];
}

function duration(seconds: number) {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = seconds % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Short facts from the server's scan: players, formats, stream details. */
export function scanFacts(scan: MediaScan, n: Media): string[] {
  const facts: string[] = [];
  const stream = scan.stream;
  if (stream) {
    facts.push(stream.format === "hls" ? "HLS" : "DASH");
    if (stream.timing !== "unknown")
      facts.push(
        n[
          stream.timing === "live"
            ? "mediaScanLive"
            : stream.timing === "event"
              ? "mediaScanEvent"
              : "mediaScanVod"
        ],
      );
    if (stream.durationSeconds) facts.push(duration(stream.durationSeconds));
    if (stream.renditions > 1)
      facts.push(
        n.mediaScanRenditions.replace("{n}", String(stream.renditions)),
      );
    if (stream.maxHeight) facts.push(`${stream.maxHeight}p`);
    if (stream.audioOnly) facts.push(n.mediaScanAudioOnly);
    if (stream.features.includes("hdr")) facts.push("HDR");
    if (stream.features.includes("subtitles")) facts.push(n.mediaScanCaptions);
    if (stream.features.includes("alternateAudio"))
      facts.push(n.mediaScanTracks);
    if (stream.features.includes("adMarkers")) facts.push(n.mediaScanAdMarkers);
    facts.push(
      stream.protection === "none"
        ? n.mediaScanClear
        : stream.protection === "drm"
          ? `DRM${stream.drmSystems.length ? ` (${stream.drmSystems.join(", ")})` : ""}`
          : stream.protection === "aes-128"
            ? "AES-128"
            : "SAMPLE-AES",
    );
    return facts;
  }
  facts.push(...scan.players);
  if (scan.video)
    facts.push(n.mediaScanVideo.replace("{n}", String(scan.video)));
  if (scan.audio)
    facts.push(n.mediaScanAudio.replace("{n}", String(scan.audio)));
  facts.push(...scan.formats.map((f) => f.toUpperCase()));
  if (scan.captions) facts.push(n.mediaScanCaptions);
  if (scan.embeds.length)
    facts.push(n.mediaScanEmbeds.replace("{list}", scan.embeds.join(", ")));
  if (scan.ads) facts.push(n.mediaScanAds);
  return facts;
}
const clientKey: Record<Client, keyof Media> = {
  web: "mediaClientWeb",
  desktop: "mediaClientDesktop",
  android: "mediaClientAndroid",
};

export function supportLabel(support: ClientSupport): keyof Media {
  if (support.companion) return "mediaSupportCompanion";
  if (support.sync && support.seek) return "mediaSupportSync";
  if (support.sync) return "mediaSupportPause";
  if (support.embed) return "mediaSupportOwn";
  return "mediaSupportNone";
}

/** The preview under the add form: loading, the player's facts, or a next step. */
export function MediaPreview({
  state,
  onRetry,
  onUseScreen,
  onUseBrowser,
}: {
  state: PreviewState;
  onRetry: () => void;
  /** A link the room's player cannot show: offer screen sharing with it. */
  onUseScreen?: (url: string) => void;
  /** …or the shared browser, with the link already filled in. */
  onUseBrowser?: (url: string) => void;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  if (state.phase === "idle") return null;
  if (state.phase === "checking")
    return (
      <p className="media-preview media-preview-checking" role="status">
        <Loader2 size={15} aria-hidden="true" />
        {n.mediaChecking}
      </p>
    );
  if (state.phase === "network")
    return (
      <div className="media-preview media-preview-problem" role="alert">
        <p>
          <AlertCircle size={15} aria-hidden="true" />
          {n.mediaNetworkError}
        </p>
        <button
          type="button"
          className="button button-secondary button-small"
          onClick={onRetry}
        >
          <RotateCw size={14} />
          {n.mediaRetry}
        </button>
      </div>
    );
  const { media } = state;
  const name = media.providerName ?? "";
  const message = n[statusLabel(media)].replace("{provider}", name);
  const facts = media.scan ? scanFacts(media.scan, n) : [];
  const good = media.status === "ready" || media.status === "lookup";
  const limits = media.limitations
    .map((limit) => limitKey[limit])
    .filter((key): key is keyof Media => !!key);
  // Only an honest "cannot play here" gets the other ways to show a page;
  // nothing here works around a block, it only shows the page as it is.
  const elsewhere =
    media.url && media.status !== "invalid" && !canQueue(media.status)
      ? media.url
      : "";
  return (
    <div
      className={`media-preview ${good ? "media-preview-ready" : "media-preview-problem"}`}
      role="status"
      aria-live="polite"
    >
      {media.details && (
        <div className="media-preview-item">
          {media.details.thumbnail && (
            // eslint-disable-next-line @next/next/no-img-element -- remote provider cover, not optimized by Next.
            <img
              src={media.details.thumbnail}
              alt=""
              referrerPolicy="no-referrer"
              loading="lazy"
              decoding="async"
            />
          )}
          <div>
            <strong title={media.details.title}>{media.details.title}</strong>
            {media.details.author && <span>{media.details.author}</span>}
          </div>
        </div>
      )}
      <p>
        {!good && <AlertCircle size={15} aria-hidden="true" />}
        {media.mediaType && (
          <span className="pill">{n[typeKey[media.mediaType]]}</span>
        )}
        {message}
      </p>
      {media.status !== "invalid" && (
        <ul className="media-preview-clients" aria-label={name}>
          {clients.map((client) => (
            <li key={client} data-here={client === "web" || undefined}>
              <span>{n[clientKey[client]]}</span>
              {n[supportLabel(media.support[client])]}
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && (
        <div className="media-preview-scan">
          <span>
            {media.scan?.stream ? n.mediaScanStream : n.mediaScanPage}
          </span>
          <ul>
            {facts.map((fact, i) => (
              <li key={`${i}-${fact}`}>{fact}</li>
            ))}
          </ul>
        </div>
      )}
      {limits.map((key) => (
        <p key={key} className="media-preview-limit">
          {n[key]}
        </p>
      ))}
      {elsewhere && (onUseScreen || onUseBrowser) && (
        <div className="media-preview-elsewhere">
          <strong>{n.roomUnsupportedTitle}</strong>
          <span>{n.roomUnsupportedHint}</span>
          <div>
            {onUseScreen && (
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={() => onUseScreen(elsewhere)}
              >
                <KIcon name="monitor" size={15} />
                {n.roomUseScreen}
              </button>
            )}
            {onUseBrowser && (
              <button
                type="button"
                className="button button-secondary button-small"
                onClick={() => onUseBrowser(elsewhere)}
              >
                <KIcon name="globe" size={15} />
                {n.roomUseBrowser}
              </button>
            )}
          </div>
        </div>
      )}
      {media.url &&
        (media.status === "blocked" ||
          media.status === "unsupported" ||
          media.status === "unavailable") && (
          <a
            className="button button-secondary button-small"
            href={media.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink size={14} />
            {n.mediaOpenSite}
          </a>
        )}
    </div>
  );
}
