-- Restrict the three picking SECURITY DEFINER RPCs that explicitly
-- require auth.uid() and a WMS permission to signed-in users.
-- Keep service_role access for trusted server-side maintenance.
revoke execute on function public.wms_assign_order_picker(uuid, uuid) from public, anon;
grant execute on function public.wms_assign_order_picker(uuid, uuid) to authenticated, service_role;

revoke execute on function public.wms_report_picking_incident(uuid, uuid, uuid, text, text) from public, anon;
grant execute on function public.wms_report_picking_incident(uuid, uuid, uuid, text, text) to authenticated, service_role;

revoke execute on function public.wms_resolve_picking_incident(uuid, text, text) from public, anon;
grant execute on function public.wms_resolve_picking_incident(uuid, text, text) to authenticated, service_role;
