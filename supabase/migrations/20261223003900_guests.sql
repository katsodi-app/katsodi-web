-- Katsodi 3900: joining a room by its link without an account.
-- * A guest is a Supabase anonymous user (auth.users.is_anonymous). They may
--   do exactly this: enter a room that admits guests, read it, write text and
--   stickers, react, mark readiness, report, and leave. Everything else asks
--   for private.verified_user(), which refuses them, as before: no pictures,
--   voice, demos, queue, playback control, own rooms, friends or XP.
-- * Whether a room admits guests is the hosts' choice. Until they choose:
--   private rooms do (an invitation is needed anyway), public ones do not.
-- * Against spam: a guest writes at most once in 3 seconds and 8 times a
--   minute, up to 500 characters, without links; at most 30 guests a room.
-- * Guests of the past are deleted by the room scheduler (cleanup_guests).
-- Needs 0100, 0300, 1400, 1500, 3700 and 3800, and "Allow anonymous sign-ins"
-- in the Supabase dashboard. Safe to run more than once.
begin;

alter table public.profiles add column if not exists is_guest boolean not null default false;
alter table public.rooms add column if not exists guests_allowed boolean;

create or replace function private.is_guest(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users where id = p_user and is_anonymous);
$$;
revoke execute on function private.is_guest(uuid) from public, anon;
grant execute on function private.is_guest(uuid) to authenticated;

create or replace function private.provision_profile() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id, username, is_guest)
    values (new.id, 'u_' || substr(encode(sha256(convert_to(new.id::text, 'UTF8')), 'hex'), 1, 20),
      coalesce(new.is_anonymous, false));
  return new;
end $$;
-- A guest who later confirms an email is an ordinary account.
create or replace function private.guest_became_member() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  update public.profiles set is_guest = coalesce(new.is_anonymous, false) where id = new.id;
  return null;
end $$;
revoke execute on function private.provision_profile(), private.guest_became_member() from public, anon, authenticated;
drop trigger if exists on_auth_user_guest_changed on auth.users;
create trigger on_auth_user_guest_changed after update of is_anonymous on auth.users
  for each row when (new.is_anonymous is distinct from old.is_anonymous)
  execute function private.guest_became_member();

-- Who may act in a room: an account with a confirmed email, or a guest.
create or replace function private.room_actor() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is not null and private.is_guest(uid) then
    if private.is_suspended(uid) then raise exception 'account_suspended' using errcode='42501'; end if;
    return uid;
  end if;
  return private.verified_user();
end $$;
revoke execute on function private.room_actor() from public, anon, authenticated;

create or replace function private.is_member(rid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users where id = auth.uid() and (email_confirmed_at is not null or is_anonymous))
    and exists(select 1 from public.room_members where room_id = rid and user_id = auth.uid() and status = 'active');
$$;
create or replace function private.can_read_profile(uid uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from auth.users where id = auth.uid() and (email_confirmed_at is not null or is_anonymous))
    and (uid = auth.uid()
      or exists(select 1 from public.room_members a join public.room_members b using(room_id)
        where a.user_id = auth.uid() and b.user_id = uid and a.status = 'active' and b.status = 'active')
      or private.are_friends(auth.uid(), uid));
$$;
-- Membership alone opened the picture storage: not for guests.
create or replace function private.can_upload_media(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select not private.is_guest(auth.uid())
    and private.is_member(private.media_room(p_path)) and split_part(p_path,'/',2) = auth.uid()::text
    and exists(select 1 from public.rooms where id = private.media_room(p_path) and closed_at is null)
    and (select count(*) from storage.objects where bucket_id = 'chat-images' and split_part(name,'/',2) = auth.uid()::text) < 100;
$$;
-- Their name changes only through set_guest_name.
drop policy if exists profiles_edit_active on public.profiles;
create policy profiles_edit_active on public.profiles as restrictive for update to authenticated
  using (not private.is_suspended(auth.uid()) and not private.is_guest(auth.uid()));

-- The actions a guest may take: the latest version of each, asking
-- room_actor() instead of verified_user(). A later migration that replaces
-- one of them must call room_actor() itself.
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('join_room','redeem_room_invite','send_room_message',
      'send_room_reply','send_room_sticker','moderate_room','delete_room_message',
      'room_enter','room_leave_presence','room_occupancy_ping')
      and pg_get_functiondef(p.oid) like '%private.verified_user()%'
  loop
    execute replace(pg_get_functiondef(f.oid), 'private.verified_user()', 'private.room_actor()');
  end loop;
end $$;

-- Whatever the way in, the room must admit guests, and a guest stays a member.
create or replace function private.guard_guest_member() returns trigger
language plpgsql security definer set search_path='' as $$
declare r public.rooms;
begin
  if new.status <> 'active' or not private.is_guest(new.user_id) then return new; end if;
  if new.role <> 'member' then raise exception 'guest_role' using errcode='42501'; end if;
  if tg_op = 'UPDATE' and old.status = 'active' then return new; end if;
  select * into r from public.rooms where id = new.room_id;
  if not coalesce(r.guests_allowed, r.visibility = 'private') then
    raise exception 'guests_closed' using errcode='42501';
  end if;
  if (select count(*) from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = new.room_id and m.status = 'active' and p.is_guest and m.user_id <> new.user_id) >= 30 then
    raise exception 'guests_full' using errcode='42501';
  end if;
  return new;
end $$;
drop trigger if exists room_members_guest on public.room_members;
create trigger room_members_guest before insert or update of status, role on public.room_members
  for each row execute function private.guard_guest_member();

create or replace function private.guard_guest_message() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_guest(new.sender_id) then return new; end if;
  if char_length(new.body) > 500 then raise exception 'invalid_request' using errcode='22023'; end if;
  if new.body ~* '(://|www\.|[a-z0-9-]\.(com|net|org|ru|io|gg|me|tv|cc|xyz|top|site|online|shop|info|biz|link|app|dev|su|ua|by|kz|pl|de|uk|co|club|live|fun|pro)\M)' then
    raise exception 'guest_links' using errcode='22023';
  end if;
  if exists(select 1 from public.room_messages where sender_id = new.sender_id and created_at > now() - interval '3 seconds')
    or (select count(*) from public.room_messages where sender_id = new.sender_id and created_at > now() - interval '1 minute') >= 8 then
    raise exception 'slow_down';
  end if;
  return new;
end $$;
drop trigger if exists room_messages_guest on public.room_messages;
create trigger room_messages_guest before insert on public.room_messages
  for each row execute function private.guard_guest_message();

create or replace function private.no_guest_xp() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if private.is_guest(new.user_id) then return null; end if;
  return new;
end $$;
revoke execute on function private.guard_guest_member(), private.guard_guest_message(), private.no_guest_xp()
  from public, anon, authenticated;
do $$ begin
  if to_regclass('public.xp_events') is not null then
    drop trigger if exists xp_events_guest on public.xp_events;
    create trigger xp_events_guest before insert on public.xp_events
      for each row execute function private.no_guest_xp();
  end if;
end $$;

-- The name a guest shows. No "@", so it never looks like a username.
create or replace function public.set_guest_name(p_name text) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.room_actor(); clean text := btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:][:space:]]+', ' ', 'g'));
begin
  if not private.is_guest(uid) then raise exception 'forbidden' using errcode='42501'; end if;
  if char_length(clean) not between 2 and 24 or clean ~ '[@<>/\\]' then
    raise exception 'invalid_request' using errcode='22023';
  end if;
  update public.profiles set display_name = clean where id = uid;
