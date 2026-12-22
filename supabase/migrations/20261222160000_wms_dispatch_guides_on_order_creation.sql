-- Persist one immutable dispatch-guide snapshot per order and create it atomically with reservations.
create sequence if not exists public.wms_dispatch_guide_no_seq;
create table if not exists public.wms_dispatch_guides (
 id uuid primary key default gen_random_uuid(),
 guide_no text not null unique,
 order_id uuid not null unique references public.wms_orders(id) on delete restrict,
 order_no text not null, customer text not null,
 warehouse_id uuid references public.wms_warehouses(id) on delete set null,
 warehouse_code text, warehouse_name text,
 destination text not null,
 status text not null default 'pending' check(status in ('pending','cancelled')),
 lines jsonb not null check(jsonb_typeof(lines)='array'),
 total_items integer not null default 0 check(total_items>=0),
 total_quantity numeric(18,3) not null default 0 check(total_quantity>=0),
 created_by uuid, created_at timestamptz not null default now()
);
create index if not exists wms_dispatch_guides_created_at_idx on public.wms_dispatch_guides(created_at desc);
alter table public.wms_dispatch_guides enable row level security;
revoke all on public.wms_dispatch_guides from anon;
revoke insert,update,delete on public.wms_dispatch_guides from authenticated;
grant select on public.wms_dispatch_guides to authenticated;
grant all on public.wms_dispatch_guides to service_role;
drop policy if exists wms_dispatch_guides_permission_read on public.wms_dispatch_guides;
create policy wms_dispatch_guides_permission_read on public.wms_dispatch_guides for select to authenticated
 using(public.wms_has_permission('orders.view') or public.wms_has_permission('orders.create') or public.wms_has_permission('dispatches.view') or public.wms_has_permission('dispatches.confirm'));

create or replace function public.wms_create_dispatch_guide_for_order(p_order_id uuid)
returns jsonb language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
 v_order public.wms_orders%rowtype; v_existing public.wms_dispatch_guides%rowtype;
 v_lines jsonb; v_total_items integer; v_total_quantity numeric(18,3);
 v_warehouse_code text; v_warehouse_name text; v_id uuid; v_guide_no text;
begin
 perform public.wms_require_permission('orders.create');
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 select * into v_order from public.wms_orders where id=p_order_id for update;
 if not found then raise exception 'PEDIDO_NO_ENCONTRADO'; end if;
 select * into v_existing from public.wms_dispatch_guides where order_id=p_order_id;
 if found then
  return jsonb_build_object('id',v_existing.id,'guide_no',v_existing.guide_no,'order_id',v_existing.order_id,
   'order_no',v_existing.order_no,'customer',v_existing.customer,'warehouse_id',v_existing.warehouse_id,
   'warehouse_code',v_existing.warehouse_code,'warehouse_name',v_existing.warehouse_name,
   'destination',v_existing.destination,'status',v_existing.status,'lines',v_existing.lines,
   'total_items',v_existing.total_items,'total_quantity',v_existing.total_quantity,'created_at',v_existing.created_at);
 end if;
 select code,name into v_warehouse_code,v_warehouse_name from public.wms_warehouses where id=v_order.warehouse_id;
 select count(*)::integer,coalesce(sum(x.quantity),0)::numeric(18,3),
  coalesce(jsonb_agg(jsonb_build_object('line_no',x.line_no,'product_id',x.product_id,'sku',x.sku,
   'description',x.description,'lot',x.lot,'quantity',x.quantity) order by x.line_no),'[]'::jsonb)
 into v_total_items,v_total_quantity,v_lines
 from (select row_number() over(order by l.id)::integer line_no,l.product_id,p.sku,p.description,l.lot,l.quantity
  from public.wms_order_lines l join public.wms_products p on p.id=l.product_id where l.order_id=p_order_id) x;
 if v_total_items=0 then raise exception 'PEDIDO_SIN_LINEAS'; end if;
 v_guide_no:='GD-'||to_char(current_date,'YYYY')||'-'||lpad(nextval('public.wms_dispatch_guide_no_seq')::text,6,'0');
 insert into public.wms_dispatch_guides(guide_no,order_id,order_no,customer,warehouse_id,warehouse_code,warehouse_name,
  destination,status,lines,total_items,total_quantity,created_by)
 values(v_guide_no,v_order.id,v_order.order_no,v_order.customer,v_order.warehouse_id,v_warehouse_code,v_warehouse_name,
  v_order.destination,case when v_order.status='cancelled' then 'cancelled' else 'pending' end,
  v_lines,v_total_items,v_total_quantity,v_order.created_by) returning id into v_id;
 perform public.wms_audit('create','dispatch_guide',v_id::text,null,
  jsonb_build_object('guide_no',v_guide_no,'order_id',v_order.id,'order_no',v_order.order_no,
   'total_items',v_total_items,'total_quantity',v_total_quantity));
 return jsonb_build_object('id',v_id,'guide_no',v_guide_no,'order_id',v_order.id,'order_no',v_order.order_no,
  'customer',v_order.customer,'warehouse_id',v_order.warehouse_id,'warehouse_code',v_warehouse_code,
  'warehouse_name',v_warehouse_name,'destination',v_order.destination,
  'status',case when v_order.status='cancelled' then 'cancelled' else 'pending' end,
  'lines',v_lines,'total_items',v_total_items,'total_quantity',v_total_quantity,'created_at',now());
