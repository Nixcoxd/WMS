-- WMS Ranchillo: controlled picking and final dispatch from real reserved allocations.
alter table public.wms_dispatch_guides
  add column if not exists requested_lines jsonb,
  add column if not exists dispatched_by uuid,
  add column if not exists dispatched_at timestamptz,
  add column if not exists dispatch_notes text;

update public.wms_dispatch_guides
set requested_lines=lines
where requested_lines is null;

create table if not exists public.wms_order_picking_allocations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.wms_orders(id) on delete restrict,
  order_line_id uuid not null references public.wms_order_lines(id) on delete restrict,
  inventory_id uuid not null references public.wms_inventory(id) on delete restrict,
  reserved_quantity numeric(18,3) not null check (reserved_quantity > 0),
  picked_quantity numeric(18,3) not null default 0 check (picked_quantity >= 0),
  confirmed boolean not null default false,
  shortage_reason text,
  notes text,
  performed_by uuid,
  confirmed_at timestamptz,
  updated_at timestamptz not null default now(),
  unique(order_line_id,inventory_id),
  check (picked_quantity <= reserved_quantity)
);
create index if not exists wms_order_picking_allocations_order_idx
  on public.wms_order_picking_allocations(order_id,order_line_id);
create index if not exists wms_order_picking_allocations_inventory_idx
  on public.wms_order_picking_allocations(inventory_id);

alter table public.wms_order_picking_allocations enable row level security;
revoke all on public.wms_order_picking_allocations from anon,authenticated;

create or replace function public.wms_start_order_picking(p_order_id uuid)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare v_user uuid:=auth.uid(); v_order public.wms_orders%rowtype; v_rows jsonb;
begin
  perform public.wms_require_permission('picking.prepare');
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_order from public.wms_orders where id=p_order_id for update;
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO'; end if;
  if v_order.status not in ('reserved','picking') then
    raise exception 'PEDIDO_NO_DISPONIBLE_PARA_PICKING_%',v_order.status;
  end if;

  insert into public.wms_order_picking_allocations(order_id,order_line_id,inventory_id,reserved_quantity)
  select p_order_id,l.id,m.inventory_id,sum(m.quantity)::numeric(18,3)
  from public.wms_order_lines l
  join public.wms_movements m
    on m.reference_type='order' and m.reference_id=p_order_id
   and m.movement_type='reservation'
   and m.product_id=l.product_id
   and (l.lot is null or m.lot=l.lot)
  where l.order_id=p_order_id
  group by l.id,m.inventory_id
  having sum(m.quantity)>0
  on conflict(order_line_id,inventory_id) do nothing;

  if not exists(select 1 from public.wms_order_picking_allocations where order_id=p_order_id) then
    raise exception 'RESERVAS_DEL_PEDIDO_NO_ENCONTRADAS';
  end if;
  if v_order.status='reserved' then
    update public.wms_orders set status='picking',updated_at=now() where id=p_order_id;
    perform public.wms_audit('picking.start','order',p_order_id::text,
      jsonb_build_object('status','reserved'),jsonb_build_object('status','picking','operator',v_user));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'allocation_id',a.id,'order_line_id',a.order_line_id,'inventory_id',a.inventory_id,
    'sku',p.sku,'description',p.description,'lot',l.lot,
    'requested_quantity',l.quantity,'reserved_quantity',a.reserved_quantity,
    'picked_quantity',a.picked_quantity,'confirmed',a.confirmed,
    'shortage_reason',a.shortage_reason,'notes',a.notes,
    'location_id',i.location_id,'location_code',loc.code,'barcode_value',loc.barcode_value,
    'warehouse_id',i.warehouse_id,'warehouse_code',w.code,'warehouse_name',w.name
  ) order by p.sku,l.lot,loc.code,a.id),'[]'::jsonb)
  into v_rows
  from public.wms_order_picking_allocations a
  join public.wms_order_lines l on l.id=a.order_line_id
  join public.wms_products p on p.id=l.product_id
  join public.wms_inventory i on i.id=a.inventory_id
  join public.wms_locations loc on loc.id=i.location_id
  join public.wms_warehouses w on w.id=i.warehouse_id
  where a.order_id=p_order_id;

  return jsonb_build_object('order_id',v_order.id,'order_no',v_order.order_no,
    'customer',v_order.customer,'warehouse_id',v_order.warehouse_id,
    'destination',v_order.destination,'status','picking','allocations',v_rows);
end
$function$;

create or replace function public.wms_save_order_picking(p_order_id uuid,p_lines jsonb)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_user uuid:=auth.uid(); v_order public.wms_orders%rowtype; v_item jsonb;
  v_alloc public.wms_order_picking_allocations%rowtype;
  v_qty numeric(18,3); v_confirmed boolean; v_reason text; v_notes text;
  v_pending integer; v_total integer; v_status public.wms_order_status;
