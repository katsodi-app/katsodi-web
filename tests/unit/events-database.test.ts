import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// Migration 4000: events, notifications and push, on every migration before it.
let db: PGlite;
const host = "10000000-0000-4000-8000-000000000001",
  ann = "10000000-0000-4000-8000-000000000002",
  ben = "10000000-0000-4000-8000-000000000003",
  guest = "10000000-0000-4000-8000-000000000004";
type Notice = { id: string; kind: string; read: boolean; data: Record<string, string | null> };
type Event = { id: string; title: string; count: number; going: boolean; mine: boolean; room_open: boolean };
async function asUser(id: string | null) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ""]);
  await db.exec(`set role ${id ? "authenticated" : "anon"}`);
}
const one = async <T>(sql: string, args: unknown[] = []) =>
  (await db.query<{ v: T }>(`select ${sql} v`, args)).rows[0].v;
const inMinutes = (n: number) => new Date(Date.now() + n * 60000).toISOString();
const create = (minutes = 60, visibility = "public") =>
  one<string>("public.create_event('Movie night','','" + inMinutes(minutes) + "','video',$1)", [visibility]);
const go = (event: string, going = true) => one("public.attend_event($1,$2)", [event, going]);
const events = async () => (await one<{ events: Event[] }>("public.list_events()")).events;
const notices = async () => (await one<{ unread: number; items: Notice[] }>("public.my_notifications()"));
const scheduler = async () => {
  await db.exec("reset role");
  await db.exec("set role service_role");
  return one<{ kind: string; endpoint: string; locale: string }[]>("public.claim_push()");
};
const move = async (event: string, minutes: number) => {
  await db.exec("reset role");
  await db.query("update public.room_events set starts_at=$2 where id=$1", [event, inMinutes(minutes)]);
};
const subscribe = (name: string) =>
  one("public.save_push_subscription($1,$2,$3,'ru')", [`https://push.example/${name}`, "B".repeat(87), "a".repeat(22)]);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(
    `create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email_confirmed_at timestamptz,email text,created_at timestamptz default now(),is_anonymous boolean not null default false);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
     create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text unique,metadata jsonb);alter table storage.objects enable row level security;grant usage on schema storage to anon,authenticated;grant select,insert,update,delete on storage.objects to authenticated;`,
  );
  const last = "20261223004000_events_notifications.sql";
  const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql") && f <= last).sort();
  for (const file of [...files, last]) await db.exec(readFileSync(`supabase/migrations/${file}`, "utf8"));
}, 120000);
beforeEach(async () => {
  await db.exec("reset role");
  await db.exec("delete from public.room_events; delete from public.rooms; delete from auth.users");
  for (const id of [host, ann, ben]) await db.query("insert into auth.users(id,email_confirmed_at) values($1,now())", [id]);
  await db.query("insert into auth.users(id,is_anonymous) values($1,true)", [guest]);
});
afterAll(async () => {
  await db?.close();
});

describe("planning", () => {
  it("lists public events for everyone and link events only for those coming", async () => {
    await asUser(host);
    const open = await create(60);
    const secret = await create(120, "link");
    expect((await events()).map((e) => [e.id, e.mine, e.going, Number(e.count)])).toEqual([
      [open, true, true, 1],
      [secret, true, true, 1],
    ]);
    await asUser(null);
    expect((await events()).map((e) => e.id)).toEqual([open]);
    expect(await one<Event>("public.get_event($1)", [secret])).toMatchObject({ title: "Movie night", going: false });
    await expect(go(open)).rejects.toThrow(/permission denied/);
    await asUser(ann);
    await go(secret);
    expect((await events()).map((e) => [e.id, e.going])).toEqual([[open, false], [secret, true]]);
    await go(secret, false);
    expect(await events()).toHaveLength(1);
  });
  it("refuses a past or distant time, a bad link, guests and too many events", async () => {
    await asUser(host);
    await expect(create(1)).rejects.toThrow(/event_time/);
    await expect(create(60 * 24 * 91)).rejects.toThrow(/event_time/);
    await expect(
      one("public.create_event('Movie','','" + inMinutes(60) + "','video','public',null,'http://x')"),
    ).rejects.toThrow(/violates check/);
    for (let i = 0; i < 10; i++) await create();
    await expect(create()).rejects.toThrow(/event_limit/);
    await asUser(guest);
    await expect(create()).rejects.toThrow(/authentication_required/);
  });
  it("only the host changes, cancels or opens it", async () => {
    await asUser(host);
    const id = await create(20);
    await asUser(ann);
    await go(id);
    for (const sql of ["public.cancel_event($1)", "public.open_event_room($1)", `public.update_event($1,'Other','','${inMinutes(90)}')`])
      await expect(one(sql, [id])).rejects.toThrow(/forbidden/);
  });
  it("hides events from people the host blocked", async () => {
    await asUser(host);
    const id = await create();
    await one("public.block_user($1)", [ann]);
    await asUser(ann);
    expect(await events()).toEqual([]);
    expect(await one("public.get_event($1)", [id])).toBeNull();
    await expect(go(id)).rejects.toThrow(/event_unavailable/);
  });
});

