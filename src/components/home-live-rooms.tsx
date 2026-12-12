"use client";
import { use, useId } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { LiveRooms } from "@/lib/server/live-rooms";
import { fandoms } from "@/lib/fandoms";
import { useWorkspace } from "./workspace-provider";
import { Cover, roomPaletteStyle } from "./room-card";

/**
 * The shelf heading. The loading shelf and the finished one are both in the
 * streamed HTML for a moment, so each passes its own id.
 */
function Heading({ id, music }: { id: string; music?: boolean }) {
  const { t } = useWorkspace();
  return (
    <div className="section-heading">
      <h2 id={id}>{music ? t.musicLibrary.openRooms : t.network.catalog}</h2>
      <Link className="text-link" href="/network">
        {t.seeAll}
        <ArrowRight size={17} />
      </Link>
    </div>
  );
}

/** Shown while the rooms stream in: the same shelf, without content. */
export function HomeLiveRoomsLoading({ music }: { music?: boolean } = {}) {
  const { t } = useWorkspace();
  // Same tree position as the finished shelf, so useId alone would repeat.
  const headingId = `${useId()}loading`;
  return (
    <section className="home-live" aria-labelledby={headingId}>
      <Heading id={headingId} music={music} />
      <p className="sr-only" role="status">
        {t.loading}
      </p>
      <ul className="home-live-list" aria-hidden="true">
        {[0, 1, 2].map((key) => (
          <li key={key} className="home-live-placeholder">
            <span className="cover" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Open shared rooms at the top of Home: who is inside public rooms now,
 * otherwise the format and fandom. Rooms with people come first. With
 * [music], only music rooms, at the top of the Music page.
 */
export function HomeLiveRooms({
  data,
  music = false,
}: {
  data: Promise<LiveRooms>;
  music?: boolean;
}) {
  const result = use(data);
  const { t } = useWorkspace();
  const headingId = useId();
  const n = t.network;
  // Without a server Home keeps only this device's drafts; the banner says so.
  if (result.status === "unconfigured") return null;
  const create = result.signedIn
    ? "/network/create"
    : "/login?next=/network/create";
  const rooms =
    result.status === "ok"
      ? result.rooms
          .filter((room) => !music || room.format === "music")
          .sort((a, b) => (result.live[b.id] ?? 0) - (result.live[a.id] ?? 0))
      : [];
  return (
    <section className="home-live" aria-labelledby={headingId}>
      <Heading id={headingId} music={music} />
      {result.status === "error" ? (
        <p className="home-live-note" role="status">
          {n.backendError}{" "}
          <Link className="text-link" href="/network">
            {n.catalog}
          </Link>
        </p>
      ) : !rooms.length ? (
        <p className="home-live-note">
          {music ? t.musicLibrary.noRooms : n.noRooms}{" "}
          <Link className="text-link" href={create}>
            {result.signedIn ? n.newRoom : n.login}
          </Link>
        </p>
      ) : (
        <ul className="home-live-list">
          {rooms.map((room) => {
            const people = result.live[room.id] ?? 0;
            const fandom = fandoms.find((f) => f.id === room.fandom_id)?.name;
            const meta =
              people > 0
                ? t.liveRoomsInside.replace("{count}", String(people))
                : [
                    t[room.format],
                    room.visibility === "private" ? t.private : fandom,
                  ]
                    .filter(Boolean)
                    .join(" · ");
            return (
              <li key={room.id} style={roomPaletteStyle(room.fandom_id)}>
                <Link href={`/room/${room.id}`}>
                  <Cover art={room.art} fandomId={room.fandom_id} />
                  <strong>{room.name}</strong>
                  <small className={people > 0 ? "home-live-people" : ""}>
                    {meta}
                  </small>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
