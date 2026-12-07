-- Katsodi 3200: the mixed music queue keeps its order under load.
-- mix_room_queue (2200) stamped each row with clock_timestamp() + position,
-- and clock_timestamp() is read again for every row, so on a busy server a
-- later position could get an earlier time than the one before it. One time
-- is now taken per call and every position is an offset from it.
-- Independent of other migrations after 2200; safe to run more than once.
create or replace function public.mix_room_queue(p_room uuid) returns integer
language plpgsql security definer set search_path='' as $$
declare uid uuid := private.verified_user(); moved integer; base timestamptz := clock_timestamp();
begin
  perform 1 from public.rooms where id=p_room and closed_at is null and format='music' for update;
  if not found or not exists(select 1 from public.room_members where room_id=p_room and user_id=uid
      and status='active' and role in ('owner','moderator')) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  with ranked as (
    select id,
      row_number() over (partition by added_by order by created_at, id) as turn,
      dense_rank() over (order by min_at, added_by) as person
    from (select q.*, min(created_at) over (partition by added_by) as min_at
          from public.room_queue q where room_id = p_room) s
  ), ordered as (
    select id, row_number() over (order by turn, person) as pos from ranked
  )
  update public.room_queue q set created_at = base + make_interval(secs => o.pos * 0.001)
    from ordered o where q.id = o.id;
  get diagnostics moved = row_count;
  return moved;
end $$;
