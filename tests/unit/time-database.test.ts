import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

// Migration 2900: hours on profiles, time with friends, recommendation signals.
let db: PGlite;
const ana = "10000000-0000-4000-8000-000000000001",
  ben = "10000000-0000-4000-8000-000000000002",
  cy = "10000000-0000-4000-8000-000000000003";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
async function asGuest() {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  await db.exec("set role anon");
}
const room = async (name: string, url: string, fandom: string | null) =>
  (
    await db.query<{ id: string }>(
      "select public.create_room($1,'','video','public',$2,'orbit',$3) id",
      [name, url, fandom],
    )
  ).rows[0].id;
// Moves every heartbeat in a room back so the next ping counts a minute.
const age = async (roomId: string) => {
  await db.exec("reset role");
  await db.query(
    "update public.room_presence set last_ping = clock_timestamp() - interval '61 seconds' where room_id=$1",
    [roomId],
  );
};
const ping = async (user: string, roomId: string) => {
  await asUser(user);
  await db.query("select public.room_presence_ping($1)", [roomId]);
};
const json = async <T,>(sql: string, params: unknown[] = []) =>
  (await db.query<{ j: T }>(sql, params)).rows[0].j;

let anime: string, other: string;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261101000200_fandom_seed.sql",
    "20261102000400_room_fandom.sql",
    "20261104001400_friends.sql",
    "20261104001500_progression.sql",
    "20261109002400_optional_room_fandom.sql",
    "20261203002900_time_and_recommendations.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [ana, ben, cy])
    await db.query("insert into auth.users values($1,now())", [id]);
  const fandom = (
    await db.query<{ id: string }>("select id from public.fandoms order by id limit 1")
  ).rows[0].id;
  await asUser(ana);
  anime = await room("Anime night", "https://www.youtube.com/watch?v=abc", fandom);
  other = await room("Chat", "", null);
  for (const user of [ben, cy]) {
    await asUser(user);
    await db.query("select public.join_room($1)", [anime]);
  }
  // Ana and Ben are friends; Cy is not anyone's friend.
  await db.exec("reset role");
  await db.query(
    "insert into public.friendships(user_a,user_b) values (least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid))",
    [ana, ben],
  );
}, 120000);
afterAll(async () => {
  await db?.close();
});

it("counts a shared minute once for both friends, and nothing for non-friends", async () => {
  for (let minute = 0; minute < 3; minute++) {
    await age(anime);
    await ping(ana, anime);
    await ping(ben, anime);
    await ping(cy, anime);
  }
  await asUser(ana);
  const mine = await json<{ user_id: string; seconds: number }[]>(
    "select public.my_friend_time() j",
  );
  // Three minutes each, 30 s per side when the other is there: Ana's first
  // ping finds nobody yet, every later ping finds the friend (5 × 30 s).
  expect(mine).toEqual([{ user_id: ben, seconds: 150 }]);
  await asUser(cy);
  expect(await json("select public.my_friend_time() j")).toEqual([]);
  // Nobody reads the table itself.
  await expect(db.query("select * from public.friend_time")).rejects.toThrow();
});

it("sums hours, fandoms and sites for a profile the caller may see", async () => {
  await asUser(ben);
  const stats = await json<{
    minutes: number;
    fandoms: { id: string; minutes: number }[];
    sites: { host: string; minutes: number }[];
  }>("select public.profile_stats($1) j", [ana]);
  expect(stats.minutes).toBeGreaterThan(0);
  expect(stats.fandoms).toHaveLength(1);
  expect(stats.sites).toEqual([{ host: "youtube.com", minutes: stats.minutes }]);
});

it("gives each person their own signals only, and guests none", async () => {
  await asUser(ana);
  const signals = await json<{
    fandoms: Record<string, number>;
    sites: Record<string, number>;
    rooms: Record<string, { minutes: number }>;
    friends_live: Record<string, number>;
  }>("select public.recommendation_signals() j");
  expect(Object.keys(signals.fandoms)).toHaveLength(1);
  expect(signals.sites["youtube.com"]).toBeGreaterThan(0);
  expect(signals.rooms[anime].minutes).toBeGreaterThan(0);
  expect(signals.rooms[other]).toBeUndefined();
  // Ben pinged within three minutes: Ana's friend is live in that room.
  expect(signals.friends_live[anime]).toBe(1);
  await asGuest();
  await expect(db.query("select public.recommendation_signals()")).rejects.toThrow();
});

it("tells guests how many people are in public rooms, without names", async () => {
  await asGuest();
  const live = await json<Record<string, number>>("select public.public_room_live() j");
  expect(live[anime]).toBe(3);
  expect(live[other]).toBeUndefined();
});
