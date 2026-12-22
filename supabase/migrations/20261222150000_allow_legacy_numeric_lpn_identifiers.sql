CREATE OR REPLACE FUNCTION public.wms_create_logistic_unit_role_legacy(code text, scheme text DEFAULT 'INTERNAL'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
declare
  x uuid;
  expected int;
  total int;
begin
  if not wms_has_role(array['admin_principal','admin','supervisor','recepcion','inventario']::wms_role[]) then
    raise exception 'Permiso insuficiente';
  end if;

  if scheme='GS1' then
    if code !~ '^[0-9]{18}$' then raise exception 'SSCC GS1 requiere 18 dígitos'; end if;
    select sum(substr(code,i,1)::int * case when mod(18-i,2)=0 then 3 else 1 end)
      into total from generate_series(1,17) i;
    expected := (10-mod(total,10))%10;
    if expected<>substr(code,18,1)::int then raise exception 'Dígito de control GS1 inválido'; end if;
  elsif scheme='INTERNAL' then
    if code !~ '^INT-[A-Z0-9-]{4,60}$' then raise exception 'Código interno inválido'; end if;
  elsif scheme='LEGACY' then
    if code !~ '^[0-9]{1,32}$' then raise exception 'LPN histórico inválido'; end if;
  else
    raise exception 'Esquema de unidad logística no válido';
  end if;

  insert into public.wms_logistic_units(sscc,sscc_scheme,created_by)
  values(code,scheme,auth.uid())
  returning id into x;

  perform public.wms_audit('create','logistic_unit',x::text,null,jsonb_build_object('sscc',code,'scheme',scheme));
  return x;
end
$function$;