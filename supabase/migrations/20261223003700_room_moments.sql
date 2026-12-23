-- Katsodi 3700: reactions over the video, who has the video loaded, and a
-- shared 3-2-1 start.
-- * Reactions: an active member sends one of ten; everyone in the room sees
--   it fly over the picture. They are not messages: rows live for a minute.
-- * Ready: a member's player reports that the room's current video has
--   loaded. A new source starts from nobody.
-- * Countdown: the owner or a moderator starts it. The room pauses, everyone
--   counts to the same server time, and at zero the first client that asks
--   puts the room's timeline into play (a host has allowed it by starting
--   the countdown), so the start does not depend on one device.
-- An EMPTY "moment" event on room:<id> tells clients to read the moments;
-- like "changed" (1000), it carries no content.
-- Needs 0100 and 0900 (playback). Safe to run more than once.
begin;

-- Who may act in a room: an account with a confirmed email. A later
-- migration lets guests in here, and only here.
do $$ begin
  if to_regprocedure('private.room_actor()') is null then
    execute $f$
      create function private.room_actor() returns uuid
      language sql stable security definer set search_path='' as 'select private.verified_user()'
    $f$;
    revoke execute on function private.room_actor() from public, anon, authenticated;
  end if;
end $$;

create table if not exists public.room_reactions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  reaction text not null check (reaction in
    ('heart','laugh','wow','cry','angry','clap','fire','like','party','skull')),
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists room_reactions_room on public.room_reactions(room_id, created_at desc);
create index if not exists room_reactions_user on public.room_reactions(user_id, created_at desc);

create table if not exists public.room_ready (
  room_id uuid not null references public.rooms on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  source_url text not null check (char_length(source_url) <= 2048),
  ready_at timestamptz not null default clock_timestamp(),
  primary key (room_id, user_id)
);

create table if not exists public.room_countdowns (
  room_id uuid primary key references public.rooms on delete cascade,
  id uuid not null default gen_random_uuid(),
  source_url text not null check (char_length(source_url) <= 2048),
  position double precision not null check (position >= 0 and position <= 172800),
  started_by uuid references public.profiles on delete set null,
  starts_at timestamptz not null
);

alter table public.room_reactions enable row level security;
alter table public.room_ready enable row level security;
alter table public.room_countdowns enable row level security;
revoke all on public.room_reactions, public.room_ready, public.room_countdowns
  from public, anon, authenticated;

create or replace function private.signal_moment(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  begin
    perform realtime.send('{}'::jsonb, 'moment', 'room:' || p_room::text, false);
  exception when others then
    null;
  end;
end $$;
revoke execute on function private.signal_moment(uuid) from public, anon, authenticated;

create or replace function private.is_room_host(p_room uuid, p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where m.room_id = p_room and m.user_id = p_user and m.status = 'active'
      and m.role in ('owner','moderator') and r.closed_at is null);
$$;
revoke execute on function private.is_room_host(uuid, uuid) from public, anon, authenticated;

-- Everything short-lived about the room, for an active member. "now" is the
-- database's time: clients count from it, never from their own clock.
create or replace function public.get_room_moments(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r public.rooms; c public.room_countdowns; moment timestamptz := clock_timestamp();
begin
  if not private.is_member(p_room) then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from public.rooms where id = p_room;
  select * into c from public.room_countdowns
    where room_id = p_room and source_url = r.url and starts_at > moment - interval '10 seconds';
  return jsonb_build_object(
    'now', moment,
    'ready', (select coalesce(jsonb_agg(d.user_id order by d.ready_at, d.user_id), '[]'::jsonb)
      from public.room_ready d
      join public.room_members m on m.room_id = d.room_id and m.user_id = d.user_id and m.status = 'active'
      where d.room_id = p_room and r.url <> '' and d.source_url = r.url),
    'countdown', case when c.room_id is null then null else jsonb_build_object(
      'id', c.id, 'starts_at', c.starts_at, 'started_by', c.started_by) end,
    'reactions', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'user_id', x.user_id, 'reaction', x.reaction) order by x.created_at, x.id), '[]'::jsonb)
      from (select * from public.room_reactions
            where room_id = p_room and created_at > moment - interval '12 seconds'
            order by created_at desc, id limit 40) x));
end $$;

create or replace function public.send_room_reaction(p_room uuid, p_reaction text) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.room_actor(); rid uuid;
begin
  if not private.is_member(p_room) or not exists(
      select 1 from public.rooms where id = p_room and closed_at is null) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_reaction is null or p_reaction not in
      ('heart','laugh','wow','cry','angry','clap','fire','like','party','skull') then
    raise exception 'invalid_reaction' using errcode='22023';
  end if;
  -- One person's taps one after another, so the limit cannot be raced past.
  perform pg_advisory_xact_lock(hashtextextended('reaction:' || uid::text, 0));
  if (select count(*) from public.room_reactions
      where user_id = uid and created_at > clock_timestamp() - interval '10 seconds') >= 15 then
    raise exception 'slow_down';
  end if;
  delete from public.room_reactions
    where room_id = p_room and created_at < clock_timestamp() - interval '1 minute';
  insert into public.room_reactions(room_id, user_id, reaction) values (p_room, uid, p_reaction)
    returning id into rid;
  perform private.signal_moment(p_room);
  return rid;
