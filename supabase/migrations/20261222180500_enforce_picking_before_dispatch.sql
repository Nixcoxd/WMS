create or replace function public.wms_start_order_picking(p_order_id uuid)
returns jsonb
language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare v_user uuid:=auth.uid(); v_order public.wms_orders%rowtype; v_rows jsonb; v_status public.wms_order_status;
begin
  perform public.wms_require_permission('picking.prepare');
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into v_order from public.wms_orders where id=p_order_id for update;
  if not found then raise exception 'PEDIDO_NO_ENCONTRADO'; end if;
  if v_order.status not in ('reserved','picking','ready') then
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
    v_status:='picking';
    perform public.wms_audit('picking.start','order',p_order_id::text,
      jsonb_build_object('status','reserved'),jsonb_build_object('status','picking','operator',v_user));
  else
    v_status:=v_order.status;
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
    'destination',v_order.destination,'status',v_status,'allocations',v_rows);
end
$function$;

create or replace function public.wms_dispatch_order(oid uuid,dno text,guide text)
returns uuid
language plpgsql security definer
set search_path to 'pg_catalog','public','auth'
as $function$
declare v_result jsonb;
begin
  perform public.wms_require_permission('dispatches.confirm');
  v_result:=public.wms_confirm_order_dispatch(oid,null);
  return (v_result->>'id')::uuid;
end
$function$;

revoke all on function public.wms_dispatch_order(uuid,text,text) from public,anon;
grant execute on function public.wms_dispatch_order(uuid,text,text) to authenticated;
revoke all on function public.wms_dispatch_order_role_legacy(uuid,text,text) from public,anon,authenticated;
