alter table public.wms_profiles add column if not exists permissions jsonb not null default '{}'::jsonb;
alter table public.wms_profiles drop constraint if exists wms_profiles_permissions_object;
alter table public.wms_profiles add constraint wms_profiles_permissions_object check (jsonb_typeof(permissions) = 'object');

create or replace function public.wms_has_permission(permission_key text)
returns boolean language sql stable security definer set search_path to 'public','auth'
as $$
  select coalesce((select p.active and (p.role = 'admin_principal'::public.wms_role or coalesce(p.permissions ->> permission_key,'false')='true') from public.wms_profiles p where p.id=auth.uid()),false)
$$;
create or replace function public.wms_require_permission(permission_key text)
returns void language plpgsql stable security definer set search_path to 'public','auth'
as $$ begin if not public.wms_has_permission(permission_key) then raise exception 'Permiso insuficiente: %',permission_key using errcode='42501'; end if; end $$;

do $$
declare t text; p record;
begin
 for t in select unnest(array['wms_inventory','wms_products','wms_warehouses','wms_locations','wms_receipts','wms_receipt_lines','wms_movements','wms_cycle_counts','wms_cycle_count_lines','wms_orders','wms_order_lines','wms_dispatches','wms_logistic_units','wms_audit_logs','wms_profiles']) loop
  for p in select policyname from pg_policies where schemaname='public' and tablename=t and cmd='SELECT' loop
   execute format('drop policy if exists %I on public.%I',p.policyname,t);
  end loop;
 end loop;
end $$;

create policy wms_inventory_permission_read on public.wms_inventory for select to authenticated using (public.wms_has_permission('inventory.view'));
create policy wms_products_permission_read on public.wms_products for select to authenticated using (public.wms_has_permission('products.view') or public.wms_has_permission('products.create'));
create policy wms_warehouses_permission_read on public.wms_warehouses for select to authenticated using (public.wms_has_permission('locations.view') or public.wms_has_permission('locations.create'));
create policy wms_locations_permission_read on public.wms_locations for select to authenticated using (public.wms_has_permission('locations.view') or public.wms_has_permission('locations.create'));
create policy wms_receipts_permission_read on public.wms_receipts for select to authenticated using (public.wms_has_permission('receipts.view') or public.wms_has_permission('receipts.create'));
create policy wms_receipt_lines_permission_read on public.wms_receipt_lines for select to authenticated using (public.wms_has_permission('receipts.view') or public.wms_has_permission('receipts.create'));
create policy wms_movements_permission_read on public.wms_movements for select to authenticated using (public.wms_has_permission('movements.view') or public.wms_has_permission('movements.transfer'));
create policy wms_cycle_counts_permission_read on public.wms_cycle_counts for select to authenticated using (public.wms_has_permission('counts.view') or public.wms_has_permission('counts.create'));
create policy wms_cycle_count_lines_permission_read on public.wms_cycle_count_lines for select to authenticated using (public.wms_has_permission('counts.view') or public.wms_has_permission('counts.record'));
create policy wms_orders_permission_read on public.wms_orders for select to authenticated using (public.wms_has_permission('orders.view') or public.wms_has_permission('orders.create'));
create policy wms_order_lines_permission_read on public.wms_order_lines for select to authenticated using (public.wms_has_permission('orders.view') or public.wms_has_permission('orders.create'));
create policy wms_dispatches_permission_read on public.wms_dispatches for select to authenticated using (public.wms_has_permission('dispatches.view') or public.wms_has_permission('dispatches.confirm'));
create policy wms_logistic_units_permission_read on public.wms_logistic_units for select to authenticated using (public.wms_has_permission('logistic_units.view') or public.wms_has_permission('logistic_units.create'));
create policy wms_audit_logs_permission_read on public.wms_audit_logs for select to authenticated using (public.wms_has_permission('audit.view'));
create policy wms_profiles_self_read on public.wms_profiles for select to authenticated using (id=(select auth.uid()) or public.wms_has_permission('users.manage'));

alter function public.wms_create_product(text,text,numeric,numeric,numeric,text) rename to wms_create_product_role_legacy;
alter function public.wms_create_location(uuid,text) rename to wms_create_location_role_legacy;
alter function public.wms_receive_goods(text,uuid,jsonb,text) rename to wms_receive_goods_role_legacy;
alter function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text) rename to wms_transfer_stock_role_legacy;
alter function public.wms_reserve_stock(text,text,jsonb,text) rename to wms_reserve_stock_role_legacy;
alter function public.wms_create_cycle_count(text,uuid) rename to wms_create_cycle_count_role_legacy;
alter function public.wms_record_count(uuid,numeric) rename to wms_record_count_role_legacy;
alter function public.wms_post_cycle_count(uuid) rename to wms_post_cycle_count_role_legacy;
alter function public.wms_dispatch_order(uuid,text,text) rename to wms_dispatch_order_role_legacy;
alter function public.wms_create_logistic_unit(text,text) rename to wms_create_logistic_unit_role_legacy;