describe("notifications", () => {
  it("remind once, 15 minutes before, and again when the time moves", async () => {
    await asUser(host);
    const id = await create(60);
    await asUser(ann);
    await go(id);
    expect((await notices()).items).toEqual([]);
    await move(id, 14);
    await asUser(ann);
    expect(await notices()).toMatchObject({ unread: 1, items: [{ kind: "event_soon", data: { event_id: id } }] });
    await one("public.read_notifications()");
    expect(await notices()).toMatchObject({ unread: 0, items: [{ read: true }] });
    await asUser(host);
    await one(`public.update_event($1,'Later','','${inMinutes(100)}')`, [id]);
    expect((await notices()).items).toEqual([]);
    await asUser(ann);
    expect((await notices()).items.map((n) => n.kind).sort()).toEqual(["event_moved", "event_soon"]);
    await move(id, 10);
    await asUser(ann);
    expect(await notices()).toMatchObject({ unread: 2 });
  });
  it("tell of the opened room, which the link then lets in", async () => {
    await asUser(host);
    const id = await create(60, "link");
    await expect(one("public.open_event_room($1)", [id])).rejects.toThrow(/event_time/);
    await asUser(ann);
    await go(id);
    await expect(one("public.enter_event_room($1)", [id])).rejects.toThrow(/event_unavailable/);
    await move(id, 10);
    await asUser(host);
    const room = await one<string>("public.open_event_room($1)", [id]);
    expect(await one("public.open_event_room($1)", [id])).toBe(room);
    await asUser(ann);
    expect(await notices()).toMatchObject({ unread: 1, items: [{ kind: "event_open", data: { room_id: room } }] });
    expect(await one("public.enter_event_room($1)", [id])).toBe(room);
    // The event's room is private, and private rooms admit guests by a link.
    await asUser(guest);
    expect(await one("public.enter_event_room($1)", [id])).toBe(room);
    expect((await one<Event>("public.get_event($1)", [id])).room_open).toBe(true);
    // The room disappeared empty: the host may open another.
    await db.exec("reset role");
    await db.exec("delete from public.rooms");
    await asUser(host);
    expect(await one("public.open_event_room($1)", [id])).not.toBe(room);
  });
  it("tell of a cancelled event and drop its reminder", async () => {
    await asUser(host);
    const id = await create(10);
    await asUser(ann);
    await go(id);
    await notices();
    await asUser(host);
    await one("public.cancel_event($1)", [id]);
    expect(await events()).toEqual([]);
    await asUser(ann);
    expect((await notices()).items.map((n) => n.kind)).toEqual(["event_cancelled"]);
  });
  it("carry a friend's invitation until it is answered", async () => {
    await asUser(host);
    const room = await one<string>("public.create_room('Room','','video','private','','orbit')");
    await db.exec("reset role");
    await db.query("insert into public.friendships(user_a,user_b) values(least($1::uuid,$2::uuid),greatest($1::uuid,$2::uuid))", [host, ann]);
    await asUser(host);
    await one("public.invite_friend_to_room($1,$2)", [room, ann]);
    await asUser(ann);
    const [notice] = (await notices()).items;
    expect(notice).toMatchObject({ kind: "room_invite", data: { room_id: room, room_name: "Room" } });
    await one("public.answer_room_invite($1,true)", [notice.data.invite_id]);
    expect((await notices()).items).toEqual([]);
  });
});

describe("push", () => {
  it("hands each notice out once, to the person's browsers, to the scheduler only", async () => {
    await asUser(host);
    const id = await create(10);
    await subscribe("host");
    await asUser(ann);
    await go(id);
    await subscribe("ann");
    await asUser(ben);
    await subscribe("ben");
    await expect(one("public.claim_push()")).rejects.toThrow(/permission denied/);
    await expect(one("public.drop_push_subscription('https://push.example/ann')")).rejects.toThrow(/permission denied/);
    expect((await scheduler()).map((p) => [p.kind, p.endpoint]).sort()).toEqual([
      ["event_soon", "https://push.example/ann"],
      ["event_soon", "https://push.example/host"],
    ]);
    expect(await scheduler()).toEqual([]);
  });
  it("does not push what was already read or is over", async () => {
    await asUser(host);
    await create(10);
    await subscribe("host");
    await notices();
    await one("public.read_notifications()");
    expect(await scheduler()).toEqual([]);
  });
  it("follows the browser to the newest account and stops when told", async () => {
    await asUser(ann);
    await subscribe("shared");
    await asUser(ben);
    await subscribe("shared");
    await asUser(ann);
    await one("public.delete_push_subscription('https://push.example/shared')");
    await db.exec("reset role");
    expect((await db.query("select user_id from public.push_subscriptions")).rows).toEqual([{ user_id: ben }]);
    await asUser(guest);
    await expect(subscribe("guest")).rejects.toThrow(/authentication_required/);
  });
});
