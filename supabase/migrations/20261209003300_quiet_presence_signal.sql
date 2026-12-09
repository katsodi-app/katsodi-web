-- Katsodi 3300: presence refreshes no longer wake every client in a room.
-- Since 3100 the room page's occupancy ping (~30 s per open page) refreshes
-- room_members.present_at, and the room_members signal (1000) fired on every
-- update. Each ping therefore made every client in the room re-read the whole
-- room: with five people, about ten full reloads a minute per client, on top
-- of their own polling.
--
-- Now an update signals only when something else changes: the role, the
-- status, or whether the person is in the room at all (present_at set or
-- cleared). Inserts and deletes signal as before. A mark that goes stale
-- (2 minutes without a ping) is not a write and never signalled; the clients'
-- fallback polling shows it. Works with or without 3100 applied.
begin;
drop trigger if exists room_members_signal on public.room_members;
create trigger room_members_signal after insert or delete on public.room_members
  for each row execute function private.signal_room_change();
create trigger room_members_signal_update after update on public.room_members
  for each row when (
    (to_jsonb(old) - 'present_at') is distinct from (to_jsonb(new) - 'present_at')
    or (to_jsonb(old) ->> 'present_at' is null) is distinct from (to_jsonb(new) ->> 'present_at' is null)
  )
  execute function private.signal_room_change();
commit;
