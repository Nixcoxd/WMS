-- PORVENIR SPA: continue the historical lot sequence after M23524.
-- Idempotent: never move the counter backwards; account for lots already present
-- in receipts, inventory, and receipt lines before selecting the next number.
insert into public.wms_receipt_lot_counters(company_code,next_number)
values ('PORVENIR_SPA',23525)
on conflict (company_code) do update
set next_number = greatest(
  public.wms_receipt_lot_counters.next_number,
  23525,
  coalesce((select max(substring(lot_code from 2)::integer)+1
    from public.wms_receipts where lot_code ~ '^M[0-9]{5}$'),1),
  coalesce((select max(substring(lot from 2)::integer)+1
    from public.wms_inventory where lot ~ '^M[0-9]{5}$'),1),
  coalesce((select max(substring(lot from 2)::integer)+1
    from public.wms_receipt_lines where lot ~ '^M[0-9]{5}$'),1)
);
