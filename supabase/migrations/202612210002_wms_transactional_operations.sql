-- Transactional warehouse operations. Apply only after the clean core migration
-- in the dedicated WMS Supabase project.
begin;

alter table public.wms_stock drop constraint if exists wms_stock_warehouse_id_location_id_item_id_lot_id_handling_unit_id_key;
create unique index if not exists wms_stock_identity_uniq
on public.wms_stock(warehouse_id, location_id, item_id, lot_id, handling_unit_id) nulls not distinct;

create table if not exists public.wms_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.wms_receipts(id) on delete cascade,
  item_id uuid not null references public.wms_items(id),
  lot_id uuid references public.wms_lots(id),
  handling_unit_id uuid references public.wms_handling_units(id),
  location_id uuid not null references public.wms_locations(id),
  quantity numeric(18,3) not null check(quantity > 0),
  created_at timestamptz not null default now()
);
alter table public.wms_receipt_lines enable row level security;
create policy wms_receipt_lines_member_read on public.wms_receipt_lines for select to authenticated
using(exists(select 1 from public.wms_receipts r where r.id = receipt_id and private.wms_has_access(r.warehouse_id)));

create or replace function public.wms_receive_stock(
  p_warehouse_id uuid,
  p_receipt_id uuid,
  p_item_id uuid,
  p_lot_id uuid,
  p_handling_unit_id uuid,
  p_location_id uuid,
  p_quantity numeric,
  p_idempotency_key text
) returns uuid
language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_user uuid := auth.uid();
  v_movement_id uuid;
  v_receipt public.wms_receipts%rowtype;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'QUANTITY_MUST_BE_POSITIVE'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 12 then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  if not private.wms_has_access(p_warehouse_id, array['ADMIN','SUPERVISOR','OPERATOR']) then raise exception 'WAREHOUSE_ACCESS_DENIED'; end if;
  select * into v_receipt from public.wms_receipts where id = p_receipt_id and warehouse_id = p_warehouse_id for update;
  if not found or v_receipt.status not in ('DRAFT','RECEIVING','QC') then raise exception 'RECEIPT_NOT_OPEN'; end if;
  if not exists(select 1 from public.wms_items where id = p_item_id and active) then raise exception 'ITEM_NOT_FOUND'; end if;
  if p_lot_id is not null and not exists(select 1 from public.wms_lots where id = p_lot_id and item_id = p_item_id) then raise exception 'LOT_ITEM_MISMATCH'; end if;
  if not exists(select 1 from public.wms_locations where id = p_location_id and warehouse_id = p_warehouse_id and active) then raise exception 'LOCATION_NOT_FOUND'; end if;
  if p_handling_unit_id is not null and not exists(select 1 from public.wms_handling_units where id = p_handling_unit_id and warehouse_id = p_warehouse_id and status in ('OPEN','STORED')) then raise exception 'HANDLING_UNIT_NOT_AVAILABLE'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
  select id into v_movement_id from public.wms_movements where idempotency_key = p_idempotency_key;
  if v_movement_id is not null then return v_movement_id; end if;

  insert into public.wms_stock(warehouse_id,location_id,item_id,lot_id,handling_unit_id,quantity)
  values(p_warehouse_id,p_location_id,p_item_id,p_lot_id,p_handling_unit_id,p_quantity)
  on conflict (warehouse_id,location_id,item_id,lot_id,handling_unit_id)
  do update set quantity = public.wms_stock.quantity + excluded.quantity, updated_at = now();

  insert into public.wms_receipt_lines(receipt_id,item_id,lot_id,handling_unit_id,location_id,quantity)
  values(p_receipt_id,p_item_id,p_lot_id,p_handling_unit_id,p_location_id,p_quantity);

  update public.wms_receipts set status = 'RECEIVING' where id = p_receipt_id and status = 'DRAFT';
  insert into public.wms_movements(warehouse_id,movement_type,reference,idempotency_key,payload,created_by)
  values(p_warehouse_id,'RECEIPT',v_receipt.reference,p_idempotency_key,
    jsonb_build_object('receipt_id',p_receipt_id,'item_id',p_item_id,'lot_id',p_lot_id,'handling_unit_id',p_handling_unit_id,'location_id',p_location_id,'quantity',p_quantity),v_user)
  returning id into v_movement_id;
  insert into public.wms_audit_log(actor_id,warehouse_id,entity_table,entity_id,action,after_data)
  values(v_user,p_warehouse_id,'wms_stock',p_item_id::text,'RECEIVE',jsonb_build_object('receipt_id',p_receipt_id,'location_id',p_location_id,'quantity',p_quantity,'movement_id',v_movement_id));
  return v_movement_id;
