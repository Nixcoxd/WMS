
create or replace function public.wms_current_role() returns public.wms_role language sql stable security definer set search_path=public,auth as $$ select role from public.wms_profiles where id=auth.uid() and active $$;
create or replace function public.wms_is_active() returns boolean language sql stable security definer set search_path=public,auth as $$ select exists(select 1 from public.wms_profiles where id=auth.uid() and active) $$;
create or replace function public.wms_has_role(a public.wms_role[]) returns boolean language sql stable security definer set search_path=public,auth as $$ select coalesce(public.wms_current_role()=any(a),false) $$;
drop policy if exists "profile self update" on public.wms_profiles;
revoke update on public.wms_profiles from authenticated;
drop policy if exists "profile self read" on public.wms_profiles;
drop policy if exists "profile admin read" on public.wms_profiles;
create policy "profile self or admin read" on public.wms_profiles for select to authenticated using(id=auth.uid() or public.wms_has_role(array['admin_principal','admin','supervisor','auditor']::public.wms_role[]));
do $$ declare t text; begin foreach t in array array['wms_warehouses','wms_locations','wms_products','wms_logistic_units','wms_inventory','wms_receipts','wms_receipt_lines','wms_orders','wms_order_lines','wms_movements','wms_cycle_counts','wms_cycle_count_lines','wms_dispatches','wms_audit_logs'] loop execute format('drop policy if exists %I on public.%I',t||'_staff_read',t); execute format('create policy %I on public.%I for select to authenticated using(public.wms_is_active())',t||'_staff_read',t); end loop; end $$;
create or replace function public.wms_audit(a text,e text,i text,b jsonb default null,n jsonb default null) returns void language plpgsql security definer set search_path=public,auth as $$ begin insert into public.wms_audit_logs(actor_id,action,entity,entity_id,before_data,after_data) values(auth.uid(),a,e,i,b,n); end $$;

create or replace function public.wms_create_product(s text,d text,n numeric default null,g numeric default null,u numeric default null,c text default null) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare x uuid; begin if not wms_has_role(array['admin_principal','admin','supervisor','recepcion','inventario']::wms_role[]) then raise exception 'Permiso insuficiente'; end if; if trim(coalesce(s,''))='' or trim(coalesce(d,''))='' then raise exception 'SKU y descripción obligatorios'; end if; insert into wms_products(sku,description,net_kg_per_unit,gross_kg_per_unit,units_per_package,package_code) values(trim(s),trim(d),n,g,u,c) returning id into x; perform wms_audit('create','product',x::text,null,jsonb_build_object('sku',s,'description',d)); return x; end $$;

