alter table public.wms_products
  add column if not exists barcode text;

create unique index if not exists wms_products_barcode_uidx
  on public.wms_products (barcode)
  where barcode is not null and barcode <> '';

comment on column public.wms_products.barcode is
  'Exact scanned product barcode payload (EAN/UPC/Code 128); stored as text to preserve leading zeroes.';
