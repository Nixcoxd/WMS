-- Server-side consolidation of repeated SKU+lot pairs and safe reservation release on order cancellation.
-- Replaces the order-creation RPC with a grouped allocation implementation and adds wms_cancel_order.
begin;

create or replace function public.wms_create_order_with_reservations(cust text,w uuid,notes text,lines jsonb,idem text)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_user uuid:=auth.uid(); v_order_id uuid; v_order_no text; v_line jsonb;
  v_product uuid; v_lot text; v_remaining numeric(18,3); v_take numeric(18,3);
  v_stock record; v_total numeric(18,3):=0; v_line_count integer:=0;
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
  for v_line in
    select jsonb_build_object('product_id',product_id,'lot',lot,'quantity',sum(quantity))
    from jsonb_to_recordset(lines) as x(product_id uuid,lot text,quantity numeric)
    group by product_id,lot order by product_id,lot
  loop
    v_line_count:=v_line_count+1;
    v_product:=nullif(v_line->>'product_id','')::uuid;
    v_lot:=nullif(trim(coalesce(v_line->>'lot','')),'');
    v_remaining:=nullif(v_line->>'quantity','')::numeric;
    if v_product is null or v_lot is null or v_remaining is null or v_remaining<=0 then raise exception 'LINEA_INVALIDA'; end if;
    if not exists(select 1 from public.wms_products where id=v_product and active) then raise exception 'ARTICULO_INACTIVO_O_INEXISTENTE'; end if;
    insert into public.wms_order_lines(order_id,product_id,lot,quantity) values(v_order_id,v_product,v_lot,v_remaining);
    for v_stock in
      select i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.total_units,i.reserved_units,i.expires_on,i.received_on
      from public.wms_inventory i
      where i.product_id=v_product and i.warehouse_id=w and i.lot=v_lot and i.total_units>i.reserved_units
        and (i.expires_on is null or i.expires_on>=current_date)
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
  perform public.wms_audit('reserve','order',v_order_id::text,null,jsonb_build_object('order_no',v_order_no,'warehouse_id',w,'destination','PLANTA DE LAMINADO','total_units',v_total,'lines',v_line_count));
  return jsonb_build_object('id',v_order_id,'order_no',v_order_no,'destination','PLANTA DE LAMINADO','status','reserved','total_units',v_total);
end
$function$;

create or replace function public.wms_cancel_order(oid uuid)
returns jsonb language plpgsql security definer set search_path to 'pg_catalog','public','auth'
as $function$
declare
  v_user uuid:=auth.uid(); v_order public.wms_orders%rowtype; v_res record; v_released numeric(18,3):=0;
begin
  perform public.wms_require_permission('orders.cancel');
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_order from public.wms_orders where id=oid for update;
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO'; end if;
  if v_order.status not in ('reserved','picking','ready') then raise exception 'PEDIDO_NO_CANCELABLE_EN_ESTADO_%',v_order.status; end if;
  for v_res in
    select m.inventory_id,m.product_id,m.lot,m.from_warehouse_id,m.from_location_id,sum(m.quantity)::numeric(18,3) quantity
    from public.wms_movements m where m.movement_type='reservation' and m.reference_type='order' and m.reference_id=oid
    group by m.inventory_id,m.product_id,m.lot,m.from_warehouse_id,m.from_location_id order by m.inventory_id
  loop
    perform 1 from public.wms_inventory where id=v_res.inventory_id for update;
    if not found then raise exception 'INVENTARIO_RESERVADO_NO_ENCONTRADO'; end if;
    update public.wms_inventory set reserved_units=reserved_units-v_res.quantity,updated_at=now()
      where id=v_res.inventory_id and reserved_units>=v_res.quantity;
    if not found then raise exception 'RESERVA_NO_COINCIDE_CON_INVENTARIO'; end if;
    insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by,notes)
      values('release',v_res.inventory_id,v_res.product_id,v_res.lot,v_res.from_warehouse_id,v_res.from_location_id,v_res.quantity,'order',oid,v_user,'Liberación por cancelación de pedido '||v_order.order_no);
    v_released:=v_released+v_res.quantity;
  end loop;
  update public.wms_orders set status='cancelled',updated_at=now() where id=oid;
  perform public.wms_audit('cancel','order',oid::text,jsonb_build_object('status',v_order.status),jsonb_build_object('status','cancelled','released_units',v_released,'order_no',v_order.order_no));
  return jsonb_build_object('id',oid,'order_no',v_order.order_no,'status','cancelled','released_units',v_released);
end
$function$;

revoke all on function public.wms_cancel_order(uuid) from public,anon;
grant execute on function public.wms_cancel_order(uuid) to authenticated;
commit;
