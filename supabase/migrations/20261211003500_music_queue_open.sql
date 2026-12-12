-- Katsodi 3500: in a music room the owner and moderators decide whether
-- members add tracks and play them.
-- * members_queue = true (the default, as before): any member adds to the
--   queue, imports playlists and, with one shared player, switches, plays,
--   pauses and seeks (2200). With everyone their own player (3400) each
--   member plays the queue for themselves anyway.
-- * members_queue = false: only the owner and moderators add and import;
--   with one shared player only they switch and control it. Members still
--   listen, and in "own" mode still play the queue for themselves.
-- The queue is never touched by this setting or by the music mode: the
-- tracks stay when either changes.
-- Needs 2200 and 3400. Safe to run more than once.
begin;
alter table public.rooms
  add column if not exists members_queue boolean not null default true;

-- 2200's rule plus the room's choice: hosts always, members of a music room
-- while it lets them.
create or replace function private.can_switch_track(p_room uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where m.room_id = p_room and m.user_id = auth.uid() and m.status = 'active'
      and (m.role in ('owner','moderator') or (r.format = 'music' and r.members_queue)));
$$;
revoke execute on function private.can_switch_track(uuid) from public, anon;
grant execute on function private.can_switch_track(uuid) to authenticated;

-- Who adds to a room's queue: hosts always; members unless a music room
-- keeps its queue to the hosts.
create or replace function private.can_add_queue(p_room uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_member(p_room) and exists(
    select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where m.room_id = p_room and m.user_id = auth.uid() and m.status = 'active'
      and (m.role in ('owner','moderator') or r.format <> 'music' or r.members_queue));
$$;
revoke execute on function private.can_add_queue(uuid) from public, anon;
grant execute on function private.can_add_queue(uuid) to authenticated;

create or replace function public.add_room_queue(p_room uuid, p_url text) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); iid uuid;
begin
  perform 1 from public.rooms where id=p_room and closed_at is null for update;
  if not found or not private.can_add_queue(p_room) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_url is null or char_length(p_url) > 2048 or p_url !~ '^https://[^[:space:]]+$' then
    raise exception 'invalid_source' using errcode='22023';
  end if;
  if (select count(*) from public.room_queue where room_id=p_room) >= private.queue_limit(p_room) then raise exception 'queue_full'; end if;
  if exists(select 1 from public.room_queue where added_by=uid and created_at > clock_timestamp()-interval '2 seconds') then
    raise exception 'slow_down';
  end if;
  insert into public.room_queue(room_id, url, added_by) values (p_room, p_url, uid) returning id into iid;
  return iid;
end $$;

create or replace function public.add_room_queue_many(p_room uuid, p_urls text[]) returns integer
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); room_format text; free integer; added integer := 0; u text;
begin
  select format into room_format from public.rooms where id=p_room and closed_at is null for update;
  if not found or not private.can_add_queue(p_room) then raise exception 'forbidden' using errcode='42501'; end if;
  if room_format <> 'music' then raise exception 'music_only' using errcode='22023'; end if;
  if p_urls is null or cardinality(p_urls) = 0 or cardinality(p_urls) > 300 then
    raise exception 'invalid_source' using errcode='22023';
  end if;
  if exists(select 1 from public.room_queue where added_by=uid and created_at > clock_timestamp()-interval '10 seconds') then
    raise exception 'slow_down';
  end if;
  free := private.queue_limit(p_room) - (select count(*) from public.room_queue where room_id=p_room);
  if free <= 0 then raise exception 'queue_full'; end if;
  foreach u in array p_urls loop
    exit when added >= free;
    if u is null or char_length(u) > 2048 or u !~ '^https://[^[:space:]]+$' then
      raise exception 'invalid_source' using errcode='22023';
    end if;
    -- Distinct timestamps keep the playlist's order.
    insert into public.room_queue(room_id, url, added_by, created_at)
      values (p_room, u, uid, clock_timestamp() + make_interval(secs => added * 0.001));
    added := added + 1;
  end loop;
  return added;
end $$;

-- Owner and moderators of an open music room open or close the queue to members.
create or replace function public.set_room_members_queue(p_room uuid, p_open boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  if p_open is null then raise exception 'invalid_request' using errcode='22023'; end if;
  perform 1 from public.rooms where id=p_room and closed_at is null and format='music' for update;
  if not found or not exists(select 1 from public.room_members where room_id=p_room and user_id=uid
                             and status='active' and role in ('owner','moderator')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  update public.rooms set members_queue=p_open where id=p_room;
  return p_open;
end $$;
revoke all on function public.set_room_members_queue(uuid,boolean) from public,anon;
grant execute on function public.set_room_members_queue(uuid,boolean) to authenticated;

-- Clients refresh the room when the setting changes, as for its mode.
drop trigger if exists rooms_signal on public.rooms;
create trigger rooms_signal after update of url, closed_at, name, description, music_mode, members_queue
  on public.rooms for each row execute function private.signal_room_change();

notify pgrst, 'reload schema';
commit;
