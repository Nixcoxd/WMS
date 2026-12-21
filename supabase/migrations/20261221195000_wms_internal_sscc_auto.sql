-- Internal non-GS1 SSCC sequence. One fresh logistic-unit identifier is assigned to every received pallet/line.
create sequence if not exists public.wms_sscc_internal_seq start with 1 increment by 1;

create or replace function public.wms_next_internal_sscc()
returns text
language sql
security definer
set search_path=public
as $$
  select 'INT-RAN-' || lpad(nextval('public.wms_sscc_internal_seq')::text, 12, '0');
$$;

revoke all on function public.wms_next_internal_sscc() from public, anon, authenticated;

create or replace function public.wms_receive_goods_role_legacy(
  r text,
  w uuid,
  lines jsonb,
  ref text default null
) returns uuid
language plpgsql
security definer
set search_path=public, auth
as $function$
declare
  rid uuid;
  l jsonb;
  pid uuid;
  loc uuid;
  lu uuid;
  iid uuid;
  q numeric;
  lotno text;
  net numeric;
  gross numeric;
  sscc_code text;
begin
  if not public.wms_has_role(array['admin_principal','admin','supervisor','recepcion']::public.wms_role[]) then
    raise exception 'Permiso insuficiente';
  end if;
  if jsonb_typeof(lines) <> 'array' or jsonb_array_length(lines) = 0 then
    raise exception 'Recepción sin líneas';
  end if;

  insert into public.wms_receipts(receipt_no,warehouse_id,status,reference,created_by,received_by,received_at)
  values(trim(r),w,'received',ref,auth.uid(),auth.uid(),now())
  returning id into rid;

  for l in select * from jsonb_array_elements(lines) loop
    pid := (l->>'product_id')::uuid;
    loc := (l->>'location_id')::uuid;
    lu := nullif(l->>'logistic_unit_id','')::uuid;
    q := (l->>'quantity')::numeric;
    lotno := trim(l->>'lot');
    net := coalesce(nullif(l->>'net_kg','')::numeric,0);
    gross := coalesce(nullif(l->>'gross_kg','')::numeric,0);

    if q <= 0 or coalesce(lotno,'') = '' then
      raise exception 'Cantidad y lote obligatorios';
    end if;
    if not exists(select 1 from public.wms_products where id=pid and active) then
      raise exception 'Artículo inexistente o inactivo';
    end if;
    if not exists(select 1 from public.wms_locations where id=loc and warehouse_id=w and active) then
      raise exception 'Ubicación inválida para almacén';
    end if;

    -- A receipt line without a pallet identifier always gets a fresh internal SSCC.
    if lu is null then
      sscc_code := public.wms_next_internal_sscc();
      lu := public.wms_create_logistic_unit_role_legacy(sscc_code,'INTERNAL');
    elsif not exists(select 1 from public.wms_logistic_units where id=lu and status='open') then
      raise exception 'La unidad logística indicada no existe o no está abierta';
    end if;

    insert into public.wms_receipt_lines(
      receipt_id,product_id,location_id,logistic_unit_id,lot,quantity,net_kg,gross_kg,manufactured_on,expires_on
    ) values (
      rid,pid,loc,lu,lotno,q,net,gross,
      nullif(l->>'manufactured_on','')::date,
      nullif(l->>'expires_on','')::date
    );

    insert into public.wms_inventory(
      product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,
      received_on,manufactured_on,expires_on,package_count,package_code,info1,info2
    ) values (
      pid,w,loc,lu,lotno,q,net,gross,current_date,
      nullif(l->>'manufactured_on','')::date,
      nullif(l->>'expires_on','')::date,
      coalesce(nullif(l->>'package_count','')::numeric,0),
      nullif(l->>'package_code',''),
      nullif(l->>'info1',''),
      nullif(l->>'info2','')
    )
    on conflict(product_id,warehouse_id,location_id,logistic_unit_id,lot)
    do update set
      total_units=public.wms_inventory.total_units+excluded.total_units,
      net_kg=public.wms_inventory.net_kg+excluded.net_kg,
      gross_kg=public.wms_inventory.gross_kg+excluded.gross_kg,
      package_count=public.wms_inventory.package_count+excluded.package_count,
      updated_at=now()
    returning id into iid;

    insert into public.wms_movements(
      movement_type,inventory_id,product_id,lot,to_warehouse_id,to_location_id,quantity,
      reference_type,reference_id,performed_by
    ) values ('receipt',iid,pid,lotno,w,loc,q,'receipt',rid,auth.uid());
  end loop;

  perform public.wms_audit(
    'receive','receipt',rid::text,null,
    jsonb_build_object('receipt_no',r,'lines',jsonb_array_length(lines),'sscc_policy','new internal SSCC per pallet/line')
  );
  return rid;
end
$function$;
