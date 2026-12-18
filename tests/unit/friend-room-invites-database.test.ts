import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Migration 3600: a member invites a friend to a room; the invitation is
// open for 3 minutes. Runs the real migrations on PGlite.
let db: PGlite;
const owner = "10000000-0000-4000-8000-000000000001",
  member = "10000000-0000-4000-8000-000000000002",
  friend = "10000000-0000-4000-8000-000000000003",
  stranger = "10000000-0000-4000-8000-000000000004";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
async function room(visibility: "public" | "private") {
  await asUser(owner);
  const id = (
    await db.query<{ id: string }>(
      "select public.create_room('Room','','video',$1,'','orbit',null) id",
      [visibility],
    )
  ).rows[0].id;
  await db.exec("reset role");
  await db.query(
    "insert into public.room_members(room_id,user_id,role) values($1,$2,'member')",
    [id, member],
  );
  return id;
}
const invite = (roomId: string, to: string) =>
  db.query<{ ends: string }>("select public.invite_friend_to_room($1,$2) ends", [roomId, to]);
const mine = async () =>
  (await db.query<{ list: Array<Record<string, string>> }>("select public.my_room_invites() list"))
    .rows[0].list;
const answer = (id: string, accept: boolean) =>
  db.query<{ room: string | null }>("select public.answer_room_invite($1,$2) room", [id, accept]);
// Waits out the 20-second renewal limit.
const rest = async () => {
  await db.exec("reset role");
  await db.query(
    "update public.room_friend_invites set created_at = created_at - interval '1 minute'",
  );
};

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261101000200_fandom_seed.sql",
    "20261102000400_room_fandom.sql",
    "20261104001400_friends.sql",
    "20261109002400_optional_room_fandom.sql",
    "20261218003600_friend_room_invites.sql",
    // Safe to run twice.
    "20261218003600_friend_room_invites.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [owner, member, friend, stranger])
    await db.query("insert into auth.users values($1,now())", [id]);
  // owner and member are both friends of `friend`; nobody knows `stranger`.
  await db.query(
    "insert into public.friendships(user_a,user_b) values(least($1::uuid,$3::uuid),greatest($1::uuid,$3::uuid)),(least($2::uuid,$3::uuid),greatest($2::uuid,$3::uuid))",
    [owner, member, friend],
  );
}, 120000);
beforeEach(async () => {
  await db.exec("reset role");
  await db.exec("delete from public.room_friend_invites; delete from public.user_blocks");
});
afterAll(async () => {
  await db?.close();
});

describe("inviting a friend to a room", () => {
  it("shows the friend an invitation for 3 minutes, with the room and who sent it", async () => {
    const id = await room("public");
    await asUser(member);
    const ends = new Date((await invite(id, friend)).rows[0].ends).getTime();
    expect(ends - Date.now()).toBeGreaterThan(170_000);
    expect(ends - Date.now()).toBeLessThanOrEqual(180_000);
    await asUser(friend);
    const list = await mine();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ room_id: id, room_name: "Room", room_format: "video", from_id: member });
    // Nobody else sees it.
    await asUser(owner);
    expect(await mine()).toEqual([]);
  });

  it("is gone after 3 minutes", async () => {
    const id = await room("public");
    await asUser(member);
    await invite(id, friend);
    await db.exec("reset role");
    await db.query("update public.room_friend_invites set expires_at = now() - interval '1 second'");
    await asUser(friend);
    expect(await mine()).toEqual([]);
    await db.exec("reset role");
    const inviteId = (await db.query<{ id: string }>("select id from public.room_friend_invites")).rows[0].id;
    await asUser(friend);
    await expect(answer(inviteId, true)).rejects.toThrow(/invite_unavailable/);
  });

  it("only reaches friends, and the same answer covers strangers and blocks", async () => {
    const id = await room("public");
    await asUser(member);
    await expect(invite(id, stranger)).rejects.toThrow(/friend_unavailable/);
    await db.exec("reset role");
    await db.query("insert into public.user_blocks(blocker,blocked) values($1,$2)", [friend, member]);
    await asUser(member);
    await expect(invite(id, friend)).rejects.toThrow(/friend_unavailable/);
  });

  it("from a private room: hosts only; accepting admits the friend as a member", async () => {
    const id = await room("private");
    await asUser(member);
    await expect(invite(id, friend)).rejects.toThrow(/forbidden/);
    await asUser(owner);
    await invite(id, friend);
    await asUser(friend);
    const [open] = await mine();
    expect((await answer(open.id, true)).rows[0].room).toBe(id);
    await db.exec("reset role");
    const row = await db.query<{ role: string; status: string }>(
      "select role,status from public.room_members where room_id=$1 and user_id=$2",
      [id, friend],
    );
    expect(row.rows[0]).toEqual({ role: "member", status: "active" });
    // Answered: no longer listed, and not twice.
    await asUser(friend);
    expect(await mine()).toEqual([]);
    await expect(answer(open.id, true)).rejects.toThrow(/invite_unavailable/);
  });

  it("declining hides it and admits nobody", async () => {
    const id = await room("private");
    await asUser(owner);
    await invite(id, friend);
    await asUser(friend);
    const [open] = await mine();
    expect((await answer(open.id, false)).rows[0].room).toBeNull();
    expect(await mine()).toEqual([]);
    await db.exec("reset role");
    const row = await db.query("select 1 from public.room_members where room_id=$1 and user_id=$2", [id, friend]);
    expect(row.rows).toEqual([]);
  });

  it("renews instead of piling up, not more often than every 20 seconds", async () => {
    const id = await room("public");
    await asUser(member);
    await invite(id, friend);
    await expect(invite(id, friend)).rejects.toThrow(/slow_down/);
    await rest();
    await asUser(member);
    await invite(id, friend);
    await asUser(friend);
    expect(await mine()).toHaveLength(1);
  });

  it("nobody outside the room, and no closed room, can invite", async () => {
    const id = await room("public");
    await asUser(friend);
    await expect(invite(id, owner)).rejects.toThrow(/forbidden/);
    await db.exec("reset role");
    await db.query("update public.rooms set closed_at = now() where id=$1", [id]);
    await asUser(member);
    await expect(invite(id, friend)).rejects.toThrow(/forbidden/);
  });
});
