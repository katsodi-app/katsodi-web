import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Migration 3700: reactions, readiness and the shared countdown, on the real
// migrations in PGlite.
let db: PGlite;
let room = "";
const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const owner = "10000000-0000-4000-8000-000000000001",
  member = "10000000-0000-4000-8000-000000000002",
  stranger = "10000000-0000-4000-8000-000000000003";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
type Moments = {
  now: string;
  ready: string[];
  countdown: { id: string; starts_at: string; started_by: string } | null;
  reactions: { id: string; user_id: string; reaction: string }[];
};
const moments = async () =>
  (await db.query<{ m: Moments }>("select public.get_room_moments($1) m", [room])).rows[0].m;
const react = (reaction: string) =>
  db.query("select public.send_room_reaction($1,$2)", [room, reaction]);
const ready = (value: boolean, source = url) =>
  db.query("select public.set_room_ready($1,$2,$3)", [room, source, value]);
const start = (source = url) => db.query("select public.start_room_countdown($1,$2)", [room, source]);
const finish = async (id: string) =>
  (await db.query<{ ok: boolean }>("select public.finish_room_countdown($1,$2) ok", [room, id])).rows[0].ok;
const playback = async () =>
  (await db.query<{ p: { state: string; position: number } | null }>("select public.get_room_playback($1) p", [room]))
    .rows[0].p;
const rewind = async (seconds: number) => {
  await db.exec("reset role");
  await db.query("update public.room_countdowns set starts_at = clock_timestamp() - make_interval(secs => $1)", [seconds]);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261104000900_room_playback.sql",
    "20261223003700_room_moments.sql",
    // Safe to run twice.
    "20261223003700_room_moments.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [owner, member, stranger])
    await db.query("insert into auth.users values($1,now())", [id]);
  await asUser(owner);
  room = (
    await db.query<{ id: string }>("select public.create_room('Room','','video','public',$1,'orbit') id", [url])
  ).rows[0].id;
  await asUser(member);
  await db.query("select public.join_room($1)", [room]);
}, 120000);
beforeEach(async () => {
  await db.exec("reset role");
  await db.exec(
    "delete from public.room_reactions; delete from public.room_ready; delete from public.room_countdowns; delete from public.room_playback",
  );
  await db.query("update public.rooms set url=$1", [url]);
});
afterAll(async () => {
  await db?.close();
});

describe("reactions", () => {
  it("reach every member and nobody outside the room", async () => {
    await asUser(member);
    await react("fire");
    await asUser(owner);
    expect((await moments()).reactions).toMatchObject([{ user_id: member, reaction: "fire" }]);
    await asUser(stranger);
    await expect(moments()).rejects.toThrow(/forbidden/);
    await expect(react("fire")).rejects.toThrow(/forbidden/);
  });
  it("are only the ten known ones, and not a flood", async () => {
    await asUser(member);
    await expect(react("<b>")).rejects.toThrow(/invalid_reaction/);
    for (let i = 0; i < 15; i++) await react("heart");
    await expect(react("heart")).rejects.toThrow(/slow_down/);
    await asUser(owner);
    await react("like");
  });
  it("fade after a few seconds and are not kept", async () => {
    await asUser(member);
    await react("heart");
    await db.exec("reset role");
    await db.exec("update public.room_reactions set created_at = created_at - interval '2 minutes'");
    await asUser(member);
    expect((await moments()).reactions).toEqual([]);
    await react("wow");
    await db.exec("reset role");
    expect((await db.query("select 1 from public.room_reactions")).rows).toHaveLength(1);
  });
  it("cannot be read or written past the functions", async () => {
    await asUser(member);
    await expect(db.query("select * from public.room_reactions")).rejects.toThrow(/permission denied/);
    await expect(db.query("insert into public.room_ready values($1,$2,$3)", [room, member, url])).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe("readiness", () => {
  it("belongs to the room's current source", async () => {
    await asUser(member);
    await ready(true);
    await ready(true);
    expect((await moments()).ready).toEqual([member]);
    await expect(ready(true, "https://vimeo.com/1")).rejects.toThrow(/stale_source/);
    await db.exec("reset role");
    await db.query("update public.rooms set url='https://vimeo.com/1'");
    await asUser(member);
    expect((await moments()).ready).toEqual([]);
  });
  it("can be taken back, and leaves with the member", async () => {
    await asUser(member);
    await ready(true);
    await ready(false);
    expect((await moments()).ready).toEqual([]);
    await ready(true);
    await db.exec("reset role");
    await db.query("update public.room_members set status='left' where user_id=$1", [member]);
    await asUser(owner);
    expect((await moments()).ready).toEqual([]);
    await db.exec("reset role");
    await db.query("update public.room_members set status='active' where user_id=$1", [member]);
  });
});

describe("the countdown", () => {
  it("is started by hosts only, pauses the room and keeps its place", async () => {
    await asUser(member);
    await expect(start()).rejects.toThrow(/forbidden/);
    await asUser(owner);
    await db.query("select public.set_room_playback($1,$2,'playing',600)", [room, url]);
    await start();
    const m = await moments();
    expect(m.countdown?.started_by).toBe(owner);
    const left = Date.parse(m.countdown!.starts_at) - Date.parse(m.now);
    expect(left).toBeGreaterThan(3500);
    expect(left).toBeLessThanOrEqual(4500);
    const p = await playback();
    expect(p?.state).toBe("paused");
    expect(p?.position).toBeGreaterThanOrEqual(600);
    await expect(start()).rejects.toThrow(/slow_down/);
  });
  it("starts the room once at zero, whoever's client asks first", async () => {
    await asUser(owner);
    await start();
    const id = (await moments()).countdown!.id;
    await asUser(member);
    expect(await finish(id)).toBe(false);
    expect((await playback())?.state).toBe("paused");
    await rewind(1);
    await asUser(stranger);
    await expect(finish(id)).rejects.toThrow(/forbidden/);
    await asUser(member);
    expect(await finish(id)).toBe(true);
    expect((await playback())?.state).toBe("playing");
    await asUser(owner);
    expect(await finish(id)).toBe(false);
  });
  it("a member cannot restart a room with an old, cancelled or made-up countdown", async () => {
    await asUser(owner);
    await start();
    const id = (await moments()).countdown!.id;
    await asUser(member);
    await expect(db.query("select public.cancel_room_countdown($1)", [room])).rejects.toThrow(/forbidden/);
    await asUser(owner);
    await db.query("select public.cancel_room_countdown($1)", [room]);
    expect((await moments()).countdown).toBeNull();
    await asUser(member);
    expect(await finish(id)).toBe(false);
    await asUser(owner);
    await start();
    const second = (await moments()).countdown!.id;
    await rewind(120);
    await asUser(member);
    expect((await moments()).countdown).toBeNull();
    expect(await finish(second)).toBe(false);
    expect((await playback())?.state).toBe("paused");
  });
  it("does nothing to another video", async () => {
    await asUser(owner);
    await start();
    const id = (await moments()).countdown!.id;
    await db.exec("reset role");
    await db.query("update public.rooms set url='https://vimeo.com/1'");
    await rewind(1);
    await asUser(member);
    expect((await moments()).countdown).toBeNull();
    expect(await finish(id)).toBe(false);
  });
});
