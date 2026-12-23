import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Migration 3800: reports, the administrator's decisions and suspensions, on
// the real migrations in PGlite.
let db: PGlite;
let room = "";
const owner = "10000000-0000-4000-8000-000000000001",
  member = "10000000-0000-4000-8000-000000000002",
  stranger = "10000000-0000-4000-8000-000000000003",
  admin = "10000000-0000-4000-8000-000000000004";
async function asUser(id: string) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await db.exec("set role authenticated");
}
const one = async <T>(sql: string, args: unknown[] = []) =>
  (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v;
const say = (text: string) => one<string>("public.send_room_message($1,$2)", [room, text]);
const report = (type: string, target: string, reason = "abuse", note: string | null = null) =>
  one<string>("public.report_content($1,$2,$3,$4)", [type, target, reason, note]);
type Report = { id: string; status: string; content: Record<string, string>; same: number; suspended: boolean };
const queue = () => one<Report[]>("public.admin_reports()");
const decide = (id: string, remove: boolean, days: number | null, reason: string | null = null) =>
  one("public.decide_report($1,$2,$3,$4)", [id, remove, days, reason]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz,email text,created_at timestamptz default now());create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
     create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text unique,metadata jsonb);alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,update,delete on storage.objects to authenticated;`,
  );
  for (const file of [
    "20261101000100_foundation.sql",
    "20261101000300_chat_media.sql",
    "20261104000900_room_playback.sql",
    "20261104001400_friends.sql",
    "20261106001900_admin_fandom_requests.sql",
    "20261223003700_room_moments.sql",
    "20261223003800_reports_moderation.sql",
    // Safe to run twice.
    "20261223003800_reports_moderation.sql",
  ])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
  for (const id of [owner, member, stranger, admin])
    await db.query("insert into auth.users values($1,now())", [id]);
  await db.query("insert into public.admins(user_id) values($1)", [admin]);
}, 120000);
beforeEach(async () => {
  await db.exec("reset role");
  await db.exec(
    "delete from public.moderation_log; delete from public.reports; delete from public.account_suspensions; delete from public.rooms",
  );
  await asUser(owner);
  room = await one<string>("public.create_room('Room','','video','private','','orbit')");
  await db.exec("reset role");
  await db.query("insert into public.room_members(room_id,user_id,role) values($1,$2,'member')", [room, member]);
});
afterAll(async () => {
  await db?.close();
});

describe("reporting", () => {
  it("keeps the reported words after the message is deleted", async () => {
    await asUser(owner);
    const message = await say("bad words");
    await asUser(member);
    await report("message", message, "abuse", " look ");
    await asUser(owner);
    await one("public.delete_room_message($1)", [message]);
    await asUser(admin);
    expect(await queue()).toMatchObject([
      { status: "open", target_type: "message", note: "look", content: { text: "bad words", room: "Room" } },
    ]);
  });
  it("needs access to what is reported, and never oneself", async () => {
    await asUser(owner);
    const message = await say("private");
    await expect(report("message", message)).rejects.toThrow(/invalid_request/);
    await expect(report("room", room)).rejects.toThrow(/invalid_request/);
    await asUser(stranger);
    await expect(report("message", message)).rejects.toThrow(/forbidden/);
    await expect(report("room", room)).rejects.toThrow(/forbidden/);
    await expect(report("user", stranger)).rejects.toThrow(/invalid_request/);
    await expect(report("user", owner, "nonsense")).rejects.toThrow(/invalid_request/);
    await report("user", owner);
    await expect(report("user", "20000000-0000-4000-8000-000000000009")).rejects.toThrow(/forbidden/);
  });
  it("counts the same report once and limits a flood", async () => {
    await asUser(member);
    const first = await report("user", owner);
    expect(await report("user", owner, "spam")).toBe(first);
    await db.exec("reset role");
    for (let i = 0; i < 9; i++)
      await db.query(
        "insert into public.reports(reporter,target_type,target_id,reason) values($1,'user',gen_random_uuid(),'spam')",
        [member],
      );
    await asUser(member);
    await expect(report("room", room)).rejects.toThrow(/slow_down/);
  });
  it("shows a person their own reports, and nobody the queue but the administrator", async () => {
    await asUser(member);
    await report("user", owner);
    expect(await one<unknown[]>("public.my_reports()")).toHaveLength(1);
    await expect(queue()).rejects.toThrow(/forbidden/);
    await expect(one("public.admin_moderation_log()")).rejects.toThrow(/forbidden/);
    await expect(one("public.admin_suspensions()")).rejects.toThrow(/forbidden/);
    await expect(db.query("select * from public.reports")).rejects.toThrow(/permission denied/);
    await asUser(owner);
    expect(await one<unknown[]>("public.my_reports()")).toEqual([]);
  });
});

describe("decisions", () => {
  it("are the administrator's alone", async () => {
    await asUser(member);
    const id = await report("user", owner);
    await expect(decide(id, false, 0)).rejects.toThrow(/forbidden/);
    await expect(one("public.lift_suspension($1)", [owner])).rejects.toThrow(/forbidden/);
  });
  it("delete the message and answer every report about it", async () => {
    await asUser(owner);
    const message = await say("bad words");
    await asUser(member);
    await report("message", message);
    await db.exec("reset role");
    await db.query("insert into public.room_members(room_id,user_id,role) values($1,$2,'member')", [room, stranger]);
    await asUser(stranger);
    await report("message", message, "spam");
    await asUser(admin);
    const open = await queue();
    expect(open.map((r) => Number(r.same))).toEqual([2, 2]);
    await decide(open[0].id, true, null, "rude");
    expect((await queue()).map((r) => r.status)).toEqual(["actioned", "actioned"]);
    expect(await one<unknown[]>("public.admin_moderation_log()")).toMatchObject([
      { action: "delete_message", detail: "rude" },
    ]);
    await expect(decide(open[1].id, false, null)).rejects.toThrow(/request_unavailable/);
    await db.exec("reset role");
    expect((await db.query("select 1 from public.room_messages")).rows).toEqual([]);
  });
  it("close a room, or dismiss and change nothing", async () => {
    await asUser(member);
    const about = await report("room", room, "illegal");
    const person = await report("user", owner);
    await asUser(admin);
    await expect(decide(person, true, null)).rejects.toThrow(/invalid_request/);
    await decide(person, false, null);
    expect((await queue()).find((r) => r.id === person)?.status).toBe("dismissed");
    await decide(about, true, null);
    await db.exec("reset role");
    expect((await db.query<{ closed: boolean }>("select closed_at is not null closed from public.rooms")).rows).toEqual([
      { closed: true },
    ]);
  });
});

describe("a suspended account", () => {
  const suspend = async (who: string, days: number) => {
    await asUser(who === member ? owner : member);
    const id = await report("user", who);
    await asUser(admin);
    await decide(id, false, days, "because");
  };
  it("cannot act, leaves rooms and learns why", async () => {
    await suspend(member, 7);
    await asUser(member);
    await expect(say("hello")).rejects.toThrow(/account_suspended/);
    await expect(one("public.create_room('Room','','video','public','','orbit')")).rejects.toThrow(/account_suspended/);
    await expect(report("user", owner)).rejects.toThrow(/account_suspended/);
    expect((await db.query("update public.profiles set bio='x' where id=$1 returning id", [member])).rows).toEqual([]);
    expect(await one<{ reason: string }>("public.my_suspension()")).toMatchObject({ reason: "because" });
    expect((await db.query("select * from public.room_messages")).rows).toEqual([]);
    await db.exec("reset role");
    expect(
      (await db.query<{ status: string }>("select status from public.room_members where user_id=$1", [member])).rows,
    ).toEqual([{ status: "left" }]);
  });
  it("has its own rooms closed", async () => {
    await suspend(owner, 0);
    await db.exec("reset role");
    expect((await db.query("select 1 from public.rooms where closed_at is null")).rows).toEqual([]);
  });
  it("comes back when the time is up or the administrator lifts it", async () => {
    await suspend(member, 1);
    await db.exec("reset role");
    await db.exec("update public.account_suspensions set until = now() - interval '1 second'");
    await asUser(member);
    expect(await one("public.my_suspension()")).toBeNull();
    await report("user", owner);
    await db.exec("reset role");
    await db.exec("update public.account_suspensions set until = null");
    await asUser(admin);
    expect(await one<unknown[]>("public.admin_suspensions()")).toHaveLength(1);
    await one("public.lift_suspension($1)", [member]);
    await asUser(member);
    expect(await one("public.my_suspension()")).toBeNull();
  });
  it("is never the administrator", async () => {
    await asUser(member);
    const id = await report("user", admin);
    await asUser(admin);
    await expect(decide(id, false, 7)).rejects.toThrow(/invalid_request/);
  });
});

it("lets the administrator open a reported picture, and only while the report is open", async () => {
  const path = `${room}/${member}/30000000-0000-4000-8000-000000000001.webp`;
  await db.exec("reset role");
  await db.query("insert into storage.objects(bucket_id,name) values('chat-images',$1)", [path]);
  const seen = async () => (await db.query("select name from storage.objects")).rows.length;
  await asUser(admin);
  expect(await seen()).toBe(0);
  await db.exec("reset role");
  await db.query(
    "insert into public.reports(reporter,target_type,target_id,reason,image_path) values($1,'message',gen_random_uuid(),'sexual',$2)",
    [owner, path],
  );
  await asUser(admin);
  expect(await seen()).toBe(1);
  await asUser(stranger);
  expect(await seen()).toBe(0);
  await db.exec("reset role");
  await db.exec("update public.reports set status='dismissed'");
  await asUser(admin);
  expect(await seen()).toBe(0);
});

it("knows whom the caller has blocked", async () => {
  await asUser(member);
  await one("public.block_user($1)", [owner]);
  expect(await one<string[]>("public.my_blocked_ids()")).toEqual([owner]);
  await asUser(owner);
  expect(await one<string[]>("public.my_blocked_ids()")).toEqual([]);
});