create or replace function public.wms_create_location(w uuid,c text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare x uuid; begin if not wms_has_role(array['admin_principal','admin','supervisor','inventario','recepcion']::wms_role[]) then raise exception 'Permiso insuficiente'; end if; if c !~ '^[^-]+-[^-]+-[^-]+$' then raise exception 'Formato requerido Pasillo-Columna-Nivel'; end if; insert into wms_locations(warehouse_id,code) values(w,trim(c)) returning id into x; perform wms_audit('create','location',x::text,null,jsonb_build_object('warehouse_id',w,'code',c)); return x; end $$;

create or replace function public.wms_receive_goods(r text,w uuid,lines jsonb,ref text default null) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare rid uuid; l jsonb; pid uuid; loc uuid; lu uuid; iid uuid; q numeric; lotno text;
begin
 if not wms_has_role(array['admin_principal','admin','supervisor','recepcion']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 if jsonb_typeof(lines)<>'array' or jsonb_array_length(lines)=0 then raise exception 'Recepción sin líneas'; end if;
 insert into wms_receipts(receipt_no,warehouse_id,status,reference,created_by,received_by,received_at) values(trim(r),w,'received',ref,auth.uid(),auth.uid(),now()) returning id into rid;
 for l in select * from jsonb_array_elements(lines) loop
 pid:=(l->>'product_id')::uuid; loc:=(l->>'location_id')::uuid; lu:=nullif(l->>'logistic_unit_id','')::uuid; q:=(l->>'quantity')::numeric; lotno:=trim(l->>'lot');
 if q<=0 or coalesce(lotno,'')='' then raise exception 'Cantidad y lote obligatorios'; end if;
 if not exists(select 1 from wms_locations where id=loc and warehouse_id=w and active) then raise exception 'Ubicación inválida para almacén'; end if;
 insert into wms_receipt_lines(receipt_id,product_id,location_id,logistic_unit_id,lot,quantity,net_kg,gross_kg,manufactured_on,expires_on) values(rid,pid,loc,lu,lotno,q,coalesce((l->>'net_kg')::numeric,0),coalesce((l->>'gross_kg')::numeric,0),nullif(l->>'manufactured_on','')::date,nullif(l->>'expires_on','')::date);
 insert into wms_inventory(product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,package_count,package_code)
 values(pid,w,loc,lu,lotno,q,coalesce((l->>'net_kg')::numeric,0),coalesce((l->>'gross_kg')::numeric,0),current_date,nullif(l->>'manufactured_on','')::date,nullif(l->>'expires_on','')::date,coalesce((l->>'package_count')::numeric,0),l->>'package_code')
 on conflict(product_id,warehouse_id,location_id,logistic_unit_id,lot) do update set total_units=wms_inventory.total_units+excluded.total_units,net_kg=wms_inventory.net_kg+excluded.net_kg,gross_kg=wms_inventory.gross_kg+excluded.gross_kg,updated_at=now() returning id into iid;
 insert into wms_movements(movement_type,inventory_id,product_id,lot,to_warehouse_id,to_location_id,quantity,reference_type,reference_id,performed_by) values('receipt',iid,pid,lotno,w,loc,q,'receipt',rid,auth.uid());
 end loop;
 perform wms_audit('receive','receipt',rid::text,null,jsonb_build_object('receipt_no',r,'lines',jsonb_array_length(lines))); return rid;
end $$;

create or replace function public.wms_transfer_stock(i uuid,tw uuid,tl uuid,q numeric,idem text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare src wms_inventory%rowtype; dst uuid; mid uuid; begin
 if not wms_has_role(array['admin_principal','admin','supervisor','inventario']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 select id into mid from wms_movements where idempotency_key=idem; if mid is not null then return mid; end if;
 select * into src from wms_inventory where id=i for update; if not found or q<=0 or src.total_units-src.reserved_units<q then raise exception 'Stock disponible insuficiente'; end if;
 if not exists(select 1 from wms_locations where id=tl and warehouse_id=tw and active) then raise exception 'Ubicación destino inválida'; end if;
 update wms_inventory set total_units=total_units-q,updated_at=now() where id=i;
 insert into wms_inventory(product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,received_on,manufactured_on,expires_on,info1,info2,package_code)
 values(src.product_id,tw,tl,src.logistic_unit_id,src.lot,q,case when src.total_units=0 then 0 else src.net_kg*q/src.total_units end,case when src.total_units=0 then 0 else src.gross_kg*q/src.total_units end,src.received_on,src.manufactured_on,src.expires_on,src.info1,src.info2,src.package_code)
 on conflict(product_id,warehouse_id,location_id,logistic_unit_id,lot) do update set total_units=wms_inventory.total_units+excluded.total_units,updated_at=now() returning id into dst;
 insert into wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,to_warehouse_id,to_location_id,quantity,idempotency_key,performed_by) values('transfer',dst,src.product_id,src.lot,src.warehouse_id,src.location_id,tw,tl,q,idem,auth.uid()) returning id into mid;
 perform wms_audit('transfer','inventory',i::text,to_jsonb(src),jsonb_build_object('destination_inventory_id',dst,'quantity',q)); return mid;
end $$;

create or replace function public.wms_reserve_stock(no text,cust text,lines jsonb,idem text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare oid uuid; l jsonb; rowx record; remain numeric; takeq numeric; pid uuid; lotx text;
begin if not wms_has_role(array['admin_principal','admin','supervisor','picking']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 select id into oid from wms_orders where idempotency_key=idem; if oid is not null then return oid; end if;
 insert into wms_orders(order_no,customer,status,idempotency_key,created_by) values(no,cust,'reserved',idem,auth.uid()) returning id into oid;
 for l in select * from jsonb_array_elements(lines) loop
 pid:=(l->>'product_id')::uuid; lotx:=nullif(l->>'lot',''); remain:=(l->>'quantity')::numeric; if remain<=0 then raise exception 'Cantidad inválida'; end if;
 insert into wms_order_lines(order_id,product_id,lot,quantity) values(oid,pid,lotx,remain);
 for rowx in select * from wms_inventory where product_id=pid and (lotx is null or lot=lotx) and total_units>reserved_units and (expires_on is null or expires_on>=current_date) order by expires_on nulls last,received_on for update loop
 exit when remain<=0; takeq:=least(remain,rowx.total_units-rowx.reserved_units); update wms_inventory set reserved_units=reserved_units+takeq,updated_at=now() where id=rowx.id; remain:=remain-takeq;
 insert into wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by) values('reservation',rowx.id,pid,rowx.lot,rowx.warehouse_id,rowx.location_id,takeq,'order',oid,auth.uid());
 end loop; if remain>0 then raise exception 'Stock insuficiente para producto %',pid; end if; end loop;
 perform wms_audit('reserve','order',oid::text,null,jsonb_build_object('order_no',no)); return oid; end $$;

create or replace function public.wms_create_cycle_count(no text,w uuid) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare cid uuid; begin if not wms_has_role(array['admin_principal','admin','supervisor','inventario']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 insert into wms_cycle_counts(count_no,warehouse_id,created_by) values(no,w,auth.uid()) returning id into cid;
 insert into wms_cycle_count_lines(count_id,inventory_id,expected_quantity) select cid,id,total_units from wms_inventory where warehouse_id=w and total_units>0;
 perform wms_audit('create','cycle_count',cid::text,null,jsonb_build_object('warehouse_id',w)); return cid; end $$;
create or replace function public.wms_record_count(lineid uuid,counted numeric) returns void language plpgsql security definer set search_path=public,auth as $$
declare cid uuid; begin if not wms_has_role(array['admin_principal','admin','supervisor','inventario']::wms_role[]) then raise exception 'Permiso insuficiente'; end if; if counted<0 then raise exception 'Conteo negativo'; end if;
 update wms_cycle_count_lines set counted_quantity=counted where id=lineid returning count_id into cid; if cid is null then raise exception 'Línea no encontrada'; end if; update wms_cycle_counts set status='counted',counted_by=auth.uid(),completed_at=now() where id=cid and status='open'; end $$;
create or replace function public.wms_post_cycle_count(cid uuid) returns void language plpgsql security definer set search_path=public,auth as $$
declare l record; delta numeric; begin if not wms_has_role(array['admin_principal','admin','supervisor']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 perform 1 from wms_cycle_counts where id=cid and status='counted' for update; if not found then raise exception 'Conteo no completado'; end if;
 if exists(select 1 from wms_cycle_count_lines where count_id=cid and counted_quantity is null) then raise exception 'Faltan líneas por contar'; end if;
 for l in select cl.*,i.product_id,i.lot,i.warehouse_id,i.location_id from wms_cycle_count_lines cl join wms_inventory i on i.id=cl.inventory_id where cl.count_id=cid for update of i loop
 delta:=l.counted_quantity-l.expected_quantity;
 update wms_inventory set total_units=greatest(0,total_units+delta),reserved_units=least(reserved_units,greatest(0,total_units+delta)),updated_at=now() where id=l.inventory_id;
 if delta<>0 then insert into wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by) values('count',l.inventory_id,l.product_id,l.lot,l.warehouse_id,l.location_id,abs(delta),'cycle_count',cid,auth.uid()); end if; end loop;
 update wms_cycle_counts set status='posted' where id=cid; perform wms_audit('post','cycle_count',cid::text,null,jsonb_build_object('status','posted')); end $$;

create or replace function public.wms_dispatch_order(oid uuid,dno text,guide text) returns uuid language plpgsql security definer set search_path=public,auth as $$
declare did uuid; l record; remain numeric; rowx record; takeq numeric; begin
 if not wms_has_role(array['admin_principal','admin','supervisor','picking']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 if exists(select 1 from wms_dispatches where order_id=oid) then raise exception 'Pedido ya despachado'; end if;
 perform 1 from wms_orders where id=oid and status='reserved' for update; if not found then raise exception 'Pedido no reservado'; end if;
 for l in select * from wms_order_lines where order_id=oid loop remain:=l.quantity;
 for rowx in select * from wms_inventory where product_id=l.product_id and (l.lot is null or lot=l.lot) and reserved_units>0 order by expires_on nulls last,received_on for update loop
 exit when remain<=0; takeq:=least(remain,rowx.reserved_units); update wms_inventory set total_units=total_units-takeq,reserved_units=reserved_units-takeq,updated_at=now() where id=rowx.id; remain:=remain-takeq;
 insert into wms_movements(movement_type,inventory_id,product_id,lot,from_warehouse_id,from_location_id,quantity,reference_type,reference_id,performed_by) values('dispatch',rowx.id,rowx.product_id,rowx.lot,rowx.warehouse_id,rowx.location_id,takeq,'order',oid,auth.uid()); end loop;
 if remain>0 then raise exception 'Reserva incompleta; despacho cancelado'; end if; end loop;
 insert into wms_dispatches(dispatch_no,order_id,guide_no,dispatched_by) values(dno,oid,guide,auth.uid()) returning id into did; update wms_orders set status='dispatched',updated_at=now() where id=oid;
 perform wms_audit('dispatch','order',oid::text,null,jsonb_build_object('dispatch_no',dno,'guide_no',guide)); return did; end $$;

create or replace function public.wms_create_logistic_unit(code text,scheme text default 'INTERNAL') returns uuid language plpgsql security definer set search_path=public,auth as $$
declare x uuid; expected int; total int; begin if not wms_has_role(array['admin_principal','admin','supervisor','recepcion','inventario']::wms_role[]) then raise exception 'Permiso insuficiente'; end if;
 if scheme='GS1' then if code !~ '^[0-9]{18}$' then raise exception 'SSCC GS1 requiere 18 dígitos'; end if;
 select sum(substr(code,i,1)::int * case when mod(18-i,2)=0 then 3 else 1 end) into total from generate_series(1,17) i;
 expected:=(10-mod(total,10))%10; if expected<>substr(code,18,1)::int then raise exception 'Dígito de control GS1 inválido'; end if;
 else if code !~ '^INT-[A-Z0-9-]{4,60}$' then raise exception 'Código interno inválido'; end if; end if;
 insert into wms_logistic_units(sscc,sscc_scheme,created_by) values(code,scheme,auth.uid()) returning id into x; perform wms_audit('create','logistic_unit',x::text,null,jsonb_build_object('sscc',code,'scheme',scheme)); return x; end $$;

revoke all on function public.wms_audit(text,text,text,jsonb,jsonb) from public,anon,authenticated;
revoke all on function public.wms_current_role() from public,anon;
revoke all on function public.wms_is_active() from public,anon;
revoke all on function public.wms_has_role(public.wms_role[]) from public,anon;
grant execute on function public.wms_current_role(),public.wms_is_active(),public.wms_has_role(public.wms_role[]) to authenticated;
grant execute on function public.wms_create_product(text,text,numeric,numeric,numeric,text),public.wms_create_location(uuid,text),public.wms_receive_goods(text,uuid,jsonb,text),public.wms_transfer_stock(uuid,uuid,uuid,numeric,text),public.wms_reserve_stock(text,text,jsonb,text),public.wms_create_cycle_count(text,uuid),public.wms_record_count(uuid,numeric),public.wms_post_cycle_count(uuid),public.wms_dispatch_order(uuid,text,text),public.wms_create_logistic_unit(text,text) to authenticated;
revoke insert,update,delete on all tables in schema public from anon,authenticated;
