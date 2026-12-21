-- Reservation, picking, dispatch and cycle-count foundations.
begin;
alter table public.wms_handling_units add column if not exists identifier_type text not null default 'INTERNAL'
  check(identifier_type in ('INTERNAL','GS1_SSCC'));

create table if not exists public.wms_reservations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  stock_id uuid not null references public.wms_stock(id),
  order_line_id uuid references public.wms_order_lines(id),
  quantity numeric(18,3) not null check(quantity > 0),
  status text not null default 'ACTIVE' check(status in ('ACTIVE','RELEASED','PICKED','DISPATCHED')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wms_pick_waves (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  reference text not null,
  status text not null default 'OPEN' check(status in ('OPEN','RELEASED','PICKING','COMPLETED','CANCELLED')),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique(warehouse_id,reference)
);
create table if not exists public.wms_pick_tasks (
  id uuid primary key default gen_random_uuid(),
  wave_id uuid not null references public.wms_pick_waves(id) on delete cascade,
  reservation_id uuid not null references public.wms_reservations(id),
  status text not null default 'PENDING' check(status in ('PENDING','IN_PROGRESS','DONE','SHORT')),
  picked_quantity numeric(18,3) not null default 0 check(picked_quantity >= 0),
  assigned_to uuid references auth.users(id)
);
create table if not exists public.wms_dispatches (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  reference text not null,
  carrier text,
  vehicle text,
  status text not null default 'DRAFT' check(status in ('DRAFT','LOADING','DISPATCHED','CANCELLED')),
  created_by uuid not null references auth.users(id),
  dispatched_at timestamptz,
  created_at timestamptz not null default now(),
  unique(warehouse_id,reference)
);
create table if not exists public.wms_dispatch_lines (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null references public.wms_dispatches(id) on delete cascade,
  reservation_id uuid not null references public.wms_reservations(id),
  stock_id uuid not null references public.wms_stock(id),
  quantity numeric(18,3) not null check(quantity > 0),
  created_at timestamptz not null default now(),
  unique(dispatch_id,reservation_id)
);
create table if not exists public.wms_cycle_counts (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  reference text not null,
  status text not null default 'OPEN' check(status in ('OPEN','COUNTING','REVIEW','CLOSED','CANCELLED')),
  created_by uuid not null references auth.users(id),
  closed_by uuid references auth.users(id),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  unique(warehouse_id,reference)
);
create table if not exists public.wms_cycle_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.wms_cycle_counts(id) on delete cascade,
  stock_id uuid not null references public.wms_stock(id),
  expected_quantity numeric(18,3) not null,
  counted_quantity numeric(18,3),
  counted_by uuid references auth.users(id),
  counted_at timestamptz,
  unique(count_id,stock_id)
);

