-- Katsodi 4000: planned evenings ("I'm coming") and notifications.
-- * An event has a title, a time and, if the host likes, what to watch. It
--   is public (listed for everyone) or by link (its id is the secret). It is
--   not a room: rooms disappear after 30 empty minutes, so the host opens
--   one from 30 minutes before the start until 3 hours after it.
-- * Everyone who said "I'm coming" is told 15 minutes before the start, when
--   the room opens, and when the event moves or is cancelled.
-- * notifications is the one list all devices read. Friends' invitations to
--   a room (3600) appear there too. The website's scheduler sends the new
--   ones to browsers that agreed to push (claim_push); bodies are encrypted
--   for that browser by the server.
-- Needs 0100, 0400, 1400, 3400, 3600, 3700 and 3900. Safe to run more than once.
begin;

create table if not exists public.room_events (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references public.profiles on delete cascade,
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null default '' check (char_length(description) <= 500),
  format text not null check (format in ('video','music')),
  visibility text not null check (visibility in ('public','link')),
  fandom_id text references public.fandoms on delete set null,
  url text not null default '' check (char_length(url) <= 2048 and (url = '' or url ~ '^https://[^[:space:]]+$')),
  starts_at timestamptz not null,
  room_id uuid references public.rooms on delete set null,
  opened_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists room_events_upcoming on public.room_events(starts_at) where cancelled_at is null;
create index if not exists room_events_host on public.room_events(host_id, starts_at);
create table if not exists public.event_attendees (
  event_id uuid not null references public.room_events on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  reminded_at timestamptz,
  primary key (event_id, user_id)
);
create index if not exists event_attendees_user on public.event_attendees(user_id);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null check (kind in ('event_soon','event_open','event_moved','event_cancelled','room_invite')),
  -- One notice per thing: repeating it replaces the old one.
  ref uuid not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default clock_timestamp(),
  -- After this it is no longer worth interrupting anyone.
  expires_at timestamptz not null,
  read_at timestamptz,
  pushed_at timestamptz,
  unique (user_id, kind, ref)
);
create index if not exists notifications_user on public.notifications(user_id, created_at desc);
create index if not exists notifications_push on public.notifications(created_at) where pushed_at is null;
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1024 and endpoint ~ '^https://[^[:space:]]+$'),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth text not null check (auth ~ '^[A-Za-z0-9_-]{22}$'),
  locale text not null default 'en' check (locale in ('ru','en','pl')),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists push_subscriptions_user on public.push_subscriptions(user_id);

alter table public.room_events enable row level security;
alter table public.event_attendees enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.room_events, public.event_attendees, public.notifications, public.push_subscriptions
  from public, anon, authenticated;

create or replace function private.notify(p_user uuid, p_kind text, p_ref uuid, p_data jsonb, p_expires timestamptz)
returns void language sql security definer set search_path='' as $$
  insert into public.notifications(user_id, kind, ref, data, expires_at)
    values (p_user, p_kind, p_ref, p_data, p_expires)
    on conflict (user_id, kind, ref) do update set data = excluded.data, expires_at = excluded.expires_at,
      created_at = clock_timestamp(), read_at = null, pushed_at = null;
$$;
create or replace function private.event_data(e public.room_events) returns jsonb
language sql immutable set search_path='' as $$
  select jsonb_build_object('event_id', e.id, 'title', e.title, 'starts_at', e.starts_at, 'room_id', e.room_id);
