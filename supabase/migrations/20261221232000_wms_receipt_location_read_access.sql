begin;
drop policy if exists wms_locations_permission_read on public.wms_locations;
create policy wms_locations_permission_read on public.wms_locations
for select to authenticated
using (
  public.wms_has_permission('locations.view')
  or public.wms_has_permission('locations.create')
  or public.wms_has_permission('receipts.create')
);
commit;