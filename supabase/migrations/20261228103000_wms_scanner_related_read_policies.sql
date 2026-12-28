-- Keep RLS visibility aligned with the permissions already accepted by the WMS read APIs.
-- Inventory readers must also be able to see the related master records required to resolve a scan.
drop policy if exists wms_inventory_permission_read on public.wms_inventory;
create policy wms_inventory_permission_read
on public.wms_inventory for select to authenticated
using (
  public.wms_has_permission('inventory.view')
  or public.wms_has_permission('picking.view')
  or public.wms_has_permission('picking.prepare')
  or public.wms_has_permission('picking.confirm')
  or public.wms_has_permission('movements.transfer')
);

drop policy if exists wms_products_permission_read on public.wms_products;
create policy wms_products_permission_read
on public.wms_products for select to authenticated
using (
  public.wms_has_permission('inventory.view')
  or public.wms_has_permission('picking.view')
  or public.wms_has_permission('picking.prepare')
  or public.wms_has_permission('picking.confirm')
  or public.wms_has_permission('movements.transfer')
  or public.wms_has_permission('products.view')
  or public.wms_has_permission('products.create')
  or public.wms_has_permission('orders.create')
  or public.wms_has_permission('receipts.create')
);

drop policy if exists wms_locations_permission_read on public.wms_locations;
create policy wms_locations_permission_read
on public.wms_locations for select to authenticated
using (
  public.wms_has_permission('inventory.view')
  or public.wms_has_permission('picking.view')
  or public.wms_has_permission('picking.prepare')
  or public.wms_has_permission('picking.confirm')
  or public.wms_has_permission('movements.transfer')
  or public.wms_has_permission('locations.view')
  or public.wms_has_permission('locations.create')
  or public.wms_has_permission('receipts.create')
);

drop policy if exists wms_warehouses_permission_read on public.wms_warehouses;
create policy wms_warehouses_permission_read
on public.wms_warehouses for select to authenticated
using (
  public.wms_has_permission('inventory.view')
  or public.wms_has_permission('picking.view')
  or public.wms_has_permission('picking.prepare')
  or public.wms_has_permission('picking.confirm')
  or public.wms_has_permission('movements.transfer')
  or public.wms_has_permission('locations.view')
  or public.wms_has_permission('locations.create')
  or public.wms_has_permission('orders.create')
  or public.wms_has_permission('receipts.create')
);

drop policy if exists wms_logistic_units_permission_read on public.wms_logistic_units;
create policy wms_logistic_units_permission_read
on public.wms_logistic_units for select to authenticated
using (
  public.wms_has_permission('inventory.view')
  or public.wms_has_permission('picking.view')
  or public.wms_has_permission('picking.prepare')
  or public.wms_has_permission('picking.confirm')
  or public.wms_has_permission('movements.transfer')
  or public.wms_has_permission('logistic_units.view')
  or public.wms_has_permission('logistic_units.create')
);
