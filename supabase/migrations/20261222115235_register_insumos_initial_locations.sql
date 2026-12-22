-- Register the initial INSUMOS location master from the supplied inventory sample.
-- Idempotent: existing warehouse/location pairs are preserved.
begin;

alter table public.wms_locations drop constraint if exists wms_locations_code_check;
alter table public.wms_locations add constraint wms_locations_code_check
  check (code = 'A PISO' or code ~ '^[^-]+-[^-]+-[^-]+$');

with target as (
  select id as warehouse_id
  from public.wms_warehouses
  where code = 'INSUMOS' and active = true
), requested(code) as (
  values
    ('17-5-1'),('17-4-1'),('17-1-1'),('17-3-1'),('17-4-2'),
    ('12-1-1'),('13-5-1'),('5-5-1'),('5-4-1'),('3-1-1'),
    ('3-2-1'),('3-3-1'),('12-1-2'),('12-3-1'),('17-6-1'),
    ('17-7-1'),('7-3-1'),('17-8-1'),('17-9-1'),('17-10-1'),
    ('A PISO')
)
insert into public.wms_locations
  (warehouse_id, code, aisle, column_no, level_no, barcode_value, active)
select
  target.warehouse_id,
  requested.code,
  case when requested.code = 'A PISO' then null else split_part(requested.code,'-',1) end,
  case when requested.code = 'A PISO' then null else split_part(requested.code,'-',2) end,
  case when requested.code = 'A PISO' then null else split_part(requested.code,'-',3) end,
  'LOC-INS-' || replace(requested.code, ' ', '-'),
  true
from target cross join requested
on conflict (warehouse_id, code) do nothing;

commit;
