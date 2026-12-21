drop policy if exists wms_products_permission_read on public.wms_products;
create policy wms_products_permission_read on public.wms_products for select to authenticated using (
 public.wms_has_permission('products.view')
 or public.wms_has_permission('products.create')
 or public.wms_has_permission('orders.create')
 or public.wms_has_permission('receipts.create')
 or public.wms_has_permission('picking.prepare')
);