$$;
-- Everyone coming, except the person who did it.
create or replace function private.notify_attendees(e public.room_events, p_kind text, p_except uuid, p_expires timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare a record;
begin
  for a in select user_id from public.event_attendees where event_id = e.id and user_id is distinct from p_except loop
    perform private.notify(a.user_id, p_kind, e.id, private.event_data(e), p_expires);
  end loop;
end $$;
-- "Starts in 15 minutes", once per person and start time. p_user null: everyone.
create or replace function private.remind(p_user uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare due record; sent integer := 0;
begin
  for due in select a.event_id, a.user_id from public.event_attendees a join public.room_events e on e.id = a.event_id
    where a.reminded_at is null and e.cancelled_at is null and (p_user is null or a.user_id = p_user)
      and e.opened_at is null
      and e.starts_at between clock_timestamp() - interval '5 minutes' and clock_timestamp() + interval '15 minutes'
    order by e.starts_at limit 500 for update of a skip locked
  loop
    update public.event_attendees set reminded_at = clock_timestamp()
      where event_id = due.event_id and user_id = due.user_id;
    perform private.notify(due.user_id, 'event_soon', e.id, private.event_data(e), e.starts_at + interval '30 minutes')
      from public.room_events e where e.id = due.event_id;
    sent := sent + 1;
  end loop;
  return sent;
end $$;
revoke execute on function private.notify(uuid,text,uuid,jsonb,timestamptz), private.event_data(public.room_events),
  private.notify_attendees(public.room_events,text,uuid,timestamptz), private.remind(uuid)
  from public, anon, authenticated;

create or replace function private.check_event(p_title text, p_description text, p_starts timestamptz) returns void
language plpgsql stable set search_path='' as $$
begin
  if char_length(btrim(coalesce(p_title, ''))) not between 3 and 80 or char_length(coalesce(p_description, '')) > 500
     or p_starts is null then
    raise exception 'invalid_request' using errcode='22023';
  end if;
  if p_starts < clock_timestamp() + interval '5 minutes' or p_starts > clock_timestamp() + interval '90 days' then
    raise exception 'event_time' using errcode='22023';
  end if;
end $$;
revoke execute on function private.check_event(text,text,timestamptz) from public, anon, authenticated;

create or replace function public.create_event(p_title text, p_description text, p_starts_at timestamptz, p_format text,
  p_visibility text, p_fandom text default null, p_url text default '') returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); eid uuid;
begin
  perform private.check_event(p_title, p_description, p_starts_at);
  if p_format is null or p_format not in ('video','music') or p_visibility is null or p_visibility not in ('public','link')
     or (nullif(p_fandom, '') is not null and not exists(select 1 from public.fandoms where id = p_fandom)) then
    raise exception 'invalid_request' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('event:' || uid::text, 0));
  if (select count(*) from public.room_events where host_id = uid and cancelled_at is null
      and starts_at > clock_timestamp()) >= 10 then raise exception 'event_limit'; end if;
  if (select count(*) from public.room_events where host_id = uid
      and created_at > clock_timestamp() - interval '1 hour') >= 10 then raise exception 'slow_down'; end if;
  insert into public.room_events(host_id, title, description, starts_at, format, visibility, fandom_id, url)
    values (uid, btrim(p_title), btrim(coalesce(p_description, '')), p_starts_at, p_format, p_visibility,
      nullif(p_fandom, ''), coalesce(p_url, '')) returning id into eid;
  insert into public.event_attendees(event_id, user_id) values (eid, uid);
  return eid;
end $$;

create or replace function private.own_event(p_event uuid) returns public.room_events
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); e public.room_events;
begin
  select * into e from public.room_events where id = p_event and host_id = uid and cancelled_at is null for update;
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  return e;
end $$;
revoke execute on function private.own_event(uuid) from public, anon, authenticated;

-- A new time reminds everyone again and tells them it moved.
create or replace function public.update_event(p_event uuid, p_title text, p_description text, p_starts_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare e public.room_events := private.own_event(p_event); moved boolean;
begin
  if e.opened_at is not null then raise exception 'forbidden' using errcode='42501'; end if;
  moved := p_starts_at is distinct from e.starts_at;
  if moved then perform private.check_event(p_title, p_description, p_starts_at);
  else perform private.check_event(p_title, p_description, clock_timestamp() + interval '1 hour'); end if;
  update public.room_events set title = btrim(p_title), description = btrim(coalesce(p_description, '')),
    starts_at = p_starts_at where id = e.id returning * into e;
  if moved then
    update public.event_attendees set reminded_at = null where event_id = e.id;
    perform private.notify_attendees(e, 'event_moved', e.host_id, e.starts_at);
  end if;
end $$;

create or replace function public.cancel_event(p_event uuid) returns void
language plpgsql security definer set search_path='' as $$
declare e public.room_events := private.own_event(p_event);
begin
  update public.room_events set cancelled_at = clock_timestamp() where id = e.id;
  if e.starts_at > clock_timestamp() and e.opened_at is null then
    delete from public.notifications where ref = e.id and kind in ('event_soon','event_moved');
    perform private.notify_attendees(e, 'event_cancelled', e.host_id, e.starts_at);
  end if;
end $$;

create or replace function public.attend_event(p_event uuid, p_going boolean) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); e public.room_events;
begin
  select * into e from public.room_events where id = p_event and cancelled_at is null
    and starts_at > clock_timestamp() - interval '3 hours' for update;
  if not found or private.blocked_between(uid, e.host_id) then raise exception 'event_unavailable' using errcode='42501'; end if;
  if coalesce(p_going, false) then
    if (select count(*) from public.event_attendees where event_id = e.id) >= 500 then raise exception 'event_full'; end if;
    insert into public.event_attendees(event_id, user_id) values (e.id, uid) on conflict do nothing;
  elsif uid <> e.host_id then
    delete from public.event_attendees where event_id = e.id and user_id = uid;
    delete from public.notifications where user_id = uid and ref = e.id;
  end if;
