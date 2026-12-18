-- Katsodi 3600: a member invites a friend to a room in one step, without a
-- link. The friend's app shows the invitation on screen and as a system
-- notification for 3 minutes; then it is gone.
-- * Who invites: any active member of a public room; in a private room the
--   owner and moderators (the ones who may admit people there anyway).
-- * Whom: only a friend (friendships, 1400), never across a block, never
--   someone the room removed. A wrong or blocked person gets the same
--   'friend_unavailable' answer, so nothing can be probed.
-- * Limits: one invitation per room and friend (a new one renews it, not
--   more often than every 20 seconds), at most 20 friends in 10 minutes.
-- * Accepting a private room's invitation admits the friend as a member, as
--   an invite link would; a public room is simply joined by the app.
-- Needs 1400 (friends). Safe to run more than once.
begin;
create table if not exists public.room_friend_invites (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms on delete cascade,
  from_user uuid not null references public.profiles on delete cascade,
  to_user uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  answered_at timestamptz,
  check (from_user <> to_user)
);
create unique index if not exists room_friend_invites_pair
  on public.room_friend_invites(room_id, from_user, to_user);
create index if not exists room_friend_invites_to
  on public.room_friend_invites(to_user, expires_at desc);
create index if not exists room_friend_invites_from
  on public.room_friend_invites(from_user, created_at desc);
alter table public.room_friend_invites enable row level security;
revoke all on public.room_friend_invites from public, anon, authenticated;

-- Returns when the invitation ends.
create or replace function public.invite_friend_to_room(p_room uuid, p_friend uuid) returns timestamptz
language plpgsql security definer set search_path='' as $$
declare
  uid uuid := private.verified_user();
  r public.rooms;
  my_role text;
  ends timestamptz := clock_timestamp() + interval '3 minutes';
begin
  select * into r from public.rooms where id = p_room and closed_at is null;
  if not found then raise exception 'forbidden' using errcode = '42501'; end if;
  select role into my_role from public.room_members
    where room_id = p_room and user_id = uid and status = 'active';
  if my_role is null or (r.visibility = 'private' and my_role not in ('owner', 'moderator')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_friend is null or p_friend = uid or not private.are_friends(uid, p_friend)
     or private.blocked_between(uid, p_friend)
     or exists(select 1 from public.room_members
               where room_id = p_room and user_id = p_friend and status = 'kicked') then
    raise exception 'friend_unavailable' using errcode = '42501';
  end if;
  if exists(select 1 from public.room_friend_invites
            where room_id = p_room and from_user = uid and to_user = p_friend
              and created_at > clock_timestamp() - interval '20 seconds')
     or (select count(*) from public.room_friend_invites
         where from_user = uid and created_at > clock_timestamp() - interval '10 minutes') >= 20 then
    raise exception 'slow_down';
  end if;
  insert into public.room_friend_invites(room_id, from_user, to_user, expires_at)
    values (p_room, uid, p_friend, ends)
    on conflict (room_id, from_user, to_user)
    do update set created_at = clock_timestamp(), expires_at = ends, answered_at = null;
  return ends;
end $$;

-- The caller's invitations that are still open, newest first.
create or replace function public.my_room_invites() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', i.id,
      'room_id', r.id,
      'room_name', r.name,
      'room_format', r.format,
      'from_id', p.id,
      'from_username', p.username,
      'from_display_name', p.display_name,
      'created_at', i.created_at,
      'expires_at', i.expires_at) order by i.created_at desc), '[]'::jsonb)
  from public.room_friend_invites i
  join public.rooms r on r.id = i.room_id
  join public.profiles p on p.id = i.from_user
  where i.to_user = auth.uid() and auth.uid() is not null
    and i.answered_at is null and i.expires_at > clock_timestamp()
    and r.closed_at is null
    and not private.blocked_between(i.from_user, i.to_user);
$$;

-- Accepts (returns the room) or declines (returns null) an open invitation.
create or replace function public.answer_room_invite(p_invite uuid, p_accept boolean) returns uuid
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); i public.room_friend_invites; r public.rooms;
begin
  select * into i from public.room_friend_invites where id = p_invite and to_user = uid for update;
  if not found or i.answered_at is not null or i.expires_at <= clock_timestamp() then
    raise exception 'invite_unavailable' using errcode = '42501';
  end if;
  update public.room_friend_invites set answered_at = clock_timestamp() where id = i.id;
  if not coalesce(p_accept, false) then return null; end if;
  select * into r from public.rooms where id = i.room_id for update;
  if r.closed_at is not null or private.blocked_between(i.from_user, uid)
     or exists(select 1 from public.room_members where room_id = r.id and user_id = uid and status = 'kicked') then
    raise exception 'invite_unavailable' using errcode = '42501';
  end if;
  if r.visibility = 'private' then
    insert into public.room_members(room_id, user_id, role) values (r.id, uid, 'member')
      on conflict (room_id, user_id) do update set status = 'active', joined_at = now()
      where public.room_members.status <> 'active';
  end if;
  return r.id;
end $$;

revoke execute on function public.invite_friend_to_room(uuid, uuid), public.my_room_invites(),
  public.answer_room_invite(uuid, boolean) from public, anon;
grant execute on function public.invite_friend_to_room(uuid, uuid), public.my_room_invites(),
  public.answer_room_invite(uuid, boolean) to authenticated;
commit;
