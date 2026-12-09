import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

// Migration 3300: the occupancy ping refreshes presence without signalling
// the room; entering, leaving and role changes still signal.
let db: PGlite, room: string;
const owner = "10000000-0000-4000-8000-000000000001",
  guest = "10000000-0000-4000-8000-000000000002";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
const call = async (user: string, fn: string) => {
  await asUser(user);
  await db.query(`select public.${fn}($1)`, [room]);
};
const signals = async () => {
  await db.exec("reset role");
  return (
    await db.query<{ topic: string }>(
      "select topic from realtime.sent order by n",
    )
  ).rows.map((r) => r.topic);
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261102000500_room_player.sql",
    "20261103000600_voice.sql",
    "20261104001000_room_signals.sql",
    "20261104001100_room_queue.sql",
    "20261106002000_room_lifecycle.sql",
    "20261207003100_room_presence_one_room.sql",
    "20261209003300_quiet_presence_signal.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [owner, guest])
    await db.query("insert into auth.users values($1,now())", [id]);
  // Stand-in for Supabase's realtime.send(payload, event, topic, private).
  await db.exec(`create schema realtime;
    create table realtime.sent(n serial, topic text);
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void
      language sql as $$ insert into realtime.sent(topic) values(topic) $$;`);
  await asUser(owner);
  room = (
    await db.query<{ id: string }>(
      "select public.create_room('Quiet','','video','public','','orbit') id",
    )
  ).rows[0].id;
}, 120000);
beforeEach(async () => {
  await db.exec("reset role");
  await db.exec("truncate realtime.sent");
});
afterAll(async () => {
  await db?.close();
});

it("a presence refresh from the occupancy ping does not signal the room", async () => {
  await call(owner, "room_occupancy_ping");
  await call(owner, "room_occupancy_ping");
  expect(await signals()).toEqual([]);
});
it("joining, leaving the page and coming back signal the room", async () => {
  await call(guest, "join_room");
  expect((await signals()).length).toBeGreaterThan(0);
  await db.exec("truncate realtime.sent");
  await call(guest, "room_leave_presence");
  expect(await signals()).toEqual([`room:${room}`]);
  await db.exec("truncate realtime.sent");
  await call(guest, "room_enter");
  expect(await signals()).toEqual([`room:${room}`]);
});
it("a role change still signals the room", async () => {
  await db.exec("reset role");
  await db.query(
    "update public.room_members set role = 'moderator' where room_id = $1 and user_id = $2",
    [room, guest],
  );
  expect(await signals()).toEqual([`room:${room}`]);
});