end $$;

-- Before an anonymous user is made: would this invitation or room admit them?
-- 'ok', 'closed' (guests are not admitted), 'full' or 'unavailable'. With
-- neither given it only says that this migration is applied.
create or replace function public.guest_entry(p_token text default null, p_room uuid default null) returns text
language plpgsql stable security definer set search_path='' as $$
declare r public.rooms;
begin
  if p_token is null and p_room is null then return 'ok'; end if;
  if p_token is not null then
    select x.* into r from public.room_invites i join public.rooms x on x.id = i.room_id
      where p_token ~ '^[A-Za-z0-9_-]{43}$' and i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
        and i.revoked_at is null and i.expires_at > now() and i.uses < i.max_uses;
  else
    select * into r from public.rooms where id = p_room and visibility = 'public';
  end if;
  if r.id is null or r.closed_at is not null then return 'unavailable'; end if;
  if not coalesce(r.guests_allowed, r.visibility = 'private') then return 'closed'; end if;
  if (select count(*) from public.room_members m join public.profiles p on p.id = m.user_id
      where m.room_id = r.id and m.status = 'active' and p.is_guest) >= 30 then return 'full'; end if;
  return 'ok';
end $$;

-- Owner or moderator: admit guests or not. Closing the door also shows out
-- the guests already inside. Returns the new value.
create or replace function public.set_room_guests(p_room uuid, p_allowed boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  perform 1 from public.rooms where id = p_room and closed_at is null for update;
  if not found or p_allowed is null or not private.is_room_host(p_room, uid) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  update public.rooms set guests_allowed = p_allowed where id = p_room;
  if not p_allowed then
    update public.room_members m set status = 'left' from public.profiles p
      where p.id = m.user_id and p.is_guest and m.room_id = p_room and m.status = 'active';
  end if;
  return p_allowed;
end $$;

-- For the trusted scheduler: guests from over a day ago who are in no open
-- room and left no messages; after 30 days, all of them.
create or replace function public.cleanup_guests() returns integer
language plpgsql security definer set search_path='' as $$
declare g record; removed integer := 0; old boolean;
begin
  for g in select u.id, u.created_at from auth.users u
    where u.is_anonymous and u.created_at < now() - interval '1 day'
    order by u.created_at limit 200
  loop
    old := g.created_at < now() - interval '30 days';
    if not old and (exists(select 1 from public.room_messages where sender_id = g.id)
      or exists(select 1 from public.room_members m join public.rooms r on r.id = m.room_id
        where m.user_id = g.id and m.status = 'active' and r.closed_at is null)) then
      continue;
    end if;
    begin
      delete from public.room_messages where sender_id = g.id;
      delete from auth.users where id = g.id;
      removed := removed + 1;
    exception when foreign_key_violation then null;
    end;
  end loop;
  return removed;
end $$;

revoke all on function public.set_guest_name(text), public.guest_entry(text, uuid),
  public.set_room_guests(uuid, boolean), public.cleanup_guests() from public, anon, authenticated;
grant execute on function public.set_guest_name(text), public.set_room_guests(uuid, boolean) to authenticated;
grant execute on function public.guest_entry(text, uuid) to anon, authenticated;
grant execute on function public.cleanup_guests() to service_role;
notify pgrst, 'reload schema';
commit;