end;
$$;

create or replace function public.wms_transfer_stock(
  p_warehouse_id uuid,
  p_source_stock_id uuid,
  p_target_location_id uuid,
  p_quantity numeric,
  p_reference text,
  p_idempotency_key text
) returns uuid
language plpgsql security definer
set search_path = pg_catalog, public, private
as $$
declare
  v_user uuid := auth.uid();
  v_source public.wms_stock%rowtype;
  v_movement_id uuid;
  v_available numeric(18,3);
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'QUANTITY_MUST_BE_POSITIVE'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 12 then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  if not private.wms_has_access(p_warehouse_id, array['ADMIN','SUPERVISOR','OPERATOR']) then raise exception 'WAREHOUSE_ACCESS_DENIED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
  select id into v_movement_id from public.wms_movements where idempotency_key = p_idempotency_key;
  if v_movement_id is not null then return v_movement_id; end if;
  select * into v_source from public.wms_stock where id = p_source_stock_id and warehouse_id = p_warehouse_id for update;
  if not found then raise exception 'SOURCE_STOCK_NOT_FOUND'; end if;
  v_available := v_source.quantity - v_source.reserved_quantity;
  if p_quantity > v_available then raise exception 'INSUFFICIENT_AVAILABLE_STOCK'; end if;
  if not exists(select 1 from public.wms_locations where id = p_target_location_id and warehouse_id = p_warehouse_id and active) then raise exception 'TARGET_LOCATION_NOT_FOUND'; end if;
  update public.wms_stock set quantity = quantity - p_quantity, updated_at = now() where id = p_source_stock_id;
  insert into public.wms_stock(warehouse_id,location_id,item_id,lot_id,handling_unit_id,quantity)
  values(p_warehouse_id,p_target_location_id,v_source.item_id,v_source.lot_id,v_source.handling_unit_id,p_quantity)
  on conflict (warehouse_id,location_id,item_id,lot_id,handling_unit_id)
  do update set quantity = public.wms_stock.quantity + excluded.quantity, updated_at = now();
  insert into public.wms_movements(warehouse_id,movement_type,reference,idempotency_key,payload,created_by)
  values(p_warehouse_id,'TRANSFER',coalesce(p_reference,'TRANSFER'),p_idempotency_key,
    jsonb_build_object('source_stock_id',p_source_stock_id,'source_location_id',v_source.location_id,'target_location_id',p_target_location_id,'item_id',v_source.item_id,'lot_id',v_source.lot_id,'handling_unit_id',v_source.handling_unit_id,'quantity',p_quantity),v_user)
  returning id into v_movement_id;
  insert into public.wms_audit_log(actor_id,warehouse_id,entity_table,entity_id,action,before_data,after_data)
  values(v_user,p_warehouse_id,'wms_stock',p_source_stock_id::text,'TRANSFER',
    jsonb_build_object('quantity',v_source.quantity,'location_id',v_source.location_id),
    jsonb_build_object('quantity',v_source.quantity-p_quantity,'target_location_id',p_target_location_id,'movement_id',v_movement_id));
  return v_movement_id;
end;
$$;

revoke all on function public.wms_receive_stock(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text) from public, anon;
revoke all on function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text,text) from public, anon;
grant execute on function public.wms_receive_stock(uuid,uuid,uuid,uuid,uuid,uuid,numeric,text) to authenticated;
grant execute on function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text,text) to authenticated;
grant select on public.wms_receipt_lines to authenticated;
commit;