begin
  perform public.wms_require_permission('picking.confirm');
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if jsonb_typeof(p_lines)<>'array' then raise exception 'DETALLE_PICKING_INVALIDO'; end if;
  select * into v_order from public.wms_orders where id=p_order_id for update;
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO'; end if;
  if v_order.status<>'picking' then raise exception 'PEDIDO_NO_ESTA_EN_PICKING'; end if;

  for v_item in select value from jsonb_array_elements(p_lines) loop
    select * into v_alloc from public.wms_order_picking_allocations
      where id=(v_item->>'allocation_id')::uuid and order_id=p_order_id for update;
    if not found then raise exception 'ASIGNACION_PICKING_NO_PERTENECE_AL_PEDIDO'; end if;
    v_qty:=nullif(v_item->>'picked_quantity','')::numeric;
    v_confirmed:=coalesce((v_item->>'confirmed')::boolean,false);
    v_reason:=nullif(trim(coalesce(v_item->>'shortage_reason','')),'');
    v_notes:=nullif(trim(coalesce(v_item->>'notes','')),'');
    if v_qty is null or v_qty<0 or v_qty>v_alloc.reserved_quantity then
      raise exception 'CANTIDAD_RECOGIDA_FUERA_DE_RANGO';
    end if;
    if v_confirmed and v_qty<v_alloc.reserved_quantity and v_reason is null then
      raise exception 'MOTIVO_OBLIGATORIO_POR_FALTANTE';
    end if;
    update public.wms_order_picking_allocations
      set picked_quantity=v_qty,confirmed=v_confirmed,shortage_reason=v_reason,notes=v_notes,
          performed_by=v_user,confirmed_at=case when v_confirmed then now() else null end,updated_at=now()
      where id=v_alloc.id;
  end loop;

  update public.wms_order_lines l
    set picked_quantity=coalesce((select sum(a.picked_quantity) from public.wms_order_picking_allocations a where a.order_line_id=l.id),0)
    where l.order_id=p_order_id;
  select count(*)::integer,count(*) filter(where not confirmed)::integer
    into v_total,v_pending from public.wms_order_picking_allocations where order_id=p_order_id;
  if v_total=0 then raise exception 'PICKING_SIN_ASIGNACIONES'; end if;
  v_status:=case when v_pending=0 then 'ready'::public.wms_order_status else 'picking'::public.wms_order_status end;
  update public.wms_orders set status=v_status,updated_at=now() where id=p_order_id;
  perform public.wms_audit('picking.save','order',p_order_id::text,null,
    jsonb_build_object('status',v_status,'allocations',v_total,'pending_confirmations',v_pending,
      'picked_quantity',(select coalesce(sum(picked_quantity),0) from public.wms_order_picking_allocations where order_id=p_order_id),
      'operator',v_user));
  return jsonb_build_object('order_id',p_order_id,'status',v_status,
    'allocations',v_total,'pending_confirmations',v_pending);
end
$function$;

create or replace function public.wms_confirm_order_dispatch(p_order_id uuid,p_notes text default null)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_user uuid:=auth.uid(); v_order public.wms_orders%rowtype;
  v_alloc record; v_guide public.wms_dispatch_guides%rowtype;
  v_dispatch_id uuid; v_dispatch_no text; v_lines jsonb;
  v_total numeric(18,3):=0; v_items integer:=0;
