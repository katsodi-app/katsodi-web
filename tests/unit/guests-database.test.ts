import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Migration 3900: guests, with every migration before it applied, so a
// permission any of them grants to "members" is checked for guests too.
let db: PGlite;
let room = "";
const owner = "10000000-0000-4000-8000-000000000001",
  member = "10000000-0000-4000-8000-000000000002",
  guest = "10000000-0000-4000-8000-000000000003",
  other = "10000000-0000-4000-8000-000000000004";
const token = "A".repeat(43);
async function asUser(id: string | null) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ""]);
  await db.exec(`set role ${id ? "authenticated" : "anon"}`);
}
const one = async <T>(sql: string, args: unknown[] = []) =>
  (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v;
const say = (text: string) => one<string>("public.send_room_message($1,$2)", [room, text]);
const redeem = () => one("public.redeem_room_invite($1)", [token]);
const later = async () => {
  await db.exec("reset role");
  await db.exec("update public.room_messages set created_at = created_at - interval '5 seconds'");
  await asUser(guest);
};
async function openRoom(visibility = "private") {
  await asUser(owner);
  const id = await one<string>("public.create_room('Room','','video',$1,'','orbit')", [visibility]);
  await one("public.create_room_invite($1,$2)", [id, createHash("sha256").update(token).digest("hex")]);
  return id;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz,email text,created_at timestamptz default now(),is_anonymous boolean not null default false);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
     create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text unique,metadata jsonb);alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,update,delete on storage.objects to authenticated;`,
  );
  const files = readdirSync("supabase/migrations")
    .filter((name) => name.endsWith(".sql") && name <= "20261223003900_guests.sql")
    .sort();
  for (const file of [...files, "20261223003900_guests.sql"])
    await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
}, 120000);
beforeEach(async () => {
  await db.exec("reset role");
  await db.exec("delete from public.reports; delete from public.rooms; delete from auth.users");
  for (const id of [owner, member, other])
    await db.query("insert into auth.users(id,email_confirmed_at) values($1,now())", [id]);
  await db.query("insert into auth.users(id,is_anonymous) values($1,true)", [guest]);
  room = await openRoom();
});
afterAll(async () => {
  await db?.close();
});

describe("a guest", () => {
  it("enters by an invitation, sees the room and talks, slowly and without links", async () => {
    await asUser(null);
    expect(await one("public.guest_entry($1)", [token])).toBe("ok");
    await asUser(guest);
    await one("public.set_guest_name($1)", ["  Лёша   из  Омска "]);
    expect(await redeem()).toBe(room);
    expect((await db.query("select display_name, is_guest from public.profiles where id=$1", [guest])).rows).toEqual([
      { display_name: "Лёша из Омска", is_guest: true },
    ]);
    expect((await db.query("select 1 from public.room_members")).rows).toHaveLength(2);
    const id = await say("привет");
    await expect(say("ещё")).rejects.toThrow(/slow_down/);
    await later();
    for (const text of ["https://spam.example", "www.spam", "купи на spam.ru сейчас", "t.me/spam"])
      await expect(say(text)).rejects.toThrow(/guest_links/);
    await expect(say("а".repeat(501))).rejects.toThrow(/invalid_request/);
    await one("public.send_room_sticker($1,'hey')", [room]);
    await one("public.delete_room_message($1)", [id]);
    await one("public.send_room_reaction($1,'fire')", [room]);
    await one("public.room_enter($1)", [room]);
    await one("public.room_occupancy_ping($1)", [room]);
    await one("public.moderate_room($1,$2,'leave')", [room, guest]);
    expect((await db.query("select 1 from public.room_messages")).rows).toEqual([]);
  });
  it("writes at most 8 messages a minute", async () => {
    await asUser(guest);
    await redeem();
    for (let i = 0; i < 8; i++) {
      await say(`n ${i}`);
      await later();
    }
    await expect(say("n 9")).rejects.toThrow(/slow_down/);
  });
  it("can do nothing that needs an account", async () => {
    await asUser(guest);
    await redeem();
    const denied = [
      ["public.create_room('Room','','video','private','','orbit')", []],
      ["public.create_room_invite($1,$2)", [room, "a".repeat(64)]],
      ["public.add_room_queue($1,'https://example.org/v')", [room]],
      ["public.set_room_playback($1,'https://example.org','playing',0)", [room]],
      ["public.set_room_source($1,'https://example.org')", [room]],
      ["public.start_room_countdown($1,'')", [room]],
      ["public.set_room_guests($1,true)", [room]],
      ["public.request_room_demo($1,'https://example.org/v')", [room]],
      ["public.send_friend_request('someone')", []],
      ["public.block_user($1)", [owner]],
      ["public.claim_daily_xp()", []],
      ["public.request_fandom('Name','anime',null)", []],
      ["public.moderate_room($1,$2,'kick')", [room, owner]],
      ["public.chat_media_capabilities()", []],
    ] as const;
    for (const [sql, args] of denied) {
      const failed = await one(sql, [...args]).then(
        () => "",
        (error: Error) => error.message,
      );
      expect(failed, sql).toMatch(/authentication_required|forbidden/);
    }
    await expect(
      db.query("insert into storage.objects(bucket_id,name) values('chat-images',$1)", [
        `${room}/${guest}/30000000-0000-4000-8000-000000000001.webp`,
      ]),
    ).rejects.toThrow(/row-level security/);
    expect(
      (await db.query("update public.profiles set bio='x', display_name='Katsodi' where id=$1 returning id", [guest])).rows,
    ).toEqual([]);
    await db.exec("reset role");
    expect((await db.query("select 1 from public.xp_events where user_id=$1", [guest])).rows).toEqual([]);
  });
  it("sees nothing of rooms and people it is not with", async () => {
    await asUser(guest);
    expect((await db.query("select 1 from public.rooms")).rows).toEqual([]);
    expect((await db.query("select id from public.profiles")).rows).toEqual([{ id: guest }]);
    await expect(say("hi")).rejects.toThrow(/forbidden/);
  });
  it("cannot be made a moderator", async () => {
    await asUser(guest);
    await redeem();
    await asUser(owner);
    await expect(one("public.moderate_room($1,$2,'promote')", [room, guest])).rejects.toThrow(/guest_role/);
    await one("public.moderate_room($1,$2,'kick')", [room, guest]);
    await asUser(guest);
    await expect(redeem()).rejects.toThrow(/invite_unavailable/);
  });
  it("can be reported and suspended, and can report", async () => {
    await asUser(guest);
    await redeem();
    await one("public.report_content('user',$1,'abuse')", [owner]);
    await db.exec("reset role");
    await db.query("insert into public.account_suspensions(user_id) values($1)", [guest]);
    await asUser(guest);
    await expect(say("hi")).rejects.toThrow(/account_suspended/);
  });
  it("picks a sensible name", async () => {
    await asUser(guest);
    for (const name of ["a", "x".repeat(25), "@admin", "<b>hi", " "])
      await expect(one("public.set_guest_name($1)", [name])).rejects.toThrow(/invalid_request/);
    await asUser(member);
    await expect(one("public.set_guest_name('Name')")).rejects.toThrow(/forbidden/);
  });
  it("becomes an ordinary person once an email is confirmed", async () => {
    await db.exec("reset role");
    await db.query("update auth.users set is_anonymous=false, email_confirmed_at=now() where id=$1", [guest]);
    expect((await db.query("select is_guest from public.profiles where id=$1", [guest])).rows).toEqual([{ is_guest: false }]);
  });
});

describe("the hosts decide", () => {
  it("public rooms admit guests only when a host says so", async () => {
    const open = await openRoom("public").catch(() => "");
    expect(open).toBe("");
    await db.exec("reset role");
    await db.exec("delete from public.rooms");
    const id = await openRoom("public");
    await asUser(guest);
    expect(await one("public.guest_entry(null,$1)", [id])).toBe("closed");
    await expect(one("public.join_room($1)", [id])).rejects.toThrow(/guests_closed/);
    await asUser(member);
    await one("public.join_room($1)", [id]);
    await expect(one("public.set_room_guests($1,true)", [id])).rejects.toThrow(/forbidden/);
    await asUser(owner);
    expect(await one("public.set_room_guests($1,true)", [id])).toBe(true);
    await asUser(guest);
    expect(await one("public.guest_entry(null,$1)", [id])).toBe("ok");
    await one("public.join_room($1)", [id]);
    await asUser(owner);
    await one("public.set_room_guests($1,false)", [id]);
    await db.exec("reset role");
    expect(
      (await db.query("select user_id from public.room_members where status='active' order by 1")).rows,
    ).toEqual([{ user_id: owner }, { user_id: member }]);
  });
  it("a private room is not revealed without its invitation", async () => {
    await asUser(null);
    expect(await one("public.guest_entry(null,$1)", [room])).toBe("unavailable");
    expect(await one("public.guest_entry($1)", ["B".repeat(43)])).toBe("unavailable");
    expect(await one("public.guest_entry()")).toBe("ok");
  });
  it("holds 30 guests", async () => {
    await db.exec("reset role");
    await db.exec("update public.room_invites set max_uses = 100");
    for (let i = 0; i < 30; i++) {
      const id = `40000000-0000-4000-8000-0000000000${String(i).padStart(2, "0")}`;
      await db.query("insert into auth.users(id,is_anonymous) values($1,true)", [id]);
      await db.query("insert into public.room_members(room_id,user_id,role) values($1,$2,'member')", [room, id]);
    }
    await asUser(guest);
    expect(await one("public.guest_entry($1)", [token])).toBe("full");
    await expect(redeem()).rejects.toThrow(/guests_full/);
  });
});

it("old guests are cleaned up by the scheduler, and only by it", async () => {
  await asUser(guest);
  await redeem();
  await say("hi");
  await expect(one("public.cleanup_guests()")).rejects.toThrow(/permission denied/);
  await db.exec("reset role");
  const clean = async (age: string) => {
    await db.exec("reset role");
    await db.query("update auth.users set created_at = now() - $1::interval where is_anonymous", [age]);
    await db.exec("set role service_role");
    const count = await one<number>("public.cleanup_guests()");
    await db.exec("reset role");
    return count;
  };
  expect(await clean("1 hour")).toBe(0);
  expect(await clean("2 days")).toBe(0);
  expect(await clean("31 days")).toBe(1);
  expect((await db.query("select 1 from auth.users")).rows).toHaveLength(3);
});
