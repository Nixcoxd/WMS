begin;
alter table public.wms_receipt_lot_counters enable row level security;
revoke all on table public.wms_receipt_lot_counters from anon,authenticated;
revoke all on function private.wms_normalize_chilean_rut(text) from public,anon,authenticated;
revoke all on sequence public.wms_receipt_no_seq from public,anon,authenticated;
commit;