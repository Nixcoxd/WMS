create unique index if not exists wms_inventory_without_lu_unique on public.wms_inventory(product_id,warehouse_id,location_id,lot) where logistic_unit_id is null;

create or replace function public.wms_receive_goods(r text,w uuid,lines jsonb,ref text default null) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare rid uuid; l jsonb; pid uuid; loc uuid; lu uuid; iid uuid; q numeric; lotno text; net numeric; gross numeric;
begin
 if not public.wms_has_role(array['admin_principal','admin','supervisor','recepcion']::public.wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 if jsonb_typeof(lines)<>'array' or jsonb_array_length(lines)=0 then raise exception 'Recepción sin líneas'; end if;
 insert into public.wms_receipts(receipt_no,warehouse_id,status,reference,created_by,received_by,received_at) values(trim(r),w,'received',ref,auth.uid(),auth.uid(),now()) returning id into rid;
 for l in select * from jsonb_array_elements(lines) loop
  pid:=(l->>'product_id')::uuid; loc:=(l->>'location_id')::uuid; lu:=nullif(l->>'logistic_unit_id','')::uuid; q:=(l->>'quantity')::numeric; lotno:=trim(l->>'lot'); net:=coalesce((l->>'net_kg')::numeric,0); gross:=coalesce((l->>'gross_kg')::numeric,0);
  if q<=0 or coalesce(lotno,'')='' then raise exception 'Cantidad y lote obligatorios'; end if;
  if not exists(select 1 from public.wms_locations where id=loc and warehouse_id=w and active) then raise exception 'Ubicación inválida para almacén'; end if;
  insert into public.wms_receipt_lines(receipt_id,product_id,location_id,logistic_unit_id,lot,quantity,net_kg,gross_kg,manufactured_on,expires_on) values(rid,pid,loc,lu,lotno,q,net,gross,nullif(l->>'manufactured_on','')::date,nullif(l->>'expires_on','')::date);
  if lu is null then
   insert into public.wms_inventory(product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,package_count,package_code)
   values(pid,w,loc,null,lotno,q,net,gross,current_date,nullif(l->>'manufactured_on','')::date,nullif(l->>'expires_on','')::date,coalesce((l->>'package_count')::numeric,0),l->>'package_code')
   on conflict(product_id,warehouse_id,location_id,lot) where logistic_unit_id is null do update set total_units=wms_inventory.total_units+excluded.total_units,net_kg=wms_inventory.net_kg+excluded.net_kg,gross_kg=wms_inventory.gross_kg+excluded.gross_kg,updated_at=now() returning id into iid;
  else
   insert into public.wms_inventory(product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,package_count,package_code)
   values(pid,w,loc,lu,lotno,q,net,gross,current_date,nullif(l->>'manufactured_on','')::date,nullif(l->>'expires_on','')::date,coalesce((l->>'package_count')::numeric,0),l->>'package_code')
   on conflict(product_id,warehouse_id,location_id,logistic_unit_id,lot) do update set total_units=wms_inventory.total_units+excluded.total_units,net_kg=wms_inventory.net_kg+excluded.net_kg,gross_kg=wms_inventory.gross_kg+excluded.gross_kg,updated_at=now() returning id into iid;
  end if;
  insert into public.wms_movements(movement_type,inventory_id,product_id,lot,to_warehouse_id,to_location_id,quantity,reference_type,reference_id,performed_by) values('receipt',iid,pid,lotno,w,loc,q,'receipt',rid,auth.uid());
 end loop;
 perform public.wms_audit('receive','receipt',rid::text,null,jsonb_build_object('receipt_no',r,'lines',jsonb_array_length(lines))); return rid;
end $$;

create or replace function public.wms_transfer_stock(i uuid,tw uuid,tl uuid,q numeric,idem text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare src public.wms_inventory%rowtype; dst uuid; mid uuid; netpart numeric; grosspart numeric;
begin
 if not public.wms_has_role(array['admin_principal','admin','supervisor','inventario']::public.wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 select id into mid from public.wms_movements where idempotency_key=idem; if mid is not null then return mid; end if;
 select * into src from public.wms_inventory where id=i for update; if not found or q<=0 or src.total_units-src.reserved_units<q then raise exception 'Stock disponible insuficiente'; end if;
 if not exists(select 1 from public.wms_locations where id=tl and warehouse_id=tw and active) then raise exception 'Ubicación destino inválida'; end if;
 netpart:=case when src.total_units=0 then 0 else src.net_kg*q/src.total_units end; grosspart:=case when src.total_units=0 then 0 else src.gross_kg*q/src.total_units end;
 update public.wms_inventory set total_units=total_units-q,net_kg=greatest(0,net_kg-netpart),gross_kg=greatest(0,gross_kg-grosspart),updated_at=now() where id=i;
 if src.logistic_unit_id is null then
  insert into public.wms_inventory(product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,info1,info2,package_code)
  values(src.product_id,tw,tl,null,src.lot,q,netpart,grosspart,src.received_on,src.manufactured_on,src.expires_on,src.info1,src.info2,src.package_code)
  on conflict(product_id,warehouse_id,location_id,lot) where logistic_unit_id is null do update set total_units=wms_inventory.total_units+excluded.total_units,net_kg=wms_inventory.net_kg+excluded.net_kg,gross_kg=wms_inventory.gross_kg+excluded.gross_kg,updated_at=now() returning id into dst;
 else
  insert into public.wms_inventory(product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,info1,info2,package_code)
  values(src.product_id,tw,tl,src.logistic_unit_id,src.lot,q,netpart,grosspart,src.received_on,src.manufactured_on,src.expires_on,src.info1,src.info2,src.package_code)
  on conflict(product_id,warehouse_id,location_id,logistic_unit_id,lot) do update set total_units=wms_inventory.total_units+excluded.total_units,net_kg=wms_inventory.net_kg+excluded.net_kg,gross_kg=wms_inventory.gross_kg+excluded.gross_kg,updated_at=now() returning id into dst;
 end if;
 insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,to_warehouse_id,to_location_id,quantity,idempotency_key,performed_by) values('transfer',dst,src.product_id,src.lot,src.warehouse_id,src.location_id,tw,tl,q,idem,auth.uid()) returning id into mid;
 perform public.wms_audit('transfer','inventory',i::text,to_jsonb(src),jsonb_build_object('destination_inventory_id',dst,'quantity',q)); return mid;
end $$;

create or replace function public.wms_dispatch_order(oid uuid,dno text,guide text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare did uuid; l record; remain numeric; rowx record; takeq numeric;
begin
 if not public.wms_has_role(array['admin_principal','admin','supervisor','picking']::public.wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 if exists(select 1 from public.wms_dispatches where order_id=oid) then raise exception 'Pedido ya despachado'; end if;
 perform 1 from public.wms_orders where id=oid and status='reserved' for update; if not found then raise exception 'Pedido no reservado'; end if;
 for l in select * from public.wms_order_lines where order_id=oid loop
  remain:=l.quantity;
  for rowx in select i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.reserved_units,i.expires_on,sum(m.quantity) allocated
   from public.wms_movements m join public.wms_inventory i on i.id=m.inventory_id
   where m.movement_type='reservation' and m.reference_type='order' and m.reference_id=oid and m.product_id=l.product_id and (l.lot is null or m.lot=l.lot)
   group by i.id,i.product_id,i.lot,i.warehouse_id,i.location_id,i.reserved_units,i.expires_on order by i.expires_on nulls last for update of i
  loop
   exit when remain<=0; takeq:=least(remain,rowx.allocated,rowx.reserved_units); if takeq<=0 then continue; end if;
   update public.wms_inventory set total_units=total_units-takeq,reserved_units=reserved_units-takeq,updated_at=now() where id=rowx.id; remain:=remain-takeq;
   insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by) values('dispatch',rowx.id,rowx.product_id,rowx.lot,rowx.warehouse_id,rowx.location_id,takeq,'order',oid,auth.uid());
  end loop;
  if remain>0 then raise exception 'Reserva incompleta; despacho cancelado'; end if;
 end loop;
 insert into public.wms_dispatches(dispatch_no,order_id,guide_no,dispatched_by) values(dno,oid,guide,auth.uid()) returning id into did;
 update public.wms_orders set status='dispatched',updated_at=now() where id=oid;
 perform public.wms_audit('dispatch','order',oid::text,null,jsonb_build_object('dispatch_no',dno,'guide_no',guide)); return did;
end $$;
revoke all on function public.wms_receive_goods(text,uuid,jsonb,text),public.wms_transfer_stock(uuid,uuid,uuid,numeric,text),public.wms_dispatch_order(uuid,text,text) from public,anon;
grant execute on function public.wms_receive_goods(text,uuid,jsonb,text),public.wms_transfer_stock(uuid,uuid,uuid,numeric,text),public.wms_dispatch_order(uuid,text,text) to authenticated;
