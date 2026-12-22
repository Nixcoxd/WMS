-- Autonomous order numbers and lot-specific reservations for WMS Ranchillo.
-- Destination is fixed to PLANTA DE LAMINADO. No existing stock or historic orders are rewritten.
begin;
create sequence if not exists public.wms_order_no_seq as bigint start with 1 increment by 1 minvalue 1 no maxvalue cache 1;
do $$
declare v_max bigint;
begin
  select coalesce(max(nullif(regexp_replace(order_no, '^PED-[0-9]{4}-', ''), order_no)::bigint),0)
    into v_max from public.wms_orders where order_no ~ '^PED-[0-9]{4}-[0-9]+$';
  if v_max > 0 then perform setval('public.wms_order_no_seq'::regclass, v_max, true); end if;
end $$;
alter table public.wms_orders add column if not exists destination text not null default 'PLANTA DE LAMINADO';
alter table public.wms_order_lines add column if not exists inventory_id uuid references public.wms_inventory(id);
create index if not exists wms_inventory_order_lot_lookup_idx on public.wms_inventory(warehouse_id, product_id, lot) where total_units > reserved_units;

create or replace function public.wms_order_lot_availability(product uuid, warehouse uuid)
returns table (lot text, physical numeric, reserved numeric, available numeric, locations text, received_on date, expires_on date)
language plpgsql stable security definer set search_path to 'pg_catalog','public','auth'
as $function$
begin
  perform public.wms_require_permission('orders.create');
  if product is null or warehouse is null then raise exception 'ARTICULO_Y_ALMACEN_OBLIGATORIOS'; end if;
  return query
    select i.lot, sum(i.total_units)::numeric, sum(i.reserved_units)::numeric,
      sum(i.total_units-i.reserved_units)::numeric, string_agg(distinct l.code, ', ' order by l.code),
      min(i.received_on), min(i.expires_on)
    from public.wms_inventory i
    join public.wms_locations l on l.id=i.location_id
    join public.wms_products p on p.id=i.product_id
    where i.product_id=product and i.warehouse_id=warehouse and p.active=true
      and i.total_units>i.reserved_units and (i.expires_on is null or i.expires_on>=current_date)
    group by i.lot having sum(i.total_units-i.reserved_units)>0
    order by min(i.expires_on) nulls last, min(i.received_on), i.lot;
end
$function$;

create or replace function public.wms_create_order_with_reservations(cust text,w uuid,notes text,lines jsonb,idem text)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_user uuid:=auth.uid(); v_order_id uuid; v_order_no text; v_line jsonb;
  v_product uuid; v_lot text; v_remaining numeric(18,3); v_take numeric(18,3);
  v_stock record; v_total numeric(18,3):=0;
begin
  perform public.wms_require_permission('orders.create');
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if nullif(trim(coalesce(cust,'')),'') is null then raise exception 'CLIENTE_OBLIGATORIO'; end if;
  if w is null or not exists(select 1 from public.wms_warehouses where id=w and active) then raise exception 'ALMACEN_ORIGEN_INVALIDO'; end if;
  if nullif(trim(coalesce(idem,'')),'') is null then raise exception 'IDEMPOTENCY_KEY_REQUIRED'; end if;
  if jsonb_typeof(lines)<>'array' or jsonb_array_length(lines)=0 then raise exception 'PEDIDO_SIN_ARTICULOS'; end if;
  perform pg_advisory_xact_lock(hashtextextended(idem,0));
  select id,order_no into v_order_id,v_order_no from public.wms_orders where idempotency_key=idem;
  if v_order_id is not null then return jsonb_build_object('id',v_order_id,'order_no',v_order_no,'destination','PLANTA DE LAMINADO','reused',true); end if;
  v_order_no:='PED-'||to_char(current_date,'YYYY')||'-'||lpad(nextval('public.wms_order_no_seq')::text,6,'0');
  insert into public.wms_orders(order_no,customer,status,idempotency_key,created_by,warehouse_id,notes,destination)
    values(v_order_no,trim(cust),'reserved',idem,v_user,w,nullif(trim(coalesce(notes,'')),''),'PLANTA DE LAMINADO') returning id into v_order_id;
  for v_line in select value from jsonb_array_elements(lines) loop
    v_product:=nullif(v_line->>'product_id','')::uuid;
    v_lot:=nullif(trim(coalesce(v_line->>'lot','')),'');
    v_remaining:=nullif(v_line->>'quantity','')::numeric;
    if v_product is null or v_lot is null or v_remaining is null or v_remaining<=0 then
      raise exception 'LINEA_INVALIDA: cada artículo requiere SKU, lote seleccionado y cantidad positiva';
    end if;
    if not exists(select 1 from public.wms_products where id=v_product and active) then raise exception 'ARTICULO_INACTIVO_O_INEXISTENTE'; end if;
    insert into public.wms_order_lines(order_id,product_id,lot,quantity) values(v_order_id,v_product,v_lot,v_remaining);
    for v_stock in
      select i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.total_units,i.reserved_units,i.expires_on,i.received_on
      from public.wms_inventory i
      where i.product_id=v_product and i.warehouse_id=w and i.lot=v_lot
        and i.total_units>i.reserved_units and (i.expires_on is null or i.expires_on>=current_date)
      order by i.expires_on nulls last,i.received_on,i.location_id,i.id for update
    loop
      exit when v_remaining<=0;
      v_take:=least(v_remaining,v_stock.total_units-v_stock.reserved_units);
      if v_take<=0 then continue; end if;
      update public.wms_inventory set reserved_units=reserved_units+v_take,updated_at=now() where id=v_stock.id;
      insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by,notes)
      values('reservation',v_stock.id,v_product,v_lot,w,v_stock.location_id,v_take,'order',v_order_id,v_user,'Reserva pedido '||v_order_no);
      v_remaining:=v_remaining-v_take;
    end loop;
    if v_remaining>0 then raise exception 'STOCK_INSUFICIENTE_LOTE_%_ARTICULO_%',v_lot,v_product; end if;
    v_total:=v_total+(v_line->>'quantity')::numeric;
  end loop;
  perform public.wms_audit('reserve','order',v_order_id::text,null,
    jsonb_build_object('order_no',v_order_no,'warehouse_id',w,'destination','PLANTA DE LAMINADO','total_units',v_total,'lines',jsonb_array_length(lines)));
  return jsonb_build_object('id',v_order_id,'order_no',v_order_no,'destination','PLANTA DE LAMINADO','status','reserved','total_units',v_total);
end
$function$;
revoke all on function public.wms_order_lot_availability(uuid,uuid) from public,anon;
revoke all on function public.wms_create_order_with_reservations(text,uuid,text,jsonb,text) from public,anon;
grant execute on function public.wms_order_lot_availability(uuid,uuid) to authenticated;
grant execute on function public.wms_create_order_with_reservations(text,uuid,text,jsonb,text) to authenticated;
commit;