end $$;

create or replace function public.set_room_ready(p_room uuid, p_source text, p_ready boolean) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.room_actor(); current_url text; touched integer;
begin
  select url into current_url from public.rooms where id = p_room and closed_at is null;
  if not found or not private.is_member(p_room) then raise exception 'forbidden' using errcode='42501'; end if;
  -- A player still showing the previous source says nothing about this one.
  if current_url = '' or p_source is distinct from current_url then
    raise exception 'stale_source' using errcode='22023';
  end if;
  if coalesce(p_ready, false) then
    insert into public.room_ready as d (room_id, user_id, source_url) values (p_room, uid, current_url)
      on conflict (room_id, user_id) do update set source_url = excluded.source_url, ready_at = clock_timestamp()
      where d.source_url <> excluded.source_url;
  else
    delete from public.room_ready where room_id = p_room and user_id = uid;
  end if;
  get diagnostics touched = row_count;
  if touched > 0 then perform private.signal_moment(p_room); end if;
end $$;

-- Starts the count: the room pauses where it is and plays again at zero.
create or replace function public.start_room_countdown(p_room uuid, p_source text) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); r public.rooms; p public.room_playback; at_position double precision := 0;
begin
  select * into r from public.rooms where id = p_room and closed_at is null for update;
  if not found or not private.is_room_host(p_room, uid) then raise exception 'forbidden' using errcode='42501'; end if;
  if r.url = '' or p_source is distinct from r.url then raise exception 'stale_source' using errcode='22023'; end if;
  if exists(select 1 from public.room_countdowns where room_id = p_room and source_url = r.url
            and starts_at > clock_timestamp()) then
    raise exception 'slow_down';
  end if;
  select * into p from public.room_playback where room_id = p_room;
  if p.room_id is not null and p.source_url = r.url then
    at_position := least(172800, p.position + case when p.state = 'playing'
      then extract(epoch from clock_timestamp() - p.updated_at) else 0 end);
  end if;
  insert into public.room_playback(room_id, source_url, state, position, updated_at, updated_by)
    values (p_room, r.url, 'paused', at_position, clock_timestamp(), uid)
    on conflict (room_id) do update set source_url = excluded.source_url, state = excluded.state,
      position = excluded.position, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  -- Three seconds to count, and one and a half for the news to arrive.
  insert into public.room_countdowns(room_id, id, source_url, position, started_by, starts_at)
    values (p_room, gen_random_uuid(), r.url, at_position, uid, clock_timestamp() + interval '4500 milliseconds')
    on conflict (room_id) do update set id = excluded.id, source_url = excluded.source_url,
      position = excluded.position, started_by = excluded.started_by, starts_at = excluded.starts_at;
  perform private.signal_moment(p_room);
end $$;

create or replace function public.cancel_room_countdown(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  if not private.is_room_host(p_room, uid) then raise exception 'forbidden' using errcode='42501'; end if;
  delete from public.room_countdowns where room_id = p_room;
  if found then perform private.signal_moment(p_room); end if;
end $$;

-- Zero: any active member's client asks; the first one starts the room.
-- True when this call did it. Nothing happens early, twice, after a host
-- cancelled, or when a host has already pressed play or changed the video.
create or replace function public.finish_room_countdown(p_room uuid, p_countdown uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.room_actor(); r public.rooms; c public.room_countdowns; started boolean;
begin
  if not private.is_member(p_room) then raise exception 'forbidden' using errcode='42501'; end if;
  select * into r from public.rooms where id = p_room and closed_at is null for update;
  if not found then return false; end if;
  select * into c from public.room_countdowns where room_id = p_room and id = p_countdown;
  if not found or c.starts_at > clock_timestamp() then return false; end if;
  delete from public.room_countdowns where room_id = p_room;
  if c.source_url <> r.url or c.starts_at < clock_timestamp() - interval '1 minute' then return false; end if;
  update public.room_playback set state = 'playing', updated_at = clock_timestamp(), updated_by = c.started_by
    where room_id = p_room and source_url = r.url and state = 'paused';
  started := found;
  return started;
end $$;

revoke all on function public.get_room_moments(uuid), public.send_room_reaction(uuid,text),
  public.set_room_ready(uuid,text,boolean), public.start_room_countdown(uuid,text),
  public.cancel_room_countdown(uuid), public.finish_room_countdown(uuid,uuid) from public, anon;
grant execute on function public.get_room_moments(uuid), public.send_room_reaction(uuid,text),
  public.set_room_ready(uuid,text,boolean), public.start_room_countdown(uuid,text),
  public.cancel_room_countdown(uuid), public.finish_room_countdown(uuid,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