end $function$;
revoke all on function public.wms_create_dispatch_guide_for_order(uuid) from public,anon,authenticated;

create or replace function public.wms_create_order_with_reservations(cust text,w uuid,notes text,lines jsonb,idem text)
returns jsonb language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare
 v_user uuid:=auth.uid(); v_order_id uuid; v_order_no text; v_line jsonb;
 v_product uuid; v_lot text; v_remaining numeric(18,3); v_take numeric(18,3);
 v_stock record; v_total numeric(18,3):=0; v_line_count integer:=0; v_guide jsonb;
begin
 perform public.wms_require_permission('orders.create');
 if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
 if nullif(trim(coalesce(cust,'')),'') is null then raise exception 'CLIENTE_OBLIGATORIO'; end if;
 if w is null or not exists(select 1 from public.wms_warehouses where id=w and active) then raise exception 'ALMACEN_ORIGEN_INVALIDO'; end if;
 if nullif(trim(coalesce(idem,'')),'') is null then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
 if jsonb_typeof(lines)<>'array' or jsonb_array_length(lines)=0 then raise exception 'PEDIDO_SIN_ARTICULOS'; end if;
 perform pg_advisory_xact_lock(hashtextextended(idem,0));
 select id,order_no into v_order_id,v_order_no from public.wms_orders where idempotency_key=idem;
 if v_order_id is not null then
  v_guide:=public.wms_create_dispatch_guide_for_order(v_order_id);
  return jsonb_build_object('id',v_order_id,'order_no',v_order_no,'destination','PLANTA DE LAMINADO',
   'guide_no',v_guide->>'guide_no','guide',v_guide,'reused',true);
 end if;
 v_order_no:='PED-'||to_char(current_date,'YYYY')||'-'||lpad(nextval('public.wms_order_no_seq')::text,6,'0');
 insert into public.wms_orders(order_no,customer,status,idempotency_key,created_by,warehouse_id,notes,destination)
 values(v_order_no,trim(cust),'reserved',idem,v_user,w,nullif(trim(coalesce(notes,'')),''),'PLANTA DE LAMINADO') returning id into v_order_id;
 for v_line in
  select jsonb_build_object('product_id',product_id,'lot',lot,'quantity',sum(quantity))
  from jsonb_to_recordset(lines) as x(product_id uuid,lot text,quantity numeric)
  group by product_id,lot order by product_id,lot
 loop
  v_line_count:=v_line_count+1; v_product:=nullif(v_line->>'product_id','')::uuid;
  v_lot:=nullif(trim(coalesce(v_line->>'lot','')),''); v_remaining:=nullif(v_line->>'quantity','')::numeric;
  if v_product is null or v_lot is null or v_remaining is null or v_remaining<=0 then
   raise exception 'LINEA_INVALIDA: cada artículo requiere SKU, lote seleccionado y cantidad positiva'; end if;
  if not exists(select 1 from public.wms_products where id=v_product and active) then raise exception 'ARTICULO_INACTIVO_O_INEXISTENTE'; end if;
  insert into public.wms_order_lines(order_id,product_id,lot,quantity) values(v_order_id,v_product,v_lot,v_remaining);
  for v_stock in select i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.total_units,i.reserved_units,i.expires_on,i.received_on
   from public.wms_inventory i where i.product_id=v_product and i.warehouse_id=w and i.lot=v_lot
    and i.total_units>i.reserved_units and (i.expires_on is null or i.expires_on>=current_date)
   order by i.expires_on nulls last,i.received_on,i.location_id,i.id for update
  loop
   exit when v_remaining<=0; v_take:=least(v_remaining,v_stock.total_units-v_stock.reserved_units);
   if v_take<=0 then continue; end if;
   update public.wms_inventory set reserved_units=reserved_units+v_take,updated_at=now() where id=v_stock.id;
   insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,
    quantity,reference_type,reference_id,performed_by,notes)
   values('reservation',v_stock.id,v_product,v_lot,w,v_stock.location_id,v_take,'order',v_order_id,v_user,'Reserva pedido '||v_order_no);
   v_remaining:=v_remaining-v_take;
  end loop;
  if v_remaining>0 then raise exception 'STOCK_INSUFICIENTE_LOTE_%_ARTICULO_%',v_lot,v_product; end if;
  v_total:=v_total+(v_line->>'quantity')::numeric;
 end loop;
 perform public.wms_audit('reserve','order',v_order_id::text,null,
  jsonb_build_object('order_no',v_order_no,'warehouse_id',w,'destination','PLANTA DE LAMINADO','total_units',v_total,'lines',v_line_count));
 v_guide:=public.wms_create_dispatch_guide_for_order(v_order_id);
 return jsonb_build_object('id',v_order_id,'order_no',v_order_no,'destination','PLANTA DE LAMINADO',
  'status','reserved','total_units',v_total,'guide_no',v_guide->>'guide_no','guide',v_guide);
