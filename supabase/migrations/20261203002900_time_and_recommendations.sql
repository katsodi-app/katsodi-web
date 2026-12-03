-- Katsodi 2900: time on profiles, time together with friends, and what
-- recommendations learn from. Requires 1400 (friendships) and 1500
-- (room_presence). Clients check for these functions and work without them.
--
-- * friend_time: seconds two friends spent in the same open room at the same
--   time. Counted from now on (earlier presence rows say nothing about
--   whether two people were there together, so nothing is estimated).
-- * room_presence_ping: unchanged, plus 30 s per counted minute for each
--   friend present (both people ping, so a shared minute adds 60 s).
-- * profile_stats: hours in rooms, the fandoms and sites behind them.
-- * my_friend_time: the caller's time with each friend.
-- * recommendation_signals: the caller's own history, decayed by age.
-- * public_room_live: how many people are in each open public room now.
begin;

create table public.friend_time (
  user_a uuid not null references public.profiles on delete cascade,
  user_b uuid not null references public.profiles on delete cascade,
  seconds integer not null default 0 check (seconds >= 0),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friend_time_b on public.friend_time(user_b);
alter table public.friend_time enable row level security;
revoke all on public.friend_time from public, anon, authenticated;

-- Fast lookups of who is in a room now, and of a person's history.
create index if not exists room_presence_user_day on public.room_presence(user_id, day desc);

create or replace function public.room_presence_ping(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); today date := (clock_timestamp() at time zone 'utc')::date;
  p public.room_presence; watching boolean := false;
begin
  if not private.is_member(p_room) or exists(select 1 from public.rooms where id = p_room and closed_at is not null) then
    return;
  end if;
  insert into public.room_presence(user_id, room_id, day, last_ping)
    values (uid, p_room, today, clock_timestamp() - interval '1 minute')
    on conflict (user_id, room_id, day) do nothing;
  select * into p from public.room_presence where user_id = uid and room_id = p_room and day = today for update;
  if p.last_ping > clock_timestamp() - interval '50 seconds' then return; end if;
  if to_regclass('public.room_playback') is not null then
    execute 'select exists(select 1 from public.room_playback where room_id = $1 and state = ''playing'')'
      into watching using p_room;
  end if;
  watching := watching and exists(select 1 from public.room_presence o where o.room_id = p_room
    and o.user_id <> uid and o.last_ping > clock_timestamp() - interval '90 seconds'
    and exists(select 1 from public.room_members m where m.room_id = p_room and m.user_id = o.user_id and m.status = 'active'));
  update public.room_presence set minutes = minutes + 1,
      watch_minutes = watch_minutes + case when watching then 1 else 0 end,
      last_ping = clock_timestamp()
    where user_id = uid and room_id = p_room and day = today
    returning * into p;
  if p.minutes >= 15 then perform private.award(uid, 'room_participation', p_room::text || ':' || today::text); end if;
  if p.watch_minutes >= 30 then perform private.award(uid, 'watch_together', p_room::text || ':' || today::text); end if;
  -- Friends here now: half of this minute from my side (they count the other half).
  insert into public.friend_time(user_a, user_b, seconds)
    select least(uid, o.user_id), greatest(uid, o.user_id), 30
      from public.room_presence o
      where o.room_id = p_room and o.day = today and o.user_id <> uid
        and o.last_ping > clock_timestamp() - interval '90 seconds'
        and exists(select 1 from public.room_members m where m.room_id = p_room and m.user_id = o.user_id and m.status = 'active')
        and exists(select 1 from public.friendships f where f.user_a = least(uid, o.user_id) and f.user_b = greatest(uid, o.user_id))
    on conflict (user_a, user_b) do update
      set seconds = public.friend_time.seconds + 30, updated_at = clock_timestamp();
end $$;

-- The site behind a room's link: its host without "www." (null for none).
create function private.url_host(p_url text) returns text language sql immutable set search_path='' as $$
  select nullif(lower(substring(coalesce(p_url, '') from '^https?://(?:www\.|m\.)?([^/:?#]+)')), '')
$$;

-- Hours, fandoms and sites of a profile the caller may see.
create function public.profile_stats(p_user uuid) returns json
language plpgsql stable security definer set search_path='' as $$
begin
  if not private.can_read_profile(p_user) then return null; end if;
  return json_build_object(
    'minutes', coalesce((select sum(minutes) from public.room_presence where user_id = p_user), 0),
    'watch_minutes', coalesce((select sum(watch_minutes) from public.room_presence where user_id = p_user), 0),
    'fandoms', coalesce((select json_agg(json_build_object('id', f.fandom_id, 'minutes', f.m) order by f.m desc)
      from (select r.fandom_id, sum(p.minutes) m from public.room_presence p join public.rooms r on r.id = p.room_id
        where p.user_id = p_user and r.fandom_id is not null group by r.fandom_id order by m desc limit 6) f), '[]'::json),
    'sites', coalesce((select json_agg(json_build_object('host', s.host, 'minutes', s.m) order by s.m desc)
      from (select private.url_host(r.url) host, sum(p.minutes) m from public.room_presence p join public.rooms r on r.id = p.room_id
        where p.user_id = p_user and private.url_host(r.url) is not null group by 1 order by m desc limit 6) s), '[]'::json)
  );
end $$;

-- The caller's time with each friend (friends only; seconds, most first).
create function public.my_friend_time() returns json
language sql stable security definer set search_path='' as $$
  select coalesce(json_agg(json_build_object('user_id', t.other, 'seconds', t.seconds) order by t.seconds desc), '[]'::json)
  from (select case when ft.user_a = auth.uid() then ft.user_b else ft.user_a end other, ft.seconds
    from public.friend_time ft
    where (ft.user_a = auth.uid() or ft.user_b = auth.uid())
      and exists(select 1 from public.friendships f where f.user_a = ft.user_a and f.user_b = ft.user_b)) t
$$;

-- What recommendations learn from, for the caller only: time per fandom,
-- site, format and room over the last 90 days (a day counts half as much
-- every 14 days), followed fandoms, and the open rooms friends are in now.
create function public.recommendation_signals() returns json
language plpgsql stable security definer set search_path='' as $$
declare uid uuid := auth.uid(); today date := (clock_timestamp() at time zone 'utc')::date;
begin
  if uid is null then return null; end if;
  return json_build_object(
    'fandoms', coalesce((select json_object_agg(fandom_id, w) from (
      select r.fandom_id, round(sum(p.minutes * power(0.5, (today - p.day) / 14.0))::numeric, 2) w
      from public.room_presence p join public.rooms r on r.id = p.room_id
      where p.user_id = uid and p.day > today - 90 and r.fandom_id is not null group by r.fandom_id) x), '{}'::json),
    'sites', coalesce((select json_object_agg(host, w) from (
      select private.url_host(r.url) host, round(sum(p.minutes * power(0.5, (today - p.day) / 14.0))::numeric, 2) w
      from public.room_presence p join public.rooms r on r.id = p.room_id
      where p.user_id = uid and p.day > today - 90 and private.url_host(r.url) is not null group by 1) x), '{}'::json),
    'formats', coalesce((select json_object_agg(format, w) from (
      select r.format, round(sum(p.minutes * power(0.5, (today - p.day) / 14.0))::numeric, 2) w
      from public.room_presence p join public.rooms r on r.id = p.room_id
      where p.user_id = uid and p.day > today - 90 group by r.format) x), '{}'::json),
    'rooms', coalesce((select json_object_agg(room_id, json_build_object('minutes', m, 'last', last)) from (
      select room_id, sum(minutes) m, max(day) last from public.room_presence
      where user_id = uid and day > today - 90 group by room_id) x), '{}'::json),
    'followed', coalesce((select json_agg(fandom_id) from public.user_fandoms where user_id = uid), '[]'::json),
    'friends_live', coalesce((select json_object_agg(room_id, n) from (
      select o.room_id, count(distinct o.user_id) n from public.room_presence o
      join public.rooms r on r.id = o.room_id and r.closed_at is null
      where o.day >= today - 1 and o.last_ping > clock_timestamp() - interval '3 minutes'
        and exists(select 1 from public.friendships f where f.user_a = least(uid, o.user_id) and f.user_b = greatest(uid, o.user_id))
      group by o.room_id) x), '{}'::json)
  );
end $$;

-- People in each open public room now (no names: counts only).
create function public.public_room_live() returns json
language sql stable security definer set search_path='' as $$
  select coalesce(json_object_agg(room_id, n), '{}'::json) from (
    select o.room_id, count(distinct o.user_id) n from public.room_presence o
    join public.rooms r on r.id = o.room_id and r.visibility = 'public' and r.closed_at is null
    where o.day >= (clock_timestamp() at time zone 'utc')::date - 1
      and o.last_ping > clock_timestamp() - interval '3 minutes'
    group by o.room_id) x
$$;

revoke all on function private.url_host(text) from public, anon, authenticated;
revoke all on function public.profile_stats(uuid), public.my_friend_time(), public.recommendation_signals(),
  public.public_room_live() from public, anon;
grant execute on function public.profile_stats(uuid), public.my_friend_time(), public.recommendation_signals()
  to authenticated;
grant execute on function public.public_room_live() to anon, authenticated;
notify pgrst, 'reload schema';
commit;