do $$
declare t text;
begin
  foreach t in array array['wms_reservations','wms_pick_waves','wms_pick_tasks','wms_dispatches','wms_dispatch_lines','wms_cycle_counts','wms_cycle_count_lines'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
create policy wms_reservations_member_read on public.wms_reservations for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_pick_waves_member_read on public.wms_pick_waves for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_pick_tasks_member_read on public.wms_pick_tasks for select to authenticated using(exists(select 1 from public.wms_pick_waves w where w.id = wave_id and private.wms_has_access(w.warehouse_id)));
create policy wms_dispatches_member_read on public.wms_dispatches for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_dispatch_lines_member_read on public.wms_dispatch_lines for select to authenticated using(exists(select 1 from public.wms_dispatches d where d.id = dispatch_id and private.wms_has_access(d.warehouse_id)));
create policy wms_cycle_counts_member_read on public.wms_cycle_counts for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_cycle_count_lines_member_read on public.wms_cycle_count_lines for select to authenticated using(exists(select 1 from public.wms_cycle_counts c where c.id = count_id and private.wms_has_access(c.warehouse_id)));

create or replace function public.wms_reserve_stock(
  p_warehouse_id uuid, p_stock_id uuid, p_quantity numeric, p_order_line_id uuid, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_user uuid := auth.uid(); v_stock public.wms_stock%rowtype; v_reservation_id uuid; v_movement_id uuid; v_available numeric(18,3);
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_quantity is null or p_quantity <= 0 then raise exception 'QUANTITY_MUST_BE_POSITIVE'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 12 then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  if not private.wms_has_access(p_warehouse_id,array['ADMIN','SUPERVISOR','OPERATOR']) then raise exception 'WAREHOUSE_ACCESS_DENIED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key,0));
  select id into v_movement_id from public.wms_movements where idempotency_key = p_idempotency_key;
  if v_movement_id is not null then return v_movement_id; end if;
  select * into v_stock from public.wms_stock where id=p_stock_id and warehouse_id=p_warehouse_id for update;
  if not found then raise exception 'STOCK_NOT_FOUND'; end if;
  v_available := v_stock.quantity-v_stock.reserved_quantity;
  if p_quantity > v_available then raise exception 'INSUFFICIENT_AVAILABLE_STOCK'; end if;
  if p_order_line_id is not null and not exists(select 1 from public.wms_order_lines ol join public.wms_orders o on o.id=ol.order_id where ol.id=p_order_line_id and o.warehouse_id=p_warehouse_id and o.status in ('RELEASED','ALLOCATED')) then raise exception 'ORDER_LINE_NOT_OPEN'; end if;
  insert into public.wms_reservations(warehouse_id,stock_id,order_line_id,quantity,created_by) values(p_warehouse_id,p_stock_id,p_order_line_id,p_quantity,v_user) returning id into v_reservation_id;
  update public.wms_stock set reserved_quantity=reserved_quantity+p_quantity,updated_at=now() where id=p_stock_id;
  insert into public.wms_movements(warehouse_id,movement_type,reference,idempotency_key,payload,created_by)
  values(p_warehouse_id,'RESERVATION',coalesce(p_order_line_id::text,'MANUAL'),p_idempotency_key,jsonb_build_object('reservation_id',v_reservation_id,'stock_id',p_stock_id,'quantity',p_quantity),v_user)
  returning id into v_movement_id;
  insert into public.wms_audit_log(actor_id,warehouse_id,entity_table,entity_id,action,after_data)
  values(v_user,p_warehouse_id,'wms_reservations',v_reservation_id::text,'RESERVE',jsonb_build_object('stock_id',p_stock_id,'quantity',p_quantity,'movement_id',v_movement_id));
  return v_reservation_id;
end $$;

create or replace function public.wms_dispatch_reservation(
  p_reservation_id uuid, p_dispatch_id uuid, p_idempotency_key text
) returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_user uuid := auth.uid(); v_res public.wms_reservations%rowtype; v_dispatch public.wms_dispatches%rowtype; v_stock public.wms_stock%rowtype; v_movement uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_idempotency_key is null or length(trim(p_idempotency_key)) < 12 then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key,0));
  select id into v_movement from public.wms_movements where idempotency_key=p_idempotency_key;
  if v_movement is not null then return v_movement; end if;
  select * into v_res from public.wms_reservations where id=p_reservation_id for update;
  if not found or v_res.status <> 'ACTIVE' then raise exception 'RESERVATION_NOT_ACTIVE'; end if;
  if not private.wms_has_access(v_res.warehouse_id,array['ADMIN','SUPERVISOR','OPERATOR']) then raise exception 'WAREHOUSE_ACCESS_DENIED'; end if;
  select * into v_dispatch from public.wms_dispatches where id=p_dispatch_id and warehouse_id=v_res.warehouse_id for update;
  if not found or v_dispatch.status not in ('DRAFT','LOADING') then raise exception 'DISPATCH_NOT_OPEN'; end if;
  select * into v_stock from public.wms_stock where id=v_res.stock_id for update;
  if not found or v_stock.reserved_quantity < v_res.quantity or v_stock.quantity < v_res.quantity then raise exception 'RESERVED_STOCK_MISMATCH'; end if;
  update public.wms_stock set quantity=quantity-v_res.quantity,reserved_quantity=reserved_quantity-v_res.quantity,updated_at=now() where id=v_stock.id;
  update public.wms_reservations set status='DISPATCHED',updated_at=now() where id=v_res.id;
  insert into public.wms_dispatch_lines(dispatch_id,reservation_id,stock_id,quantity) values(p_dispatch_id,v_res.id,v_stock.id,v_res.quantity);
  update public.wms_dispatches set status='LOADING' where id=p_dispatch_id and status='DRAFT';
  insert into public.wms_movements(warehouse_id,movement_type,reference,idempotency_key,payload,created_by)
  values(v_res.warehouse_id,'DISPATCH',v_dispatch.reference,p_idempotency_key,jsonb_build_object('dispatch_id',p_dispatch_id,'reservation_id',v_res.id,'stock_id',v_stock.id,'quantity',v_res.quantity),v_user)
  returning id into v_movement;
  insert into public.wms_audit_log(actor_id,warehouse_id,entity_table,entity_id,action,before_data,after_data)
  values(v_user,v_res.warehouse_id,'wms_stock',v_stock.id::text,'DISPATCH',jsonb_build_object('quantity',v_stock.quantity,'reserved_quantity',v_stock.reserved_quantity),jsonb_build_object('quantity',v_stock.quantity-v_res.quantity,'reserved_quantity',v_stock.reserved_quantity-v_res.quantity,'dispatch_id',p_dispatch_id));
  return v_movement;
end $$;

create or replace function public.wms_create_internal_handling_unit(p_warehouse_id uuid)
returns uuid language plpgsql security definer set search_path = pg_catalog, public, private as $$
declare v_id uuid; v_code text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not private.wms_has_access(p_warehouse_id,array['ADMIN','SUPERVISOR','OPERATOR']) then raise exception 'WAREHOUSE_ACCESS_DENIED'; end if;
  v_code := 'WMS-UL-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,18));
  insert into public.wms_handling_units(warehouse_id,sscc,identifier_type,status)
  values(p_warehouse_id,v_code,'INTERNAL','OPEN') returning id into v_id;
  return v_id;
end $$;

revoke all on function public.wms_reserve_stock(uuid,uuid,numeric,uuid,text) from public,anon;
revoke all on function public.wms_dispatch_reservation(uuid,uuid,text) from public,anon;
revoke all on function public.wms_create_internal_handling_unit(uuid) from public,anon;
grant execute on function public.wms_reserve_stock(uuid,uuid,numeric,uuid,text) to authenticated;
grant execute on function public.wms_dispatch_reservation(uuid,uuid,text) to authenticated;
grant execute on function public.wms_create_internal_handling_unit(uuid) to authenticated;
grant select on public.wms_reservations,public.wms_pick_waves,public.wms_pick_tasks,public.wms_dispatches,public.wms_dispatch_lines,public.wms_cycle_counts,public.wms_cycle_count_lines to authenticated;
commit;
