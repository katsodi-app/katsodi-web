-- Katsodi 3800: reports and moderation.
-- * Anyone in a room reports a message, a person or the room; a person or a
--   public room can be reported from outside too. The reported words are
--   copied into the report, because messages get deleted and rooms with
--   nobody in them disappear after 30 minutes.
-- * Only the administrator (1900) reads reports and decides: nothing,
--   remove (the message, or close the room), and/or suspend the account for
--   some days or for good. One decision answers every open report about the
--   same thing. Every action stays in moderation_log.
-- * A suspended account cannot act anywhere: private.verified_user() refuses
--   it, which every action goes through; it leaves its rooms, and rooms it
--   owns close.
-- Needs 0100, 1400 (blocks), 1900 (administrator) and 3700 (room_actor).
-- Safe to run more than once.
begin;

create table if not exists public.account_suspensions (
  user_id uuid primary key references public.profiles on delete cascade,
  -- Null: for good.
  until timestamptz,
  reason text check (reason is null or char_length(reason) <= 300),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references public.profiles on delete set null,
  target_type text not null check (target_type in ('message','user','room')),
  target_id uuid not null,
  -- The person it is about (a message's author, a room's owner).
  target_user uuid references public.profiles on delete set null,
  -- Not a reference: rooms are deleted, reports are not.
  room_id uuid,
  reason text not null check (reason in
    ('spam','abuse','sexual','violence','child_safety','illegal','copyright','impersonation','other')),
  note text check (note is null or char_length(note) <= 500),
  -- What it looked like when it was reported.
  content jsonb not null default '{}'::jsonb,
  image_path text,
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  created_at timestamptz not null default clock_timestamp(),
  decided_at timestamptz,
  decided_by uuid references public.profiles on delete set null
);
create unique index if not exists reports_once on public.reports(reporter, target_type, target_id) where status = 'open';
create index if not exists reports_status on public.reports(status, created_at desc);
create index if not exists reports_target on public.reports(target_type, target_id) where status = 'open';
create index if not exists reports_reporter on public.reports(reporter, created_at desc);
create table if not exists public.moderation_log (
  id bigint generated always as identity primary key,
  actor uuid references public.profiles on delete set null,
  action text not null check (action in ('dismiss','delete_message','close_room','suspend','unsuspend')),
  report_id uuid references public.reports on delete set null,
  target_user uuid references public.profiles on delete set null,
  target_name text,
  detail text check (detail is null or char_length(detail) <= 300),
  created_at timestamptz not null default clock_timestamp()
);
alter table public.account_suspensions enable row level security;
alter table public.reports enable row level security;
alter table public.moderation_log enable row level security;
revoke all on public.account_suspensions, public.reports, public.moderation_log
  from public, anon, authenticated;

create or replace function private.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.account_suspensions
    where user_id = p_user and (until is null or until > clock_timestamp()));
$$;
revoke execute on function private.is_suspended(uuid) from public, anon;
grant execute on function private.is_suspended(uuid) to authenticated;

create or replace function private.verified_user() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then
    raise exception 'authentication_required' using errcode='42501';
  end if;
  if private.is_suspended(uid) then
    raise exception 'account_suspended' using errcode='42501';
  end if;
  return uid;
end $$;

-- The profile's own columns can also be edited directly (0100).
drop policy if exists profiles_edit_active on public.profiles;
create policy profiles_edit_active on public.profiles as restrictive for update to authenticated
  using (not private.is_suspended(auth.uid()));

-- Returns the report. Reporting the same thing again changes nothing.
create or replace function public.report_content(p_type text, p_target uuid, p_reason text, p_note text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  uid uuid := private.room_actor();
  clean text := nullif(btrim(coalesce(p_note, '')), '');
  about uuid; in_room uuid; copied jsonb; picture text; rid uuid;
  m public.room_messages; r public.rooms;
begin
  if p_target is null or p_type is null or p_type not in ('message','user','room') or p_reason is null
     or p_reason not in ('spam','abuse','sexual','violence','child_safety','illegal','copyright','impersonation','other')
     or char_length(coalesce(clean, '')) > 500 then
    raise exception 'invalid_request' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('report:' || uid::text, 0));
  select id into rid from public.reports
    where reporter = uid and target_type = p_type and target_id = p_target and status = 'open';
  if found then return rid; end if;
  if (select count(*) from public.reports
      where reporter = uid and created_at > clock_timestamp() - interval '1 hour') >= 10 then
    raise exception 'slow_down';
  end if;
  if p_type = 'message' then
    select * into m from public.room_messages where id = p_target;
    if not found or not private.is_member(m.room_id) then raise exception 'forbidden' using errcode='42501'; end if;
    about := m.sender_id; in_room := m.room_id;
    picture := to_jsonb(m) ->> 'image_path';
    copied := jsonb_build_object('text', left(m.body, 2000), 'kind', coalesce(to_jsonb(m) ->> 'kind', 'text'),
      'sent_at', m.created_at);
  elsif p_type = 'room' then
    select * into r from public.rooms where id = p_target;
    if not found or not (r.visibility = 'public' or private.is_member(r.id)) then
      raise exception 'forbidden' using errcode='42501';
    end if;
    about := r.owner_id; in_room := r.id;
    copied := jsonb_build_object('description', r.description, 'url', r.url, 'visibility', r.visibility);
  else
    about := p_target;
    copied := '{}'::jsonb;
  end if;
  if about = uid then raise exception 'invalid_request' using errcode='22023'; end if;
  select copied || jsonb_build_object('username', p.username, 'display_name', p.display_name,
      'bio', case when p_type = 'user' then p.bio end)
    into copied from public.profiles p where p.id = about;
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
  if in_room is not null then
    copied := copied || jsonb_build_object('room', (select name from public.rooms where id = in_room));
  end if;
  insert into public.reports(reporter, target_type, target_id, target_user, room_id, reason, note, content, image_path)
    values (uid, p_type, p_target, about, in_room, p_reason, clean, jsonb_strip_nulls(copied), picture)
    returning id into rid;
  return rid;
