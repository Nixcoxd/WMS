begin;
drop policy if exists wms_receipt_lot_counters_deny_client on public.wms_receipt_lot_counters;
create policy wms_receipt_lot_counters_deny_client on public.wms_receipt_lot_counters
for all to authenticated using (false) with check (false);
commit;