alter table public.wms_locations add column if not exists barcode_value text;

update public.wms_locations l
set barcode_value = 'LOC-' || upper(regexp_replace(w.code || '-' || l.code, '[^A-Z0-9-]', '-', 'g'))
from public.wms_warehouses w
where w.id=l.warehouse_id and (l.barcode_value is null or btrim(l.barcode_value)='');

create unique index if not exists wms_locations_barcode_value_uidx
on public.wms_locations(barcode_value);

alter table public.wms_locations alter column barcode_value set not null;

create or replace function public.wms_create_location(w uuid,c text)
returns uuid
language plpgsql
security definer
set search_path=public,auth
as $$
declare x uuid; scan_code text; warehouse_code text;
begin
 if not public.wms_has_role(array['admin_principal','admin','supervisor','inventario','recepcion']::public.wms_role[]) then
  raise exception 'Permiso insuficiente';
 end if;
 if c !~ '^[^-]+-[^-]+-[^-]+$' then
  raise exception 'Formato requerido Pasillo-Columna-Nivel';
 end if;
 select code into warehouse_code from public.wms_warehouses where id=w and active;
 if warehouse_code is null then raise exception 'Almacén inexistente o inactivo'; end if;
 scan_code := 'LOC-' || upper(regexp_replace(warehouse_code || '-' || trim(c), '[^A-Z0-9-]', '-', 'g'));
 insert into public.wms_locations(warehouse_id,code,barcode_value)
 values(w,trim(c),scan_code) returning id into x;
 perform public.wms_audit('create','location',x::text,null,jsonb_build_object('warehouse_id',w,'code',c,'barcode_value',scan_code));
 return x;
end $$;

revoke all on function public.wms_create_location(uuid,text) from public,anon;
grant execute on function public.wms_create_location(uuid,text) to authenticated;
