-- Katsodi 3400: music rooms choose how songs play.
-- * synced (as before): one shared player, everyone hears the same song at
--   the same moment; any member switches tracks (2200).
-- * own: no shared player. Each member plays songs for themselves, whatever
--   their role; the queue stays shared, the room's playback is not used.
-- The owner chooses when creating a music room (create_room's p_music_mode;
-- rooms created before this migration, by older clients or from a music
-- page stay synced). Owners and moderators switch it later with
-- set_room_music_mode; the change reaches every client like a rename.
begin;
alter table public.rooms
  add column if not exists music_mode text not null default 'synced'
    check (music_mode in ('synced', 'own'));

drop function if exists public.create_room(text,text,text,text,text,text,text);
create function public.create_room(p_name text,p_description text,p_format text,p_visibility text,p_url text,p_art text,
                                   p_fandom_id text default null,p_music_mode text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); rid uuid;
begin
  if p_music_mode is not null and p_music_mode not in ('synced','own') then
    raise exception 'invalid_music_mode' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
  if (select count(*) from public.rooms where owner_id=uid and closed_at is null)>=20 then raise exception 'room_limit'; end if;
  insert into public.rooms(owner_id,name,description,format,visibility,url,art,fandom_id,music_mode)
    values(uid,btrim(p_name),btrim(p_description),p_format,p_visibility,p_url,p_art,nullif(p_fandom_id,''),
           case when p_format='music' then coalesce(p_music_mode,'synced') else 'synced' end)
    returning id into rid;
  insert into public.room_members(room_id,user_id,role) values(rid,uid,'owner');
  return rid;
end $$;
revoke all on function public.create_room(text,text,text,text,text,text,text,text) from public,anon;
grant execute on function public.create_room(text,text,text,text,text,text,text,text) to authenticated;

create or replace function public.set_room_music_mode(p_room uuid, p_mode text) returns text
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user();
begin
  if p_mode is null or p_mode not in ('synced','own') then
    raise exception 'invalid_music_mode' using errcode='22023';
  end if;
  perform 1 from public.rooms where id=p_room and closed_at is null and format='music' for update;
  if not found or not exists(select 1 from public.room_members where room_id=p_room and user_id=uid
                             and status='active' and role in ('owner','moderator')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  update public.rooms set music_mode=p_mode where id=p_room;
  return p_mode;
end $$;
revoke all on function public.set_room_music_mode(uuid,text) from public,anon;
grant execute on function public.set_room_music_mode(uuid,text) to authenticated;

-- Clients refresh the room when its mode changes, as for a rename.
drop trigger if exists rooms_signal on public.rooms;
create trigger rooms_signal after update of url, closed_at, name, description, music_mode on public.rooms
  for each row execute function private.signal_room_change();

notify pgrst, 'reload schema';
commit;
