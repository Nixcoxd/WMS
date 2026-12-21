revoke all on function public.wms_current_role() from public,anon,authenticated;
revoke all on function public.wms_has_role(public.wms_role[]) from public,anon,authenticated;
revoke all on function public.wms_is_active() from public,anon,authenticated;
revoke all on function public.wms_require_permission(text) from public,anon,authenticated;
revoke all on function public.wms_reserve_stock(text,text,jsonb,text) from public,anon,authenticated;
create index if not exists wms_orders_warehouse_created_idx on public.wms_orders(warehouse_id,created_at desc);