end $$;

-- The caller's own reports: what they were about and whether they are decided.
create or replace function public.my_reports() returns jsonb
language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'target_type', x.target_type,
      'name', coalesce(case when x.target_type = 'room' then x.content ->> 'room' end, x.content ->> 'display_name'),
      'reason', x.reason, 'status', x.status, 'created_at', x.created_at) order by x.created_at desc), '[]'::jsonb)
  from (select * from public.reports where reporter = auth.uid() and auth.uid() is not null
        order by created_at desc limit 50) x;
$$;
-- Whether the caller is suspended, until when and why; null when not.
create or replace function public.my_suspension() returns jsonb
language sql stable security definer set search_path='' as $$
  select (select jsonb_build_object('until', until, 'reason', reason)
    from public.account_suspensions
    where user_id = auth.uid() and (until is null or until > clock_timestamp()));
$$;
-- People the caller has blocked: their messages stay folded in a shared room.
create or replace function public.my_blocked_ids() returns uuid[]
language sql stable security definer set search_path='' as $$
  select coalesce(array_agg(blocked), '{}') from public.user_blocks where blocker = auth.uid();
$$;

create or replace function private.require_admin() returns uuid
language plpgsql stable security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  if not private.is_admin_user() then raise exception 'forbidden' using errcode='42501'; end if;
  return uid;
end $$;
revoke execute on function private.require_admin() from public, anon, authenticated;

create or replace function public.admin_reports() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'target_type', x.target_type, 'target_id', x.target_id, 'target_user', x.target_user,
      'room_id', x.room_id, 'reason', x.reason, 'note', x.note, 'content', x.content,
      'has_image', x.image_path is not null, 'status', x.status, 'created_at', x.created_at,
      'decided_at', x.decided_at,
      'reporter_username', rp.username, 'target_username', tp.username, 'target_name', tp.display_name,
      'suspended', x.target_user is not null and private.is_suspended(x.target_user),
      'same', (select count(*) from public.reports s
        where s.target_type = x.target_type and s.target_id = x.target_id and s.status = 'open')
    ) order by x.status <> 'open', x.created_at desc), '[]'::jsonb)
    from (select * from public.reports order by status <> 'open', created_at desc limit 200) x
    left join public.profiles rp on rp.id = x.reporter
    left join public.profiles tp on tp.id = x.target_user);
end $$;

create or replace function public.admin_moderation_log() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'action', x.action,
      'actor', p.username, 'target_name', x.target_name, 'detail', x.detail, 'created_at', x.created_at)
      order by x.id desc), '[]'::jsonb)
    from (select * from public.moderation_log order by id desc limit 200) x
    left join public.profiles p on p.id = x.actor);
end $$;

create or replace function public.admin_suspensions() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_admin();
  return (select coalesce(jsonb_agg(jsonb_build_object('user_id', s.user_id, 'username', p.username,
      'display_name', p.display_name, 'until', s.until, 'reason', s.reason) order by s.created_at desc), '[]'::jsonb)
    from public.account_suspensions s join public.profiles p on p.id = s.user_id
    where s.until is null or s.until > clock_timestamp());
end $$;

