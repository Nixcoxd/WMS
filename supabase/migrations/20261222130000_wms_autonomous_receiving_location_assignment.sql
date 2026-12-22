-- WMS Ranchillo: idempotent physical location master and autonomous receiving allocation.
-- The 16 standard racks have 6 bands x 5 levels; rack 17 has 24 bands x 5 levels.
-- Floor zone 0-0-0 is kept distinct from legacy A PISO.
with generated as (
  select r::text || '-' || b::text || '-' || n::text as code,
         r::text as aisle,b::text as column_no,n::text as level_no
  from generate_series(1,16) as r
  cross join generate_series(1,6) as b
  cross join generate_series(1,5) as n
  union all
  select '17-' || b::text || '-' || n::text,'17',b::text,n::text
  from generate_series(1,24) as b
  cross join generate_series(1,5) as n
  union all
  select '0-0-0','0','0','0'
)
insert into public.wms_locations(warehouse_id,code,aisle,column_no,level_no,active,barcode_value)
select w.id,g.code,g.aisle,g.column_no,g.level_no,true,'LOC-INS-'||g.code
from generated g
join public.wms_warehouses w on w.code='INSUMOS'
on conflict (warehouse_id,code) do nothing;

CREATE OR REPLACE FUNCTION public.wms_save_receipt_plan(p_receipt_id uuid, p_lines jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'auth'
AS $function$
declare
  v_user uuid := auth.uid();
  v_receipt public.wms_receipts%rowtype;
  v_line jsonb;
  v_pallet jsonb;
  v_item_id uuid;
  v_product_id uuid;
  v_expected numeric(18,3);
  v_pallet_expected numeric(18,3);
  v_counted numeric(18,3);
  v_location_id uuid;
  v_sscc text;
  v_pallets jsonb;
  v_expected_total numeric(18,3) := 0;
  v_item_pallet_total numeric(18,3);
  v_pallet_count integer := 0;
  v_used_location_ids uuid[] := array[]::uuid[];
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.wms_has_permission('receipts.create') then raise exception 'PERMISO_RECEPCION_INSUFICIENTE'; end if;
  select * into v_receipt from public.wms_receipts where id=p_receipt_id for update;
  if not found or v_receipt.status <> 'draft' then raise exception 'RECEPCION_NO_EDITABLE'; end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines)=0 then raise exception 'AGREGA_AL_MENOS_UN_ARTICULO'; end if;

  delete from public.wms_receipt_items where receipt_id=p_receipt_id;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_product_id := (v_line->>'product_id')::uuid;
    v_expected := (v_line->>'expected_quantity')::numeric;
    if v_expected is null or v_expected <= 0 then raise exception 'CANTIDAD_FACTURA_INVALIDA'; end if;
    if not exists(select 1 from public.wms_products where id=v_product_id and active) then raise exception 'ARTICULO_NO_EXISTE'; end if;
    if jsonb_typeof(v_line->'pallets') <> 'array' or jsonb_array_length(v_line->'pallets')=0 then raise exception 'CADA_ARTICULO_REQUIERE_PALLETS'; end if;

    insert into public.wms_receipt_items(receipt_id,product_id,expected_quantity,net_kg,gross_kg,manufactured_on,expires_on)
    values(p_receipt_id,v_product_id,v_expected,
      coalesce(nullif(v_line->>'net_kg','')::numeric,0),
      coalesce(nullif(v_line->>'gross_kg','')::numeric,0),
      nullif(v_line->>'manufactured_on','')::date,
      nullif(v_line->>'expires_on','')::date)
    returning id into v_item_id;

    v_item_pallet_total := 0;
    for v_pallet in select value from jsonb_array_elements(v_line->'pallets') loop
      v_pallet_expected := (v_pallet->>'expected_quantity')::numeric;
      v_counted := coalesce(nullif(v_pallet->>'counted_quantity','')::numeric,0);
      v_location_id := (v_pallet->>'location_id')::uuid;
      if v_pallet_expected is null or v_pallet_expected <= 0 then raise exception 'CANTIDAD_PALLET_INVALIDA'; end if;
      if v_counted < 0 then raise exception 'CONTEO_PALLET_INVALIDO'; end if;
      if v_counted > v_pallet_expected then raise exception 'PALLET_SUPERA_CANTIDAD_PLANIFICADA'; end if;
      if v_location_id is null then
        select l.id into v_location_id
        from public.wms_locations l
        where l.warehouse_id=v_receipt.warehouse_id
          and l.active=true
          and l.code <> '0-0-0'
          and l.code <> 'A PISO'
          and not (l.id = any(v_used_location_ids))
          and not exists (
            select 1 from public.wms_inventory i
            where i.location_id=l.id and i.total_units>0
          )
          and not exists (
            select 1
            from public.wms_receipt_pallets rp
            join public.wms_receipt_items ri on ri.id=rp.receipt_item_id
            join public.wms_receipts rr on rr.id=ri.receipt_id
            where rp.location_id=l.id and rr.status='draft' and rr.id<>p_receipt_id
          )
        order by split_part(l.code,'-',1)::integer,
                 split_part(l.code,'-',2)::integer,
                 split_part(l.code,'-',3)::integer
        limit 1 for update skip locked;

        if v_location_id is null then
          select l.id into v_location_id
          from public.wms_locations l
          where l.warehouse_id=v_receipt.warehouse_id
            and l.active=true
            and l.code='0-0-0'
            and not (l.id = any(v_used_location_ids))
            and not exists (
              select 1 from public.wms_inventory i
              where i.location_id=l.id and i.total_units>0
            )
            and not exists (
              select 1
              from public.wms_receipt_pallets rp
              join public.wms_receipt_items ri on ri.id=rp.receipt_item_id
              join public.wms_receipts rr on rr.id=ri.receipt_id
              where rp.location_id=l.id and rr.status='draft' and rr.id<>p_receipt_id
            )
          limit 1 for update skip locked;
        end if;
        if v_location_id is null then
          raise exception 'NO_HAY_UBICACION_LIBRE_PARA_RECEPCION';
        end if;
      elsif not exists(
        select 1 from public.wms_locations
        where id=v_location_id and warehouse_id=v_receipt.warehouse_id and active=true
      ) then
        raise exception 'UBICACION_NO_VALIDA_PARA_ALMACEN';
      end if;

      if v_location_id = any(v_used_location_ids) then
        raise exception 'UBICACION_REPETIDA_EN_PLAN';
      end if;
      v_used_location_ids := array_append(v_used_location_ids,v_location_id);

      v_sscc := public.wms_next_internal_sscc();
      insert into public.wms_receipt_pallets(
        receipt_item_id,sscc,location_id,expected_quantity,counted_quantity,net_kg,gross_kg,status
      ) values (
        v_item_id,v_sscc,v_location_id,v_pallet_expected,v_counted,
        coalesce(nullif(v_pallet->>'net_kg','')::numeric,0),
        coalesce(nullif(v_pallet->>'gross_kg','')::numeric,0),'pending'
      );
      v_item_pallet_total := v_item_pallet_total + v_pallet_expected;
      v_pallet_count := v_pallet_count + 1;
    end loop;
    if abs(v_item_pallet_total-v_expected) > 0.001 then
      raise exception 'LA_SUMATORIA_DE_PALLETS_DEBE_COINCIDIR_CON_CANTIDAD_FACTURA';
    end if;
    v_expected_total := v_expected_total + v_expected;
  end loop;

  update public.wms_receipts set expected_quantity=v_expected_total,counted_quantity=0,has_discrepancy=false
  where id=p_receipt_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id',ri.id,'product_id',ri.product_id,'expected_quantity',ri.expected_quantity,
    'net_kg',ri.net_kg,'gross_kg',ri.gross_kg,'manufactured_on',ri.manufactured_on,'expires_on',ri.expires_on,
    'pallets',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',rp.id,'sscc',rp.sscc,'location_id',rp.location_id,
      'expected_quantity',rp.expected_quantity,'counted_quantity',rp.counted_quantity,
      'net_kg',rp.net_kg,'gross_kg',rp.gross_kg,'status',rp.status
    ) order by rp.created_at), '[]'::jsonb) from public.wms_receipt_pallets rp where rp.receipt_item_id=ri.id)
  ) order by ri.created_at), '[]'::jsonb)
  into v_pallets from public.wms_receipt_items ri where ri.receipt_id=p_receipt_id;

  return jsonb_build_object('receipt_id',p_receipt_id,'expected_quantity',v_expected_total,
    'pallet_count',v_pallet_count,'items',v_pallets);
end;
$function$