end $function$;

-- Backfill guides for existing orders without changing reservations or stock.
with eligible as materialized (
 select o.*,w.code warehouse_code,w.name warehouse_name
 from public.wms_orders o left join public.wms_warehouses w on w.id=o.warehouse_id
 where not exists(select 1 from public.wms_dispatch_guides g where g.order_id=o.id)
 order by o.created_at,o.id
), snapshots as (
 select e.id order_id,e.order_no,e.customer,e.warehouse_id,e.warehouse_code,e.warehouse_name,e.destination,
  e.status order_status,e.created_by,
  count(l.id)::integer total_items,coalesce(sum(l.quantity),0)::numeric(18,3) total_quantity,
  coalesce(jsonb_agg(jsonb_build_object('line_no',l.line_no,'product_id',l.product_id,'sku',l.sku,
   'description',l.description,'lot',l.lot,'quantity',l.quantity) order by l.line_no)
   filter(where l.id is not null),'[]'::jsonb) lines
 from eligible e
 left join lateral (
  select row_number() over(order by ol.id)::integer line_no,ol.id,ol.product_id,p.sku,p.description,ol.lot,ol.quantity
  from public.wms_order_lines ol join public.wms_products p on p.id=ol.product_id where ol.order_id=e.id
 ) l on true
 group by e.id,e.order_no,e.customer,e.warehouse_id,e.warehouse_code,e.warehouse_name,e.destination,e.status,e.created_by
), numbered as materialized (
 select s.*,nextval('public.wms_dispatch_guide_no_seq') seq_no from snapshots s where s.total_items>0 order by s.order_id
)
insert into public.wms_dispatch_guides(guide_no,order_id,order_no,customer,warehouse_id,warehouse_code,warehouse_name,
 destination,status,lines,total_items,total_quantity,created_by)
select 'GD-'||to_char(current_date,'YYYY')||'-'||lpad(seq_no::text,6,'0'),order_id,order_no,customer,warehouse_id,
 warehouse_code,warehouse_name,destination,case when order_status='cancelled' then 'cancelled' else 'pending' end,
 lines,total_items,total_quantity,created_by from numbered
on conflict(order_id) do nothing;