create or replace function private.suspend_account(p_actor uuid, p_user uuid, p_days integer, p_reason text, p_report uuid)
returns void language plpgsql security definer set search_path='' as $$
declare who text;
begin
  if p_days is null or p_days < 0 or p_days > 365 then raise exception 'invalid_request' using errcode='22023'; end if;
  if p_user = p_actor or exists(select 1 from public.admins where user_id = p_user) then
    raise exception 'invalid_request' using errcode='22023';
  end if;
  select username into who from public.profiles where id = p_user;
  if not found then raise exception 'invalid_request' using errcode='22023'; end if;
  insert into public.account_suspensions(user_id, until, reason, created_by)
    values (p_user, case when p_days = 0 then null else clock_timestamp() + make_interval(days => p_days) end, p_reason, p_actor)
    on conflict (user_id) do update set until = excluded.until, reason = excluded.reason,
      created_by = excluded.created_by, created_at = clock_timestamp();
  -- Out of every room at once (this also ends their voice access, 0600).
  update public.rooms set closed_at = clock_timestamp() where owner_id = p_user and closed_at is null;
  update public.room_members set status = 'left' where user_id = p_user and role <> 'owner' and status = 'active';
  insert into public.moderation_log(actor, action, report_id, target_user, target_name, detail)
    values (p_actor, 'suspend', p_report, p_user, who,
      case when p_days = 0 then 'forever' else p_days || ' d' end || coalesce(': ' || left(p_reason, 280), ''));
end $$;
revoke execute on function private.suspend_account(uuid,uuid,integer,text,uuid) from public, anon, authenticated;

-- p_remove deletes the message or closes the room; p_suspend_days suspends
-- the account (0: for good). Neither: the report is dismissed.
create or replace function public.decide_report(p_report uuid, p_remove boolean, p_suspend_days integer, p_reason text default null)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid := private.require_admin(); r public.reports; clean text := nullif(btrim(coalesce(p_reason, '')), ''); who text;
begin
  if char_length(coalesce(clean, '')) > 300 then raise exception 'invalid_request' using errcode='22023'; end if;
  select * into r from public.reports where id = p_report for update;
  if not found or r.status <> 'open' then raise exception 'request_unavailable' using errcode='22023'; end if;
  who := r.content ->> 'username';
  if coalesce(p_remove, false) then
    if r.target_type = 'message' then
      delete from public.room_messages where id = r.target_id;
      insert into public.moderation_log(actor, action, report_id, target_user, target_name, detail)
        values (uid, 'delete_message', r.id, r.target_user, who, clean);
    elsif r.target_type = 'room' then
      update public.rooms set closed_at = clock_timestamp() where id = r.target_id and closed_at is null;
      insert into public.moderation_log(actor, action, report_id, target_user, target_name, detail)
        values (uid, 'close_room', r.id, r.target_user, left(r.content ->> 'room', 80), clean);
    else
      raise exception 'invalid_request' using errcode='22023';
    end if;
  end if;
  if p_suspend_days is not null then
    if r.target_user is null then raise exception 'request_unavailable' using errcode='22023'; end if;
    perform private.suspend_account(uid, r.target_user, p_suspend_days, clean, r.id);
  end if;
  if not coalesce(p_remove, false) and p_suspend_days is null then
    insert into public.moderation_log(actor, action, report_id, target_user, target_name, detail)
      values (uid, 'dismiss', r.id, r.target_user, who, clean);
  end if;
  update public.reports set decided_at = clock_timestamp(), decided_by = uid,
      status = case when coalesce(p_remove, false) or p_suspend_days is not null then 'actioned' else 'dismissed' end
    where target_type = r.target_type and target_id = r.target_id and status = 'open';
end $$;

create or replace function public.lift_suspension(p_user uuid) returns void
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.require_admin(); who text;
begin
  delete from public.account_suspensions where user_id = p_user;
  if not found then raise exception 'request_unavailable' using errcode='22023'; end if;
  select username into who from public.profiles where id = p_user;
  insert into public.moderation_log(actor, action, target_user, target_name) values (uid, 'unsuspend', p_user, who);
end $$;

-- The picture of an open report, for the administrator only (0300 stores the
-- bytes; room members already read it through their own policy).
create or replace function public.admin_report_image(p_report uuid) returns text
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_admin();
  return (select image_path from public.reports where id = p_report);
end $$;
create or replace function private.can_review_image(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
  select private.is_admin_user() and exists(
    select 1 from public.reports where image_path = p_path and status = 'open');
$$;
revoke execute on function private.can_review_image(text) from public, anon;
grant execute on function private.can_review_image(text) to authenticated;
do $$ begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists chat_media_review on storage.objects;
    create policy chat_media_review on storage.objects for select to authenticated
      using (bucket_id = 'chat-images' and private.can_review_image(name));
  end if;
end $$;

revoke all on function public.report_content(text,uuid,text,text), public.my_reports(), public.my_suspension(),
  public.my_blocked_ids(), public.admin_reports(), public.admin_moderation_log(), public.admin_suspensions(),
  public.decide_report(uuid,boolean,integer,text), public.lift_suspension(uuid), public.admin_report_image(uuid)
  from public, anon;
grant execute on function public.report_content(text,uuid,text,text), public.my_reports(), public.my_suspension(),
  public.my_blocked_ids(), public.admin_reports(), public.admin_moderation_log(), public.admin_suspensions(),
  public.decide_report(uuid,boolean,integer,text), public.lift_suspension(uuid), public.admin_report_image(uuid)
  to authenticated;
notify pgrst, 'reload schema';
commit;