end $$;

-- The host opens the evening's room (again, if it was left empty and
-- disappeared). Everyone coming is told. Returns the room.
create or replace function public.open_event_room(p_event uuid, p_art text default 'orbit') returns uuid
language plpgsql security definer set search_path='' as $$
declare e public.room_events := private.own_event(p_event); rid uuid;
begin
  select id into rid from public.rooms where id = e.room_id and closed_at is null;
  if found then return rid; end if;
  if clock_timestamp() not between e.starts_at - interval '30 minutes' and e.starts_at + interval '3 hours' then
    raise exception 'event_time' using errcode='22023';
  end if;
  rid := public.create_room(p_name => e.title, p_description => e.description, p_format => e.format,
    p_visibility => case when e.visibility = 'public' then 'public' else 'private' end,
    p_url => e.url, p_art => p_art, p_fandom_id => e.fandom_id);
  update public.room_events set room_id = rid, opened_at = clock_timestamp() where id = e.id returning * into e;
  delete from public.notifications where ref = e.id and kind in ('event_soon','event_moved');
  perform private.notify_attendees(e, 'event_open', e.host_id, clock_timestamp() + interval '2 hours');
  return rid;
end $$;

-- Into the open room by the event's link, private or not. Guests too, where
-- the room admits them (3900 checks every membership).
create or replace function public.enter_event_room(p_event uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.room_actor(); r public.rooms;
begin
  select x.* into r from public.room_events e join public.rooms x on x.id = e.room_id
    where e.id = p_event and e.cancelled_at is null and x.closed_at is null for update of x;
  if not found or private.blocked_between(uid, r.owner_id)
     or exists(select 1 from public.room_members where room_id = r.id and user_id = uid and status = 'kicked') then
    raise exception 'event_unavailable' using errcode='42501';
  end if;
  insert into public.room_members(room_id, user_id, role) values (r.id, uid, 'member')
    on conflict (room_id, user_id) do update set status = 'active', joined_at = now()
      where public.room_members.status <> 'active';
  return r.id;
end $$;

create or replace function private.event_json(e public.room_events) returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'description', e.description, 'format', e.format,
    'visibility', e.visibility, 'fandom_id', e.fandom_id, 'url', e.url, 'starts_at', e.starts_at,
    'cancelled', e.cancelled_at is not null, 'opened', e.opened_at is not null,
    'room_open', exists(select 1 from public.rooms r where r.id = e.room_id and r.closed_at is null),
    -- Only a public room is named here: a visitor may enter it as a guest.
    'public_room', (select r.id from public.rooms r where r.id = e.room_id and r.closed_at is null and r.visibility = 'public'),
    'host_name', p.display_name, 'host_id', case when auth.uid() is null then null else e.host_id end, 'mine', e.host_id = auth.uid(),
    'going', exists(select 1 from public.event_attendees a where a.event_id = e.id and a.user_id = auth.uid()),
    'count', (select count(*) from public.event_attendees a where a.event_id = e.id))
  from public.profiles p where p.id = e.host_id;
$$;
revoke execute on function private.event_json(public.room_events) from public, anon, authenticated;

-- Public events to come, and all of the caller's own; those that began less
-- than 3 hours ago too. The database's time comes along.
create or replace function public.list_events() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('now', clock_timestamp(), 'events', coalesce(jsonb_agg(private.event_json(x) order by x.starts_at, x.id), '[]'::jsonb))
  from (select e.* from public.room_events e
    where e.cancelled_at is null and e.starts_at > clock_timestamp() - interval '3 hours'
      and (e.visibility = 'public' or e.host_id = auth.uid()
        or exists(select 1 from public.event_attendees a where a.event_id = e.id and a.user_id = auth.uid()))
      and (auth.uid() is null or not private.blocked_between(auth.uid(), e.host_id))
      and not private.is_suspended(e.host_id)
    order by e.starts_at, e.id limit 200) x;
$$;
-- One event by its link; null when there is none.
create or replace function public.get_event(p_event uuid) returns jsonb
language sql stable security definer set search_path='' as $$
  select private.event_json(e) from public.room_events e
  where e.id = p_event and not private.is_suspended(e.host_id)
    and (auth.uid() is null or not private.blocked_between(auth.uid(), e.host_id));
$$;

