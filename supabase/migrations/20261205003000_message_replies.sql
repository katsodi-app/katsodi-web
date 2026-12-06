-- Katsodi 3000: replies in the room chat. A message may point at an earlier
-- message of the same room; deleting the original keeps the reply and clears
-- the link (clients then say "message deleted"). Requires the foundation
-- (room_messages, send_room_message). Clients detect the `reply_to` column in
-- the messages they read and offer "Reply" only when it exists.
begin;

alter table public.room_messages
  add column reply_to uuid references public.room_messages(id) on delete set null;

create index room_messages_reply_to on public.room_messages(reply_to) where reply_to is not null;

-- Same checks as send_room_message (membership, closure, rate limit); the
-- original must be a message of this room.
create function public.send_room_reply(p_room uuid, p_body text, p_reply uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare mid uuid;
begin
  if p_reply is null or not exists(
    select 1 from public.room_messages where id = p_reply and room_id = p_room
  ) then
    raise exception 'invalid_reply' using errcode = '22023';
  end if;
  mid := public.send_room_message(p_room, p_body);
  update public.room_messages set reply_to = p_reply where id = mid;
  return mid;
end $$;

revoke execute on function public.send_room_reply(uuid, text, uuid) from public, anon;
grant execute on function public.send_room_reply(uuid, text, uuid) to authenticated;

commit;
