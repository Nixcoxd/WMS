-- Cycle-count reconciliation and dispatch confirmation.
begin;

create or replace function public.wms_record_cycle_count_line(
  p_count_id uuid, p_stock_id uuid, p_counted_quantity numeric
) returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_user uuid := auth.uid(); v_count public.wms_cycle_counts%rowtype; v_stock public.wms_stock%rowtype; v_line uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_counted_quantity is null or p_counted_quantity < 0 then raise exception 'COUNTED_QUANTITY_INVALID'; end if;
  select * into v_count from public.wms_cycle_counts where id=p_count_id for update;
  if not found or v_count.status not in ('OPEN','COUNTING') then raise exception 'COUNT_NOT_OPEN'; end if;
  if not private.wms_has_access(v_count.warehouse_id,array['ADMIN','SUPERVISOR','OPERATOR']) then raise exception 'WAREHOUSE_ACCESS_DENIED'; end if;
  select * into v_stock from public.wms_stock where id=p_stock_id and warehouse_id=v_count.warehouse_id for update;
  if not found then raise exception 'STOCK_NOT_FOUND'; end if;
  insert into public.wms_cycle_count_lines(count_id,stock_id,expected_quantity,counted_quantity,counted_by,counted_at)
  values(p_count_id,p_stock_id,v_stock.quantity,p_counted_quantity,v_user,now())
  on conflict(count_id,stock_id) do update set counted_quantity=excluded.counted_quantity,counted_by=excluded.counted_by,counted_at=now()
  returning id into v_line;
  update public.wms_cycle_counts set status='COUNTING' where id=p_count_id and status='OPEN';
  return v_line;
end $$;

create or replace function public.wms_close_cycle_count(
  p_count_id uuid, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_user uuid := auth.uid(); v_count public.wms_cycle_counts%rowtype; v_line public.wms_cycle_count_lines%rowtype; v_stock public.wms_stock%rowtype; v_movement uuid; v_first_movement uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 12 then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key,0));
  select id into v_first_movement from public.wms_movements where idempotency_key=p_idempotency_key;
  if v_first_movement is not null then return v_first_movement; end if;
  select id into v_first_movement from public.wms_movements where left(idempotency_key,length(p_idempotency_key)+1)=p_idempotency_key || ':' order by created_at limit 1;
  if v_first_movement is not null then return v_first_movement; end if;
  select * into v_count from public.wms_cycle_counts where id=p_count_id for update;
  if not found or v_count.status not in ('COUNTING','REVIEW') then raise exception 'COUNT_NOT_READY_TO_CLOSE'; end if;
  if not private.wms_has_access(v_count.warehouse_id,array['ADMIN','SUPERVISOR']) then raise exception 'SUPERVISOR_REQUIRED'; end if;
  if not exists(select 1 from public.wms_cycle_count_lines where count_id=p_count_id) then raise exception 'COUNT_HAS_NO_LINES'; end if;
  if exists(select 1 from public.wms_cycle_count_lines where count_id=p_count_id and counted_quantity is null) then raise exception 'COUNT_HAS_UNCOUNTED_LINES'; end if;
  for v_line in select * from public.wms_cycle_count_lines where count_id=p_count_id order by id for update loop
    select * into v_stock from public.wms_stock where id=v_line.stock_id for update;
    if not found then raise exception 'COUNT_STOCK_DISAPPEARED'; end if;
    if v_line.counted_quantity < v_stock.reserved_quantity then raise exception 'COUNT_BELOW_RESERVED_QUANTITY'; end if;
    update public.wms_stock set quantity=v_line.counted_quantity,updated_at=now() where id=v_stock.id;
    insert into public.wms_movements(warehouse_id,movement_type,reference,idempotency_key,payload,created_by)
    values(v_count.warehouse_id,'COUNT',v_count.reference,p_idempotency_key || ':' || v_line.id::text,
      jsonb_build_object('count_id',p_count_id,'stock_id',v_stock.id,'expected',v_stock.quantity,'counted',v_line.counted_quantity,'variance',v_line.counted_quantity-v_stock.quantity),v_user)
    returning id into v_movement;
    if v_first_movement is null then v_first_movement := v_movement; end if;
    insert into public.wms_audit_log(actor_id,warehouse_id,entity_table,entity_id,action,before_data,after_data)
    values(v_user,v_count.warehouse_id,'wms_stock',v_stock.id::text,'CYCLE_COUNT',
      jsonb_build_object('quantity',v_stock.quantity),
      jsonb_build_object('quantity',v_line.counted_quantity,'count_id',p_count_id,'movement_id',v_movement));
  end loop;
  update public.wms_cycle_counts set status='CLOSED',closed_by=v_user,closed_at=now() where id=p_count_id;
  return v_first_movement;
end $$;

create or replace function public.wms_confirm_dispatch(p_dispatch_id uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_user uuid := auth.uid(); v_dispatch public.wms_dispatches%rowtype; v_movement uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended('dispatch-confirm:' || p_dispatch_id::text,0));
  select id into v_movement from public.wms_movements where idempotency_key='dispatch-confirm:' || p_dispatch_id::text;
  if v_movement is not null then return v_movement; end if;
  select * into v_dispatch from public.wms_dispatches where id=p_dispatch_id for update;
  if not found or v_dispatch.status <> 'LOADING' then raise exception 'DISPATCH_NOT_READY'; end if;
  if not private.wms_has_access(v_dispatch.warehouse_id,array['ADMIN','SUPERVISOR']) then raise exception 'SUPERVISOR_REQUIRED'; end if;
  if not exists(select 1 from public.wms_dispatch_lines where dispatch_id=p_dispatch_id) then raise exception 'DISPATCH_EMPTY'; end if;
  update public.wms_dispatches set status='DISPATCHED',dispatched_at=now() where id=p_dispatch_id;
  insert into public.wms_movements(warehouse_id,movement_type,reference,idempotency_key,payload,created_by)
  values(v_dispatch.warehouse_id,'DISPATCH',v_dispatch.reference,'dispatch-confirm:' || p_dispatch_id::text,
    jsonb_build_object('dispatch_id',p_dispatch_id,'status','DISPATCHED'),v_user)
  returning id into v_movement;
  insert into public.wms_audit_log(actor_id,warehouse_id,entity_table,entity_id,action,after_data)
  values(v_user,v_dispatch.warehouse_id,'wms_dispatches',p_dispatch_id::text,'CONFIRM_DISPATCH',jsonb_build_object('movement_id',v_movement,'dispatched_at',now()));
  return v_movement;
end $$;

revoke all on function public.wms_record_cycle_count_line(uuid,uuid,numeric) from public,anon;
revoke all on function public.wms_close_cycle_count(uuid,text) from public,anon;
revoke all on function public.wms_confirm_dispatch(uuid) from public,anon;
grant execute on function public.wms_record_cycle_count_line(uuid,uuid,numeric) to authenticated;
grant execute on function public.wms_close_cycle_count(uuid,text) to authenticated;
grant execute on function public.wms_confirm_dispatch(uuid) to authenticated;
commit;
