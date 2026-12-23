"use client";
import { useEffect, useRef, useState } from "react";
import { createAdapter, type PlayerAdapter } from "@/lib/player-adapters";
import { STREAM_PAGE } from "@/lib/stream-page";
import { useWorkspace } from "./workspace-provider";
import { PictureOverlay } from "./room-moments";

/**
 * A direct HLS stream without the room's timeline: Katsodi's isolated
 * stream page with its own controls, played by each person on their own.
 */
export function StreamPlayer({ src }: { src: string }) {
  const { t } = useWorkspace();
  const p = t.player;
  const frame = useRef<HTMLIFrameElement>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    if (!frame.current) return;
    let alive = true,
      adapter: PlayerAdapter | null = null;
    createAdapter(
      "stream",
      frame.current,
      (event) => {
        if (event === "error" && alive) setBroken(true);
      },
      { src, controls: true },
    )
      .then((made) => {
        if (alive) adapter = made;
        else made.destroy();
      })
      .catch(() => {
        if (alive) setBroken(true);
      });
    return () => {
      alive = false;
      adapter?.destroy();
    };
  }, [src]);
  return (
    <>
      <div className="room-player-frame">
        <iframe
          ref={frame}
          src={STREAM_PAGE}
          title={p.streamFrameTitle}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          referrerPolicy="no-referrer"
          sandbox="allow-scripts"
        />
        <PictureOverlay />
      </div>
      {broken && (
        <p className="sync-error" role="alert">
          {p.streamFailed}
        </p>
      )}
    </>
  );
}
