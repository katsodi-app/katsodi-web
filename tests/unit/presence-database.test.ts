import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { presentMembers } from "@/lib/server/network-data";

// Migration 3100: one person, one room at a time.
let db: PGlite;
const owner = "10000000-0000-4000-8000-000000000001",
  guest = "10000000-0000-4000-8000-000000000002";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
const room = async (name: string, visibility = "public") => {
  await asUser(owner);
  return (
    await db.query<{ id: string }>(
      "select public.create_room($1,'','video',$2,'','orbit') id",
      [name, visibility],
    )
  ).rows[0].id;
};
/** Rooms where the person is marked present, by name. */
const presentIn = async (user: string) => {
  await db.exec("reset role");
  return (
    await db.query<{ name: string }>(
      `select r.name from public.room_members m join public.rooms r on r.id = m.room_id
        where m.user_id = $1 and m.present_at is not null order by r.name`,
      [user],
    )
  ).rows.map((r) => r.name);
};
const call = async (user: string, fn: string, roomId: string) => {
  await asUser(user);
  await db.query(`select public.${fn}($1)`, [roomId]);
};
const staleFor = async (user: string, roomId: string, minutes: number) => {
  await db.exec("reset role");
  await db.query(
    "update public.room_members set present_at = now() - make_interval(mins => $3) where room_id = $1 and user_id = $2",
    [roomId, user, minutes],
  );
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261103000600_voice.sql",
    "20261104001100_room_queue.sql",
    "20261106002000_room_lifecycle.sql",
    "20261207003100_room_presence_one_room.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [owner, guest])
    await db.query("insert into auth.users values($1,now())", [id]);
}, 120000);
afterAll(async () => {
  await db?.close();
});

it("joining a room moves the person out of the room they were in", async () => {
  const a = await room("A first"),
    b = await room("B second");
  // The owner created both: only the newest holds them.
  expect(await presentIn(owner)).toEqual(["B second"]);
  await call(guest, "join_room", a);
  expect(await presentIn(guest)).toEqual(["A first"]);
  await call(guest, "join_room", b);
  expect(await presentIn(guest)).toEqual(["B second"]);
  // Membership itself stays: chat and roles are untouched.
  await asUser(guest);
  await db.query("select public.send_room_message($1,'still a member')", [a]);
});

it("opening a room takes presence; an old tab's ping cannot take it back", async () => {
  const a = await room("C old tab"),
    b = await room("D new tab");
  await call(guest, "join_room", a);
  await call(guest, "join_room", b);
  await call(guest, "room_enter", a);
  expect(await presentIn(guest)).toEqual(["C old tab"]);
  // B's page is still open somewhere and pings: A stays where the person is.
  await call(guest, "room_occupancy_ping", b);
  expect(await presentIn(guest)).toEqual(["C old tab"]);
  // A's page closed without saying so: two quiet minutes later B's ping wins.
  await staleFor(guest, a, 3);
  await call(guest, "room_occupancy_ping", b);
  expect(await presentIn(guest)).toEqual(["D new tab"]);
});

it("closing the page, leaving and being removed clear presence", async () => {
  const a = await room("E closing");
  await call(guest, "join_room", a);
  await call(guest, "room_leave_presence", a);
  expect(await presentIn(guest)).toEqual([]);
  await call(guest, "room_enter", a);
  expect(await presentIn(guest)).toEqual(["E closing"]);
  await asUser(guest);
  await db.query("select public.moderate_room($1,$2,'leave')", [a, guest]);
  expect(await presentIn(guest)).toEqual([]);
  // Not a member any more: entering changes nothing.
  await call(guest, "room_enter", a);
  expect(await presentIn(guest)).toEqual([]);
});

it("the owner leaving for another room keeps their room", async () => {
  const mine = await room("F owned");
  const other = await room("G elsewhere");
  await call(owner, "room_enter", other);
  await db.exec("reset role");
  const kept = await db.query<{ role: string; status: string; closed: boolean }>(
    `select m.role, m.status, r.closed_at is not null closed from public.room_members m
      join public.rooms r on r.id = m.room_id where m.room_id = $1 and m.user_id = $2`,
    [mine, owner],
  );
  expect(kept.rows).toEqual([{ role: "owner", status: "active", closed: false }]);
  expect(await presentIn(owner)).toEqual(["G elsewhere"]);
});

it("live counts use the same mark", async () => {
  const a = await room("H counted"),
    elsewhere = await room("I elsewhere", "private");
  await call(owner, "room_enter", a);
  await call(guest, "join_room", a);
  const live = async () => {
    await asUser(guest);
    return (
      await db.query<{ live: Record<string, number> }>(
        "select public.public_room_live() live",
      )
    ).rows[0].live[a];
  };
  expect(await live()).toBe(2); // the owner and the guest
  await call(owner, "room_enter", elsewhere);
  expect(await live()).toBe(1); // the owner has moved on
});

it("the snapshot lists the viewer and fresh members only", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const rows = [
    { user_id: "me", present_at: null },
    { user_id: "here", present_at: "2026-12-07T11:59:30Z" },
    { user_id: "stale", present_at: "2026-12-07T11:57:00Z" },
    { user_id: "elsewhere", present_at: null },
    { user_id: "old-server" },
  ];
  expect(presentMembers(rows, "me", now).map((m) => m.user_id)).toEqual([
    "me",
    "here",
    "old-server",
  ]);
});
