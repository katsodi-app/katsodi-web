-- Katsodi 3100: one person, one room at a time (owner decision 2026-12-07).
-- Membership stays as it was (chat, voice, roles, private-room access), but
-- the people list shows only those who are in the room now. `present_at` on
-- the membership marks the room the person is in:
--
-- * joining a room, or opening it (room_enter), takes the mark there and
--   clears it in every other room at once;
-- * the room page's occupancy ping (~30 s) keeps it fresh; a ping from a
--   room the person has since left does not take it back while the newer
--   room is still live, so an old tab cannot pull them out of where they are;
-- * room_leave_presence clears it when the page closes; otherwise it goes
--   stale after 2 minutes without a ping;
-- * leaving or being removed clears it.
--
-- Owners are treated the same: going into another room hides them from
-- their own room's list but keeps the room (deleted as before, after 30
-- empty minutes). Requires 2000 (room lifecycle). Clients read the column
-- through the room snapshot and work without it.
begin;

alter table public.room_members add column present_at timestamptz;
create index room_members_present on public.room_members(user_id) where present_at is not null;

-- Takes the caller's presence into one room and out of all others.
create function private.take_presence(p_user uuid, p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  update public.room_members set present_at = null
    where user_id = p_user and room_id <> p_room and present_at is not null;
  update public.room_members set present_at = clock_timestamp()
    where user_id = p_user and room_id = p_room and status = 'active';
end $$;
revoke all on function private.take_presence(uuid, uuid) from public, anon, authenticated;

-- Becoming an active member (join, invitation, creating a room) puts the
-- person in that room; leaving or being removed takes them out.
create function private.member_presence() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    perform private.take_presence(new.user_id, new.room_id);
  elsif new.status <> 'active' and new.present_at is not null then
    update public.room_members set present_at = null
      where room_id = new.room_id and user_id = new.user_id;
  end if;
  return null;
end $$;
revoke all on function private.member_presence() from public, anon, authenticated;
create trigger room_members_presence after insert or update of status on public.room_members
  for each row execute function private.member_presence();

-- The room page opened (or came back to the front): the caller is here now.
create function public.room_enter(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  if not exists(select 1 from public.room_members where room_id = p_room
      and user_id = uid and status = 'active') then
    return;
  end if;
  perform private.take_presence(uid, p_room);
end $$;

-- The room page closed: the caller is no longer here.
create function public.room_leave_presence(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  update public.room_members set present_at = null
    where room_id = p_room and user_id = uid and present_at is not null;
end $$;

-- As in 2000, plus presence: refresh it here, or take it when the caller
-- is not live in another room (older clients only ping).
create or replace function public.room_occupancy_ping(p_room uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); here timestamptz;
begin
  select present_at into here from public.room_members
    where room_id = p_room and user_id = uid and status = 'active';
  if not found then
    return;
  end if;
  if here is not null then
    update public.room_members set present_at = clock_timestamp()
      where room_id = p_room and user_id = uid;
  elsif not exists(select 1 from public.room_members where user_id = uid
      and room_id <> p_room and present_at > clock_timestamp() - interval '2 minutes') then
    perform private.take_presence(uid, p_room);
  end if;
  update public.rooms set last_occupied_at = clock_timestamp(), inactive_at = null
    where id = p_room
      and (last_occupied_at < clock_timestamp() - interval '20 seconds' or inactive_at is not null);
end $$;

-- People in each open public room now, by the same mark (one room each).
create or replace function public.public_room_live() returns json
language sql stable security definer set search_path='' as $$
  select coalesce(json_object_agg(room_id, n), '{}'::json) from (
    select m.room_id, count(*) n from public.room_members m
    join public.rooms r on r.id = m.room_id and r.visibility = 'public' and r.closed_at is null
    where m.status = 'active' and m.present_at > clock_timestamp() - interval '2 minutes'
    group by m.room_id) x
$$;

revoke all on function public.room_enter(uuid), public.room_leave_presence(uuid),
  public.public_room_live() from public, anon;
grant execute on function public.room_enter(uuid), public.room_leave_presence(uuid) to authenticated;
grant execute on function public.public_room_live() to anon, authenticated;
notify pgrst, 'reload schema';
commit;
