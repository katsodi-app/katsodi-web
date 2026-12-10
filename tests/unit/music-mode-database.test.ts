import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, expect, it } from "vitest";

// Migration 3400: music rooms choose a shared player or everyone their own.
let db: PGlite;
const owner = "10000000-0000-4000-8000-000000000001",
  moderator = "10000000-0000-4000-8000-000000000002",
  member = "10000000-0000-4000-8000-000000000003",
  outsider = "10000000-0000-4000-8000-000000000004";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
async function create(format: string, mode: string | null) {
  await asUser(owner);
  const id = (
    await db.query<{ id: string }>(
      "select public.create_room('Room','',$1,'private','','orbit',null,$2) id",
      [format, mode],
    )
  ).rows[0].id;
  await db.exec("reset role");
  await db.query(
    "insert into public.room_members(room_id,user_id,role) values($1,$2,'moderator'),($1,$3,'member')",
    [id, moderator, member],
  );
  return id;
}
const mode = async (id: string) => {
  await db.exec("reset role");
  return (
    await db.query<{ music_mode: string }>(
      "select music_mode from public.rooms where id=$1",
      [id],
    )
  ).rows[0].music_mode;
};
const setMode = (id: string, value: string) =>
  db.query("select public.set_room_music_mode($1,$2)", [id, value]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261101000200_fandom_seed.sql",
    "20261102000400_room_fandom.sql",
    "20261104001000_room_signals.sql",
    "20261109002400_optional_room_fandom.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  await db.exec("grant usage on schema public to service_role");
  for (const id of [owner, moderator, member, outsider])
    await db.query("insert into auth.users values($1,now())", [id]);
  // A room made before the migration keeps playing for everyone.
  await asUser(owner);
  await db.query(
    "select public.create_room('Old','','music','private','','orbit')",
  );
  await db.exec("reset role");
  await db.exec(
    readFileSync(
      "supabase/migrations/20261210003400_music_room_mode.sql",
      "utf8",
    ),
  );
}, 120000);
afterAll(async () => {
  await db?.close();
});

it("keeps older rooms and calls synced, and stores the owner's choice", async () => {
  await db.exec("reset role");
  expect(
    (
      await db.query<{ music_mode: string }>(
        "select music_mode from public.rooms where name='Old'",
      )
    ).rows,
  ).toEqual([{ music_mode: "synced" }]);
  await asUser(owner);
  const plain = (
    await db.query<{ id: string }>(
      "select public.create_room('Seven','','music','private','','orbit') id",
    )
  ).rows[0].id;
  expect(await mode(plain)).toBe("synced");
  expect(await mode(await create("music", "own"))).toBe("own");
  expect(await mode(await create("music", "synced"))).toBe("synced");
  // A video room has no choice to make.
  expect(await mode(await create("video", "own"))).toBe("synced");
  await asUser(owner);
  await expect(
    db.query(
      "select public.create_room('Bad','','music','private','','orbit',null,'loud')",
    ),
  ).rejects.toThrow("invalid_music_mode");
});

it("lets the owner and moderators switch it, nobody else", async () => {
  const id = await create("music", "synced");
  await asUser(moderator);
  await setMode(id, "own");
  expect(await mode(id)).toBe("own");
  await asUser(owner);
  await setMode(id, "synced");
  expect(await mode(id)).toBe("synced");
  for (const who of [member, outsider]) {
    await asUser(who);
    await expect(setMode(id, "own")).rejects.toThrow("forbidden");
  }
  expect(await mode(id)).toBe("synced");
  await asUser(owner);
  await expect(setMode(id, "both")).rejects.toThrow("invalid_music_mode");
});

it("refuses video rooms and closed rooms", async () => {
  const video = await create("video", null),
    closed = await create("music", "synced");
  await db.query("update public.rooms set closed_at=now() where id=$1", [
    closed,
  ]);
  await asUser(owner);
  await expect(setMode(video, "own")).rejects.toThrow("forbidden");
  await expect(setMode(closed, "own")).rejects.toThrow("forbidden");
});
