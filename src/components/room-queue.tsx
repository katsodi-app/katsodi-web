"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import {
  Download,
  ListMusic,
  Play,
  Plus,
  Shuffle,
  SkipForward,
  X,
} from "lucide-react";
import {
  addToQueue,
  importToQueue,
  mixQueue,
  playFromQueue,
  removeFromQueue,
} from "@/lib/server/room-actions";
import { isMusicOrPlaylist } from "@/lib/music-links";
import { initialResult } from "@/lib/server/contracts";
import type { QueueItem } from "@/lib/server/network-data";
import { inspectSource } from "@/lib/providers";
import { ActionStatus } from "./account-forms";
import {
  MediaPreview,
  previewAllowsAdd,
  useMediaPreview,
} from "./media-preview";
import { MusicSuggestion } from "./music-suggestion";
import { KIcon } from "./icons/k-icon";
import { useWorkspace } from "./workspace-provider";

/** "youtube.com/watch?v=…" style label for a queued link. */
function shortLink(url: string) {
  try {
    const parsed = new URL(url);
    const rest = `${parsed.pathname}${parsed.search}`.replace(/\/$/, "");
    return `${parsed.hostname.replace(/^www\./, "")}${rest.length > 40 ? `${rest.slice(0, 40)}…` : rest}`;
  } catch {
    return url;
  }
}

