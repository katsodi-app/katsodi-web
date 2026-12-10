"use client";
import { useActionState, useCallback, useEffect, useState } from "react";
import { Headphones, Radio } from "lucide-react";
import { setRoomMusicMode } from "@/lib/server/room-actions";
import { initialResult } from "@/lib/server/contracts";
import type { QueueItem } from "@/lib/server/network-data";
import { ActionStatus } from "./action-status";
import type { OwnMusic } from "./room-queue";
import { useWorkspace } from "./workspace-provider";

export type MusicMode = "synced" | "own";

/**
 * Owner and moderators of a music room: one shared player, or everyone
 * their own (migration 3400). The change reaches everyone with the room.
 */
export function MusicModeSetting({
  roomId,
  mode,
  onChanged,
}: {
  roomId: string;
  mode: MusicMode;
  onChanged: () => void;
}) {
  const { t } = useWorkspace();
  const s = t.roomStudio;
  const [result, submit, pending] = useActionState(
    setRoomMusicMode,
    initialResult,
  );
  useEffect(() => {
    if (result.status === "success") onChanged();
  }, [result, onChanged]);
  return (
    <form action={submit} className="music-mode-setting">
      <input type="hidden" name="room" value={roomId} />
      <span>
        <strong>{t.network.musicModeSetting}</strong>
        <small>{t.network.musicModeSettingHint}</small>
      </span>
      <div role="group" aria-label={s.musicMode}>
        {(["synced", "own"] as const).map((value) => (
          <button
            key={value}
            name="mode"
            value={value}
            type="submit"
            aria-pressed={mode === value}
            disabled={pending || mode === value}
          >
            {value === "synced" ? (
              <Radio size={15} />
            ) : (
              <Headphones size={15} />
            )}
            {value === "synced" ? s.musicModeSynced : s.musicModeOwn}
          </button>
        ))}
      </div>
      {result.status === "error" && <ActionStatus result={result} />}
    </form>
  );
}

type OwnTrack = { item: string | null; url: string };
const key = (roomId: string) => `katsodi.ownTrack.${roomId}`;

/**
 * The track this person plays for themselves in an "own" music room, kept
 * on this device per room, with the next one taken from the shared queue.
 */
export function useOwnTrack(roomId: string, queue: QueueItem[]) {
  const [track, setTrack] = useState<OwnTrack | null>(null);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key(roomId)) || "null");
      if (saved && typeof saved.url === "string")
        // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from this device.
        setTrack({
          item: typeof saved.item === "string" ? saved.item : null,
          url: saved.url,
        });
    } catch {
      // A broken saved value just starts with nothing.
    }
  }, [roomId]);
  const choose = useCallback(
    (next: OwnTrack | null) => {
      setTrack(next);
      try {
        if (next) localStorage.setItem(key(roomId), JSON.stringify(next));
        else localStorage.removeItem(key(roomId));
      } catch {
        // Private mode: it still plays, it is just not remembered.
      }
    },
    [roomId],
  );
  /** The queue's next track; after the last one, the first (wrap) or nothing. */
  const advance = useCallback(
    (wrap: boolean) => {
      if (!queue.length) return;
      const at = track?.item ? queue.findIndex((q) => q.id === track.item) : -1;
      if (at === queue.length - 1 && !wrap) return choose(null);
      const item = queue[(at + 1) % queue.length];
      choose({ item: item.id, url: item.url });
    },
    [queue, track, choose],
  );
  const own: OwnMusic = {
    playing: track?.item ?? null,
    play: (item) => choose({ item: item.id, url: item.url }),
    next: () => advance(true),
  };
  /** The track ended: the next one, stopping after the last. */
  const ended = useCallback(() => advance(false), [advance]);
  return { track, own, ended };
}
