import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Migration 3500: owners and moderators decide whether members of a music
// room add tracks and play them. Runs the real migrations on PGlite.
let db: PGlite;
const owner = "10000000-0000-4000-8000-000000000001",
  moderator = "10000000-0000-4000-8000-000000000002",
  member = "10000000-0000-4000-8000-000000000003";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
async function room(format: "video" | "music", mode = "synced") {
  await asUser(owner);
  const id = (
    await db.query<{ id: string }>(
      "select public.create_room('Room','',$1,'private','','orbit',null,$2) id",
      [format, format === "music" ? mode : null],
    )
  ).rows[0].id;
  await db.exec("reset role");
  await db.query(
    "insert into public.room_members(room_id,user_id,role) values($1,$2,'moderator'),($1,$3,'member')",
    [id, moderator, member],
  );
  return id;
}
const track = (n: string) =>
  `https://open.spotify.com/track/${n.padEnd(22, "x")}`;
const queue = async (id: string) => {
  await db.exec("reset role");
  return (
    await db.query<{ url: string }>(
      "select url from public.room_queue where room_id=$1 order by created_at, id",
      [id],
    )
  ).rows.map((r) => r.url);
};
// Waits out the per-person queue throttle between calls in one test.
const rest = async () => {
  await db.exec("reset role");
  await db.query(
    "update public.room_queue set created_at = created_at - interval '1 minute'",
  );
  await db.query(
    "update public.rooms set source_updated_at = source_updated_at - interval '1 minute'",
  );
};
const setOpen = (id: string, open: boolean | null) =>
  db.query("select public.set_room_members_queue($1,$2)", [id, open]);
const add = (id: string, url: string) =>
  db.query("select public.add_room_queue($1,$2)", [id, url]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261101000200_fandom_seed.sql",
    "20261102000400_room_fandom.sql",
    "20261102000500_room_player.sql",
    "20261103000600_voice.sql",
    "20261104000900_room_playback.sql",
    "20261104001000_room_signals.sql",
    "20261104001100_room_queue.sql",
    "20261106002000_room_lifecycle.sql",
    "20261108002200_music_rooms.sql",
    "20261109002400_optional_room_fandom.sql",
    "20261210003400_music_room_mode.sql",
    "20261211003500_music_queue_open.sql",
    // Safe to run twice.
    "20261211003500_music_queue_open.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  await db.exec("grant usage on schema public to service_role");
  for (const id of [owner, moderator, member])
    await db.query("insert into auth.users values($1,now())", [id]);
}, 120000);
beforeEach(rest);
afterAll(async () => {
  await db?.close();
});

describe("a music room's queue for members", () => {
  it("is open by default, as before the migration", async () => {
    const id = await room("music");
    await asUser(member);
    await add(id, track("a"));
    await db.query("select public.set_room_source($1,$2)", [id, track("a")]);
    expect(await queue(id)).toEqual([track("a")]);
  });

  it("closed by a moderator: only hosts add, import and switch; the queue stays", async () => {
    const id = await room("music");
    await asUser(member);
    await add(id, track("m"));
    await asUser(moderator);
    expect((await setOpen(id, false)).rows[0]).toEqual({
      set_room_members_queue: false,
    });
    await rest();
    await asUser(member);
    await expect(add(id, track("n"))).rejects.toThrow(/forbidden/);
    await expect(
      db.query("select public.add_room_queue_many($1,$2)", [id, [track("n")]]),
    ).rejects.toThrow(/forbidden/);
    await expect(
      db.query("select public.set_room_source($1,$2)", [id, track("m")]),
    ).rejects.toThrow(/room_unavailable/);
    await asUser(owner);
    await add(id, track("o"));
    await db.query("select public.set_room_source($1,$2)", [id, track("m")]);
    // Closing kept the member's track.
    expect(await queue(id)).toEqual([track("m"), track("o")]);
    await asUser(owner);
    await setOpen(id, true);
    await rest();
    await asUser(member);
    await add(id, track("p"));
    expect(await queue(id)).toHaveLength(3);
  });

  it("only hosts of an open music room change it", async () => {
    const music = await room("music"),
      video = await room("video");
    await asUser(member);
    await expect(setOpen(music, false)).rejects.toThrow(/forbidden/);
    await asUser(owner);
    await expect(setOpen(video, false)).rejects.toThrow(/forbidden/);
    await expect(setOpen(music, null)).rejects.toThrow(/invalid_request/);
    // Video rooms keep their rules: members queue, hosts switch.
    await asUser(member);
    await add(video, track("v"));
    await expect(
      db.query("select public.set_room_source($1,$2)", [video, track("v")]),
    ).rejects.toThrow(/room_unavailable/);
  });

  it("changing the music mode or the setting never touches the queue", async () => {
    const id = await room("music", "own");
    await asUser(member);
    await add(id, track("x"));
    await asUser(owner);
    await db.query("select public.set_room_music_mode($1,'synced')", [id]);
    await setOpen(id, false);
    await db.query("select public.set_room_music_mode($1,'own')", [id]);
    expect(await queue(id)).toEqual([track("x")]);
  });
});