function QueueRow({
  item,
  roomId,
  canHost,
  canRemove,
  onChanged,
  own,
}: {
  item: QueueItem;
  roomId: string;
  canHost: boolean;
  canRemove: boolean;
  onChanged: () => void;
  own?: OwnMusic;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const [played, play, playing] = useActionState(playFromQueue, initialResult);
  const [removed, remove, removing] = useActionState(
    removeFromQueue,
    initialResult,
  );
  useEffect(() => {
    if (played.status === "success" || removed.status === "success")
      onChanged();
  }, [played, removed, onChanged]);
  const source = inspectSource(item.url);
  // The link's details (the same check as the add form), on request only.
  const [info, setInfo] = useState(false);
  const details = useMediaPreview(roomId, info ? item.url : "");
  const infoId = `queue-info-${item.id}`;
  return (
    <li className={`queue-row${own?.playing === item.id ? " is-mine" : ""}`}>
      <span className="queue-icon" aria-hidden="true">
        <ListMusic size={16} />
      </span>
      <span className="queue-text">
        <strong>{source?.provider.name || n.member}</strong>
        <a href={item.url} target="_blank" rel="noopener noreferrer">
          {shortLink(item.url)}
        </a>
      </span>
      <button
        type="button"
        className="queue-action"
        aria-label={info ? n.queueInfoHide : n.queueInfo}
        title={info ? n.queueInfoHide : n.queueInfo}
        aria-expanded={info}
        aria-controls={infoId}
        onClick={() => setInfo(!info)}
      >
        <KIcon name="info" size={15} filled={info} />
      </button>
      {own ? (
        <button
          type="button"
          className="queue-action"
          aria-label={own.playing === item.id ? n.playingForMe : n.playForMe}
          aria-pressed={own.playing === item.id}
          title={own.playing === item.id ? n.playingForMe : n.playForMe}
          onClick={() => own.play(item)}
        >
          <Play size={15} />
        </button>
      ) : (
        canHost && (
          <form action={play}>
            <input type="hidden" name="room" value={roomId} />
            <input type="hidden" name="item" value={item.id} />
            <button
              className="queue-action"
              disabled={playing}
              aria-label={n.queuePlay}
              title={n.queuePlay}
            >
              <Play size={15} />
            </button>
          </form>
        )
      )}
      {canRemove && (
        <form action={remove}>
          <input type="hidden" name="item" value={item.id} />
          <button
            className="queue-action"
            disabled={removing}
            aria-label={n.queueRemove}
            title={n.queueRemove}
          >
            <X size={15} />
          </button>
        </form>
      )}
      {(played.status === "error" || removed.status === "error") && (
        <ActionStatus result={played.status === "error" ? played : removed} />
      )}
      {info && (
        <div className="queue-info" id={infoId}>
          <MediaPreview state={details.state} onRetry={details.retry} />
        </div>
      )}
    </li>
  );
}

/**
 * A music room where everyone plays for themselves (migration 3400): the
 * queue is shared, but playing a track only starts it on this device.
 */
export type OwnMusic = {
  /** The queue item playing here, if it came from the queue. */
  playing: string | null;
  play: (item: QueueItem) => void;
  next: () => void;
};

export function RoomQueue({
  roomId,
  queue,
  canHost,
  userId,
  onChanged,
  format = "video",
  onUseScreen,
  onUseBrowser,
  own,
  membersQueue = true,
  guest = false,
}: {
  /** The viewer has no account: sees the queue, adds nothing. */
  guest?: boolean;
  /** Set in a music room where everyone plays for themselves. */
  own?: OwnMusic;
  /** A music room's members add and play tracks (false: hosts only, migration 3500). */
  membersQueue?: boolean;
  roomId: string;
  queue: QueueItem[];
  canHost: boolean;
  userId: string | null;
  onChanged: () => void;
  /** Music rooms: any member switches tracks; playlists can be imported. */
  format?: "video" | "music";
  /** A link the player cannot show: hand it to screen sharing… */
  onUseScreen?: (url: string) => void;
  /** …or to the shared browser's address field. */
  onUseBrowser?: (url: string) => void;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const music = format === "music";
  // In music rooms every member may add and switch tracks (migration 2200)
  // unless the hosts keep that to themselves (3500).
  const canSwitch = canHost || (music && membersQueue);
  const canAdd = !guest && (canHost || !music || membersQueue);
  const [added, add, adding] = useActionState(addToQueue, initialResult);
  const [imported, importLink, importing] = useActionState(
    importToQueue,
    initialResult,
  );
  const [mixed, mix, mixing] = useActionState(mixQueue, initialResult);
  // Video rooms: a playlist or music link first suggests a music room.
  const addForm = useRef<HTMLFormElement>(null);
  const [suggest, setSuggest] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  // The link being typed: checked against the shared provider registry.
  const [link, setLink] = useState("");
  const preview = useMediaPreview(roomId, link);
  useEffect(() => {
    if (imported.status === "success" || mixed.status === "success")
      onChanged();
  }, [imported, mixed, onChanged]);
  const [next, playNext, starting] = useActionState(
    playFromQueue,
    initialResult,
  );
  useEffect(() => {
    if (added.status === "success" || next.status === "success") onChanged();
  }, [added, next, onChanged]);
  // A successful add clears the form, and with it the preview.
  const [addedSeen, setAddedSeen] = useState(added);
  if (addedSeen !== added) {
    setAddedSeen(added);
    if (added.status === "success") setLink("");
  }
  return (
    <div className="room-queue">
      {!canAdd && (
        <p className="form-hint members-queue-closed" role="note">
          {guest
            ? t.guests.queue
            : own
              ? n.membersQueueClosedOwn
              : n.membersQueueClosed}
        </p>
      )}
      {music && canAdd && (
        <>
          <form action={importLink} className="queue-add queue-import">
            <input type="hidden" name="room" value={roomId} />
            <label className="sr-only" htmlFor="queue-import-url">
              {n.musicImportLabel}
            </label>
            <input
              id="queue-import-url"
              name="url"
              type="url"
              inputMode="url"
              required
              maxLength={2048}
              placeholder={n.musicImportLabel}
            />
            <button
              className="button button-primary button-small"
              disabled={importing}
              aria-busy={importing}
            >
              <Download size={15} />
              {n.musicImportButton}
            </button>
          </form>
          {imported.status !== "idle" && <ActionStatus result={imported} />}
        </>
      )}
      <form
        ref={addForm}
        action={add}
        className="queue-add"
        hidden={!canAdd}
        onSubmit={(event) => {
          const url = String(
            new FormData(event.currentTarget).get("url") || "",
          );
          if (!music && !confirmed && isMusicOrPlaylist(url)) {
            event.preventDefault();
            setSuggest(url);
            return;
          }
          setConfirmed(false);
          setSuggest("");
        }}
      >
        <input type="hidden" name="room" value={roomId} />
        <label className="sr-only" htmlFor="queue-url">
          {n.queueUrl}
        </label>
        <input
          id="queue-url"
          name="url"
          type="url"
          inputMode="url"
          required
          maxLength={2048}
          placeholder={n.queueUrl}
          value={link}
          onChange={(event) => setLink(event.target.value)}
          aria-describedby="queue-media-preview"
        />
        <button
          className="button button-primary button-small"
          disabled={adding || !previewAllowsAdd(preview.state)}
        >
          <Plus size={15} />
          {n.queueAdd}
        </button>
      </form>
      <div id="queue-media-preview" hidden={!canAdd}>
        <MediaPreview
          state={preview.state}
          onRetry={preview.retry}
          onUseScreen={onUseScreen}
          onUseBrowser={onUseBrowser}
        />
      </div>
      {added.status === "error" && <ActionStatus result={added} />}
      {suggest && (
        <MusicSuggestion
          url={suggest}
          onAddHere={() => {
            setConfirmed(true);
            setSuggest("");
            // Submit again, now confirmed.
            queueMicrotask(() => addForm.current?.requestSubmit());
          }}
        />
      )}
      <div className="queue-head">
        <h2 className="room-panel-title">
          {n.queueTitle} · {queue.length}
        </h2>
        {music && canHost && queue.length > 1 && (
          <form action={mix}>
            <input type="hidden" name="room" value={roomId} />
            <button
              className="button button-secondary button-small"
              disabled={mixing}
              title={n.mixQueueHint}
            >
              <Shuffle size={15} />
              {n.mixQueue}
            </button>
          </form>
        )}
        {own && queue.length > 0 ? (
          <button
            type="button"
            className="button button-secondary button-small"
            onClick={own.next}
          >
            <SkipForward size={15} />
            {n.queuePlayNext}
          </button>
        ) : (
          canSwitch &&
          queue.length > 0 && (
            <form action={playNext}>
              <input type="hidden" name="room" value={roomId} />
              <button
                className="button button-secondary button-small"
                disabled={starting}
              >
                <SkipForward size={15} />
                {n.queuePlayNext}
              </button>
            </form>
          )
        )}
      </div>
      {next.status === "error" && <ActionStatus result={next} />}
      {mixed.status === "error" && <ActionStatus result={mixed} />}
      {queue.length ? (
        <ol className="queue-list">
          {queue.map((item) => (
            <QueueRow
              key={item.id}
              item={item}
              roomId={roomId}
              canHost={canSwitch}
              canRemove={canHost || item.added_by === userId}
              onChanged={onChanged}
              own={own}
            />
          ))}
        </ol>
      ) : (
        <p className="queue-empty">{n.queueEmpty}</p>
      )}
      <p className="queue-hint">
        {own
          ? n.ownMusicHint
          : music
            ? n.musicRoomHint
            : canHost
              ? n.queueAuto
              : n.queueMemberHint}
      </p>
    </div>
  );
}
