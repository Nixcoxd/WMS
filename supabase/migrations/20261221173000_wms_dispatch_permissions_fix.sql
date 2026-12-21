create or replace function public.wms_dispatch_order(oid uuid,dno text,guide text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare did uuid; l record; remain numeric; rowx record; takeq numeric;
begin
 if not public.wms_has_role(array['admin_principal','admin','supervisor','picking']::public.wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 if exists(select 1 from public.wms_dispatches where order_id=oid) then raise exception 'Pedido ya despachado'; end if;
 perform 1 from public.wms_orders where id=oid and status='reserved' for update; if not found then raise exception 'Pedido no reservado'; end if;
 for l in select * from public.wms_order_lines where order_id=oid loop
  remain:=l.quantity;
  for rowx in
   select i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.reserved_units,sum(m.quantity) as allocated
   from public.wms_movements m join public.wms_inventory i on i.id=m.inventory_id
   where m.movement_type='reservation' and m.reference_type='order' and m.reference_id=oid and m.product_id=l.product_id and (l.lot is null or m.lot=l.lot)
   group by i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.reserved_units
   order by i.expires_on nulls last
   for update of i
  loop
   exit when remain<=0;
   takeq:=least(remain,rowx.allocated,rowx.reserved_units);
   if takeq<=0 then continue; end if;
   update public.wms_inventory set total_units=total_units-takeq,reserved_units=reserved_units-takeq,updated_at=now() where id=rowx.id;
   remain:=remain-takeq;
   insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by)
   values('dispatch',rowx.id,rowx.product_id,rowx.lot,rowx.warehouse_id,rowx.location_id,takeq,'order',oid,auth.uid());
  end loop;
  if remain>0 then raise exception 'Reserva incompleta; despacho cancelado'; end if;
 end loop;
 insert into public.wms_dispatches(dispatch_no,order_id,guide_no,dispatched_by) values(dno,oid,guide,auth.uid()) returning id into did;
 update public.wms_orders set status='dispatched',updated_at=now() where id=oid;
 perform public.wms_audit('dispatch','order',oid::text,null,jsonb_build_object('dispatch_no',dno,'guide_no',guide));
 return did;
end $$;
revoke all on function public.wms_create_product(text,text,numeric,numeric,numeric,text),public.wms_create_location(uuid,text),public.wms_receive_goods(text,uuid,jsonb,text),public.wms_transfer_stock(uuid,uuid,uuid,numeric,text),public.wms_reserve_stock(text,text,jsonb,text),public.wms_create_cycle_count(text,uuid),public.wms_record_count(uuid,numeric),public.wms_post_cycle_count(uuid),public.wms_dispatch_order(uuid,text,text),public.wms_create_logistic_unit(text,text) from public,anon;
grant execute on function public.wms_create_product(text,text,numeric,numeric,numeric,text),public.wms_create_location(uuid,text),public.wms_receive_goods(text,uuid,jsonb,text),public.wms_transfer_stock(uuid,uuid,uuid,numeric,text),public.wms_reserve_stock(text,text,jsonb,text),public.wms_create_cycle_count(text,uuid),public.wms_record_count(uuid,numeric),public.wms_post_cycle_count(uuid),public.wms_dispatch_order(uuid,text,text),public.wms_create_logistic_unit(text,text) to authenticated;