create function public.wms_create_product(s text,d text,n numeric default null,g numeric default null,u numeric default null,c text default null) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('products.create'); return public.wms_create_product_role_legacy(s,d,n,g,u,c); end $$;
create function public.wms_create_location(w uuid,c text) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('locations.create'); return public.wms_create_location_role_legacy(w,c); end $$;
create function public.wms_receive_goods(r text,w uuid,lines jsonb,ref text default null) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('receipts.create'); return public.wms_receive_goods_role_legacy(r,w,lines,ref); end $$;
create function public.wms_transfer_stock(i uuid,tw uuid,tl uuid,q numeric,idem text) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('movements.transfer'); return public.wms_transfer_stock_role_legacy(i,tw,tl,q,idem); end $$;
create function public.wms_reserve_stock(no text,cust text,lines jsonb,idem text) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('orders.create'); return public.wms_reserve_stock_role_legacy(no,cust,lines,idem); end $$;
create function public.wms_create_cycle_count(no text,w uuid) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('counts.create'); return public.wms_create_cycle_count_role_legacy(no,w); end $$;
create function public.wms_record_count(lineid uuid,counted numeric) returns void language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('counts.record'); perform public.wms_record_count_role_legacy(lineid,counted); end $$;
create function public.wms_post_cycle_count(cid uuid) returns void language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('counts.post'); perform public.wms_post_cycle_count_role_legacy(cid); end $$;
create function public.wms_dispatch_order(oid uuid,dno text,guide text) returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('dispatches.confirm'); return public.wms_dispatch_order_role_legacy(oid,dno,guide); end $$;
create function public.wms_create_logistic_unit(code text,scheme text default 'INTERNAL') returns uuid language plpgsql security definer set search_path to 'public','auth' as $$ begin perform public.wms_require_permission('logistic_units.create'); return public.wms_create_logistic_unit_role_legacy(code,scheme); end $$;

revoke all on function public.wms_has_permission(text) from public,anon;
revoke all on function public.wms_require_permission(text) from public,anon;
grant execute on function public.wms_has_permission(text) to authenticated;
grant execute on function public.wms_require_permission(text) to authenticated;
revoke all on function public.wms_create_product_role_legacy(text,text,numeric,numeric,numeric,text) from public,anon,authenticated;
revoke all on function public.wms_create_location_role_legacy(uuid,text) from public,anon,authenticated;
revoke all on function public.wms_receive_goods_role_legacy(text,uuid,jsonb,text) from public,anon,authenticated;
revoke all on function public.wms_transfer_stock_role_legacy(uuid,uuid,uuid,numeric,text) from public,anon,authenticated;
revoke all on function public.wms_reserve_stock_role_legacy(text,text,jsonb,text) from public,anon,authenticated;
revoke all on function public.wms_create_cycle_count_role_legacy(text,uuid) from public,anon,authenticated;
revoke all on function public.wms_record_count_role_legacy(uuid,numeric) from public,anon,authenticated;
revoke all on function public.wms_post_cycle_count_role_legacy(uuid) from public,anon,authenticated;
revoke all on function public.wms_dispatch_order_role_legacy(uuid,text,text) from public,anon,authenticated;
revoke all on function public.wms_create_logistic_unit_role_legacy(text,text) from public,anon,authenticated;
grant execute on function public.wms_create_product(text,text,numeric,numeric,numeric,text) to authenticated;
grant execute on function public.wms_create_location(uuid,text) to authenticated;
grant execute on function public.wms_receive_goods(text,uuid,jsonb,text) to authenticated;
grant execute on function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text) to authenticated;
grant execute on function public.wms_reserve_stock(text,text,jsonb,text) to authenticated;
grant execute on function public.wms_create_cycle_count(text,uuid) to authenticated;
grant execute on function public.wms_record_count(uuid,numeric) to authenticated;
grant execute on function public.wms_post_cycle_count(uuid) to authenticated;
grant execute on function public.wms_dispatch_order(uuid,text,text) to authenticated;
grant execute on function public.wms_create_logistic_unit(text,text) to authenticated;
