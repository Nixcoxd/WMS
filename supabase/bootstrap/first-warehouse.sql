-- Ejecutar una sola vez en el proyecto Supabase exclusivo de WMS.
-- Reemplazar el UUID por el ID del primer usuario creado en Supabase Auth.
begin;
do $$
declare
  v_admin uuid := '00000000-0000-0000-0000-000000000000'::uuid;
  v_warehouse uuid;
begin
  if v_admin = '00000000-0000-0000-0000-000000000000'::uuid then
    raise exception 'REPLACE_FIRST_ADMIN_AUTH_UUID';
  end if;
  if not exists(select 1 from auth.users where id=v_admin) then
    raise exception 'FIRST_ADMIN_USER_NOT_FOUND';
  end if;
  insert into public.wms_profiles(user_id,display_name,active)
  values(v_admin,'Administrador WMS',true)
  on conflict(user_id) do update set active=true;
  insert into public.wms_warehouses(code,name,active)
  values('INSUMOS','Almacén de insumos',true)
  on conflict(code) do update set active=true
  returning id into v_warehouse;
  insert into public.wms_warehouse_memberships(user_id,warehouse_id,role)
  values(v_admin,v_warehouse,'ADMIN')
  on conflict(user_id,warehouse_id) do update set role='ADMIN';
end $$;
commit;
