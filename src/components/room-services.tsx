"use client";
import { useState } from "react";
import { addToQueue, updateRoomSource } from "@/lib/server/room-actions";
import { initialResult } from "@/lib/server/contracts";
import { KIcon } from "./icons/k-icon";
import {
  MediaPreview,
  previewAllowsAdd,
  useMediaPreview,
} from "./media-preview";
import { useWorkspace } from "./workspace-provider";

/** The players a video room plays from a link, as in the apps (LinkServices). */
const PLAYERS = [
  { name: "YouTube", example: "https://www.youtube.com/watch?v=…" },
  { name: "VK Video", example: "https://vkvideo.ru/video-…_…" },
  { name: "Twitch", example: "https://www.twitch.tv/…" },
  { name: "Kick", example: "https://kick.com/…" },
  { name: "Vimeo", example: "https://vimeo.com/…" },
  { name: "Rutube", example: "https://rutube.ru/video/…" },
  { name: "OK", example: "https://ok.ru/video/…" },
  { name: "Google Drive", example: "https://drive.google.com/file/d/…/view" },
  { name: "TikTok", example: "https://www.tiktok.com/@…/video/…" },
] as const;
const SUBSCRIPTIONS = [
  "Netflix",
  "HBO Max",
  "Prime Video",
  "Disney+",
  "Crunchyroll",
] as const;

/**
 * The Services tab: what the room can watch together. A service and a link
 * lead back to the Player tab: hosts play it at once, members queue it.
 * Subscriptions are listed honestly as the Windows app's (the website
 * cannot open them).
 */
export function RoomServices({
  roomId,
  canHost,
  onDone,
  onUseScreen,
  onUseBrowser,
}: {
  roomId: string;
  canHost: boolean;
  /** Played or queued: show the Player tab. */
  onDone: () => void;
  onUseScreen?: (url: string) => void;
  onUseBrowser?: (url: string) => void;
}) {
  const { t } = useWorkspace();
  const n = t.network;
  const native = t.native;
  const [picked, setPicked] = useState(0);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const preview = useMediaPreview(roomId, link);
  async function submit() {
    const url = link.trim();
    if (!url || busy) return;
    setBusy(true);
    setFailed(false);
    const form = new FormData();
    form.set("room", roomId);
    form.set("url", url);
    const result = await (canHost ? updateRoomSource : addToQueue)(
      initialResult,
      form,
    ).catch(() => null);
    setBusy(false);
    if (result?.status === "success") {
      setLink("");
      onDone();
    } else setFailed(true);
  }
  return (
    <section className="room-services" aria-labelledby="room-services-title">
      <header>
        <h2 id="room-services-title">{native.linkServicesTitle}</h2>
        <p>{native.linkServicesAbout}</p>
      </header>
      <div
        className="room-services-chips"
        role="group"
        aria-label={native.linkServicesTitle}
      >
        {PLAYERS.map((player, index) => (
          <button
            key={player.name}
            type="button"
            aria-pressed={picked === index}
            title={n.servicesWebPlayers}
            onClick={() => setPicked(index)}
          >
            <KIcon name="play" size={13} filled={picked === index} />
            {player.name}
          </button>
        ))}
      </div>
      <form
        className="room-services-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className="sr-only" htmlFor="room-services-link">
          {n.queueUrl}
        </label>
        <KIcon name="link" size={17} />
        <input
          id="room-services-link"
          type="text"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          maxLength={2048}
          placeholder={PLAYERS[picked].example}
          value={link}
          onChange={(event) => setLink(event.target.value)}
          aria-describedby="room-services-preview"
        />
        <button
          className="button button-primary button-small"
          disabled={!link.trim() || busy || !previewAllowsAdd(preview.state)}
        >
          <KIcon name={canHost ? "play" : "plus"} size={15} filled />
          {canHost ? n.servicesWebPlay : n.servicesWebQueue}
        </button>
      </form>
      <div id="room-services-preview">
        <MediaPreview
          state={preview.state}
          onRetry={preview.retry}
          onUseScreen={onUseScreen}
          onUseBrowser={onUseBrowser}
        />
      </div>
      {failed && (
        <p className="error" role="alert">
          {n.failed}
        </p>
      )}
      {!canHost && (
        <p className="room-services-note">{n.searchTabMembersHint}</p>
      )}
      <h3>{native.servicesSubsTitle}</h3>
      <ul className="room-services-subs">
        {SUBSCRIPTIONS.map((name) => (
          <li key={name}>
            <strong>{name}</strong>
            <small>{native.servicesSubsAbout}</small>
          </li>
        ))}
      </ul>
      <p className="room-services-note">{n.servicesWebSubs}</p>
      <p className="room-services-note">{n.servicesWebSubsAndroid}</p>
    </section>
  );
}
