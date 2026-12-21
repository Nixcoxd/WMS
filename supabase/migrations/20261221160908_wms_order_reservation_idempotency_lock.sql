create or replace function public.wms_reserve_stock_for_warehouse(no text,cust text,w uuid,notes text,lines jsonb,idem text)
returns uuid language plpgsql security definer set search_path to 'public','auth'
as $$
declare oid uuid; l jsonb; rowx record; remain numeric; takeq numeric; pid uuid; lotx text;
begin
 perform public.wms_require_permission('orders.create');
 if nullif(trim(no),'') is null or nullif(trim(cust),'') is null then raise exception 'Número de pedido y cliente obligatorios'; end if;
 if idem is null or trim(idem)='' then raise exception 'Clave de idempotencia obligatoria'; end if;
 if w is null or not exists(select 1 from public.wms_warehouses where id=w and active) then raise exception 'Selecciona un almacén activo'; end if;
 if jsonb_typeof(lines)<>'array' or jsonb_array_length(lines)=0 then raise exception 'Pedido sin líneas'; end if;
 perform pg_advisory_xact_lock(hashtextextended(idem,0));
 select id into oid from public.wms_orders where idempotency_key=idem;
 if oid is not null then return oid; end if;
 insert into public.wms_orders(order_no,customer,status,idempotency_key,created_by,warehouse_id,notes)
 values(trim(no),trim(cust),'reserved',idem,auth.uid(),w,nullif(trim(notes),''))
 returning id into oid;
 for l in select * from jsonb_array_elements(lines) loop
  pid:=(l->>'product_id')::uuid; lotx:=nullif(trim(l->>'lot'),''); remain:=(l->>'quantity')::numeric;
  if remain<=0 then raise exception 'Cantidad inválida'; end if;
  insert into public.wms_order_lines(order_id,product_id,lot,quantity) values(oid,pid,lotx,remain);
  for rowx in select * from public.wms_inventory where warehouse_id=w and product_id=pid and (lotx is null or lot=lotx)
    and total_units>reserved_units and (expires_on is null or expires_on>=current_date)
    order by expires_on nulls last,received_on for update
  loop
   exit when remain<=0; takeq:=least(remain,rowx.total_units-rowx.reserved_units);
   update public.wms_inventory set reserved_units=reserved_units+takeq,updated_at=now() where id=rowx.id;
   remain:=remain-takeq;
   insert into public.wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by)
   values('reservation',rowx.id,pid,rowx.lot,rowx.warehouse_id,rowx.location_id,takeq,'order',oid,auth.uid());
  end loop;
  if remain>0 then raise exception 'Stock insuficiente en el almacén seleccionado para el producto %',pid; end if;
 end loop;
 perform public.wms_audit('reserve','order',oid::text,null,jsonb_build_object('order_no',no,'warehouse_id',w));
 return oid;
end
$$;