begin
  perform public.wms_require_permission('dispatches.confirm');
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_order from public.wms_orders where id=p_order_id for update;
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO'; end if;

  if v_order.status='dispatched' then
    select * into v_guide from public.wms_dispatch_guides where order_id=p_order_id;
    select id into v_dispatch_id from public.wms_dispatches where order_id=p_order_id;
    return jsonb_build_object('id',v_dispatch_id,'status','dispatched','guide',to_jsonb(v_guide),'reused',true);
  end if;
  if v_order.status<>'ready' then raise exception 'PICKING_NO_CONFIRMADO_PEDIDO_NO_LISTO'; end if;
  if exists(select 1 from public.wms_order_picking_allocations where order_id=p_order_id and not confirmed) then
    raise exception 'PICKING_TIENE_LINEAS_SIN_CONFIRMAR';
  end if;
  if not exists(select 1 from public.wms_dispatch_guides where order_id=p_order_id and status='pending') then
    raise exception 'GUIA_PRELIMINAR_NO_ENCONTRADA';
  end if;

  for v_alloc in
    select a.*,i.product_id,i.lot,i.warehouse_id,i.location_id,i.total_units,i.reserved_units
    from public.wms_order_picking_allocations a
    join public.wms_inventory i on i.id=a.inventory_id
    where a.order_id=p_order_id
    order by a.inventory_id,a.id
    for update of i
  loop
    if v_alloc.picked_quantity>v_alloc.reserved_quantity
       or v_alloc.reserved_units<v_alloc.reserved_quantity
       or v_alloc.total_units<v_alloc.picked_quantity then
      raise exception 'RESERVA_O_STOCK_CAMBIO_DESDE_PICKING';
    end if;
    update public.wms_inventory
      set total_units=total_units-v_alloc.picked_quantity,
          reserved_units=reserved_units-v_alloc.reserved_quantity,
          updated_at=now()
      where id=v_alloc.inventory_id;
    if v_alloc.picked_quantity>0 then
      insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by,notes)
      values('dispatch',v_alloc.inventory_id,v_alloc.product_id,v_alloc.lot,v_alloc.warehouse_id,v_alloc.location_id,
        v_alloc.picked_quantity,'order',p_order_id,v_user,'Despacho confirmado del pedido '||v_order.order_no);
    end if;
    if v_alloc.reserved_quantity>v_alloc.picked_quantity then
      insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by,notes)
      values('release',v_alloc.inventory_id,v_alloc.product_id,v_alloc.lot,v_alloc.warehouse_id,v_alloc.location_id,
        v_alloc.reserved_quantity-v_alloc.picked_quantity,'order',p_order_id,v_user,'Liberación de saldo no entregado del pedido '||v_order.order_no);
    end if;
    v_total:=v_total+v_alloc.picked_quantity;
  end loop;

  if v_total<=0 then raise exception 'DESPACHO_SIN_CANTIDADES_ENTREGABLES'; end if;

  update public.wms_order_lines l
    set picked_quantity=coalesce((select sum(a.picked_quantity) from public.wms_order_picking_allocations a where a.order_line_id=l.id),0)
    where l.order_id=p_order_id;

  select count(*)::integer,
    coalesce(jsonb_agg(jsonb_build_object(
      'line_no',x.line_no,'product_id',x.product_id,'sku',x.sku,'description',x.description,
      'lot',x.lot,'quantity',x.requested_quantity,'requested_quantity',x.requested_quantity,
      'picked_quantity',x.picked_quantity,'delivered_quantity',x.picked_quantity,'locations',x.locations
    ) order by x.line_no),'[]'::jsonb)
  into v_items,v_lines
  from (
    select row_number() over(order by l.id)::integer line_no,l.product_id,p.sku,p.description,l.lot,
      l.quantity requested_quantity,l.picked_quantity,
      (select string_agg(distinct loc.code,', ' order by loc.code)
       from public.wms_order_picking_allocations a join public.wms_inventory i on i.id=a.inventory_id
       join public.wms_locations loc on loc.id=i.location_id where a.order_line_id=l.id) locations
    from public.wms_order_lines l join public.wms_products p on p.id=l.product_id
    where l.order_id=p_order_id
  ) x;

  select * into v_guide from public.wms_dispatch_guides where order_id=p_order_id for update;
  v_dispatch_no:='DSP-'||v_guide.guide_no;
  insert into public.wms_dispatches(dispatch_no,order_id,guide_no,dispatched_by)
    values(v_dispatch_no,p_order_id,v_guide.guide_no,v_user)
    returning id into v_dispatch_id;

  update public.wms_dispatch_guides
    set requested_lines=coalesce(requested_lines,lines),
        lines=v_lines,total_items=v_items,total_quantity=v_total,
        dispatched_by=v_user,dispatched_at=now(),dispatch_notes=nullif(trim(coalesce(p_notes,'')),''),
        status='dispatched'
    where id=v_guide.id;

  update public.wms_orders set status='dispatched',updated_at=now() where id=p_order_id;
  perform public.wms_audit('dispatch.confirm','order',p_order_id::text,
    jsonb_build_object('status','ready'),
    jsonb_build_object('status','dispatched','dispatch_no',v_dispatch_no,'guide_no',v_guide.guide_no,
      'delivered_quantity',v_total,'lines',v_items,'operator',v_user,'notes',p_notes));

  select * into v_guide from public.wms_dispatch_guides where id=v_guide.id;
  return jsonb_build_object('id',v_dispatch_id,'dispatch_no',v_dispatch_no,'status','dispatched','guide',to_jsonb(v_guide));
end
$function$;

revoke all on function public.wms_start_order_picking(uuid) from public,anon;
revoke all on function public.wms_save_order_picking(uuid,jsonb) from public,anon;
revoke all on function public.wms_confirm_order_dispatch(uuid,text) from public,anon;
grant execute on function public.wms_start_order_picking(uuid) to authenticated;
grant execute on function public.wms_save_order_picking(uuid,jsonb) to authenticated;
grant execute on function public.wms_confirm_order_dispatch(uuid,text) to authenticated;