-- The caller's list. Reading it also makes the reminders due now, so they
-- arrive in open apps even when no scheduler runs.
create or replace function public.my_notifications() returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  perform private.remind(uid);
  return jsonb_build_object(
    'unread', (select count(*) from public.notifications where user_id = uid and read_at is null
      and (kind <> 'room_invite' or expires_at > clock_timestamp())),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'data', x.data,
        'created_at', x.created_at, 'expires_at', x.expires_at, 'read', x.read_at is not null)
        order by x.created_at desc), '[]'::jsonb)
      from (select * from public.notifications where user_id = uid
          and (kind <> 'room_invite' or expires_at > clock_timestamp())
        order by created_at desc limit 50) x));
end $$;
create or replace function public.read_notifications() returns void
language sql security definer set search_path='' as $$
  update public.notifications set read_at = clock_timestamp()
    where user_id = auth.uid() and auth.uid() is not null and read_at is null;
$$;

-- A friend's invitation to a room is a notice too; an answer takes it away.
create or replace function private.notify_room_invite() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.answered_at is not null then
    delete from public.notifications where user_id = new.to_user and kind = 'room_invite' and ref = new.id;
  elsif new.expires_at > clock_timestamp() then
    perform private.notify(new.to_user, 'room_invite', new.id, jsonb_build_object('invite_id', new.id,
      'room_id', new.room_id, 'room_name', (select name from public.rooms where id = new.room_id),
      'from_name', (select display_name from public.profiles where id = new.from_user)), new.expires_at);
  end if;
  return null;
end $$;
revoke execute on function private.notify_room_invite() from public, anon, authenticated;
drop trigger if exists room_friend_invites_notify on public.room_friend_invites;
create trigger room_friend_invites_notify after insert or update on public.room_friend_invites
  for each row execute function private.notify_room_invite();

-- This browser agrees to notices; the newest account on it gets them.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_locale text)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, locale)
    values (uid, p_endpoint, p_p256dh, p_auth, p_locale)
    on conflict (endpoint) do update set user_id = uid, p256dh = excluded.p256dh, auth = excluded.auth,
      locale = excluded.locale, created_at = clock_timestamp();
  delete from public.push_subscriptions where user_id = uid and id not in (
    select id from public.push_subscriptions where user_id = uid order by created_at desc limit 10);
end $$;
create or replace function public.delete_push_subscription(p_endpoint text) returns void
language sql security definer set search_path='' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- For the trusted scheduler only.
-- Makes due reminders, forgets old things, and hands out each new notice once
-- per browser of its person.
create or replace function public.claim_push() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
  perform private.remind(null);
  delete from public.notifications where created_at < clock_timestamp() - interval '30 days';
  delete from public.room_events where starts_at < clock_timestamp() - interval '30 days';
  with fresh as (
    update public.notifications set pushed_at = clock_timestamp()
      where id in (select id from public.notifications where pushed_at is null order by created_at limit 200
        for update skip locked)
      returning id, user_id, kind, data, expires_at, read_at)
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'data', f.data, 'expires_at', f.expires_at,
      'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth, 'locale', s.locale)), '[]'::jsonb) into result
    from fresh f join public.push_subscriptions s on s.user_id = f.user_id
    where f.read_at is null and f.expires_at > clock_timestamp() and not private.is_suspended(f.user_id);
  return result;
end $$;
-- A browser that no longer exists.
create or replace function public.drop_push_subscription(p_endpoint text) returns void
language sql security definer set search_path='' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint;
$$;

revoke all on function public.create_event(text,text,timestamptz,text,text,text,text), public.update_event(uuid,text,text,timestamptz),
  public.cancel_event(uuid), public.attend_event(uuid,boolean), public.open_event_room(uuid,text), public.enter_event_room(uuid),
  public.list_events(), public.get_event(uuid), public.my_notifications(), public.read_notifications(),
  public.save_push_subscription(text,text,text,text), public.delete_push_subscription(text),
  public.claim_push(), public.drop_push_subscription(text) from public, anon, authenticated;
grant execute on function public.create_event(text,text,timestamptz,text,text,text,text), public.update_event(uuid,text,text,timestamptz),
  public.cancel_event(uuid), public.attend_event(uuid,boolean), public.open_event_room(uuid,text), public.enter_event_room(uuid),
  public.my_notifications(), public.read_notifications(),
  public.save_push_subscription(text,text,text,text), public.delete_push_subscription(text) to authenticated;
grant execute on function public.list_events(), public.get_event(uuid) to anon, authenticated;
grant execute on function public.claim_push(), public.drop_push_subscription(text) to service_role;
notify pgrst, 'reload schema';
commit;
