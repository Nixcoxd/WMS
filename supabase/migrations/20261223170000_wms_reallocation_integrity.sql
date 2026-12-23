-- Safe additive reallocation RPC: notes, idempotency lock and pallet split traceability.
-- Existing 5-argument callers remain compatible.
begin;

create or replace function public.wms_transfer_stock_role_legacy(
  i uuid, tw uuid, tl uuid, q numeric, idem text, p_notes text
) returns uuid
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
declare
  src public.wms_inventory%rowtype;
  dst uuid;
  mid uuid;
  netpart numeric;
  grosspart numeric;
  packagepart numeric;
  target_lu uuid;
  single_unit boolean := false;
begin
  if idem is null or length(trim(idem)) < 12 or length(idem) > 128 then
    raise exception 'INVALID_IDEMPOTENCY_KEY';
  end if;
  if q is null or q <= 0 then raise exception 'QUANTITY_MUST_BE_POSITIVE'; end if;

  perform pg_advisory_xact_lock(hashtextextended(idem, 0));
  select id into mid from public.wms_movements where idempotency_key = idem;
  if mid is not null then return mid; end if;

  select * into src from public.wms_inventory where id = i for update;
  if not found then raise exception 'SOURCE_STOCK_NOT_FOUND'; end if;
  if q > src.total_units - src.reserved_units then
    raise exception 'INSUFFICIENT_AVAILABLE_STOCK';
  end if;
  if src.warehouse_id = tw and src.location_id = tl then
    raise exception 'SOURCE_AND_TARGET_ARE_IDENTICAL';
  end if;
  if not exists (
    select 1 from public.wms_locations
    where id = tl and warehouse_id = tw and active
  ) then raise exception 'TARGET_LOCATION_NOT_FOUND'; end if;
  if not exists (
    select 1 from public.wms_warehouses where id = tw and active
  ) then raise exception 'TARGET_WAREHOUSE_NOT_FOUND'; end if;

  netpart := case when src.total_units = 0 then 0 else src.net_kg * q / src.total_units end;
  grosspart := case when src.total_units = 0 then 0 else src.gross_kg * q / src.total_units end;
  packagepart := case when src.total_units = 0 then 0 else src.package_count * q / src.total_units end;

  if src.logistic_unit_id is not null then
    select not exists (
      select 1 from public.wms_inventory other
      where other.logistic_unit_id = src.logistic_unit_id
        and other.id <> src.id
        and other.total_units > 0
    ) into single_unit;
  end if;

  -- Move the whole pallet as one unit only when it contains no other active stock row.
  if src.logistic_unit_id is not null
     and q = src.total_units
     and src.reserved_units = 0
     and single_unit then
    update public.wms_inventory
      set warehouse_id = tw, location_id = tl, updated_at = now()
      where id = i
      returning id into dst;
  else
    update public.wms_inventory
      set total_units = total_units - q,
          net_kg = greatest(0, net_kg - netpart),
          gross_kg = greatest(0, gross_kg - grosspart),
          package_count = greatest(0, package_count - packagepart),
          updated_at = now()
      where id = i;

    if src.logistic_unit_id is not null then
      insert into public.wms_logistic_units(sscc, sscc_parent_id, sscc_scheme, status, created_by)
      values(public.wms_next_internal_sscc(), src.logistic_unit_id, 'INTERNAL', 'open', auth.uid())
      returning id into target_lu;
    end if;

    if target_lu is null then
      insert into public.wms_inventory(
        product_id, warehouse_id, location_id, logistic_unit_id, lot,
        total_units, reserved_units, net_kg, gross_kg, received_on,
        manufactured_on, expires_on, info1, info2, package_count, package_code
      ) values (
        src.product_id, tw, tl, null, src.lot,
        q, 0, netpart, grosspart, src.received_on,
        src.manufactured_on, src.expires_on, src.info1, src.info2, packagepart, src.package_code
      )
      on conflict (product_id, warehouse_id, location_id, lot) where logistic_unit_id is null
      do update set
        total_units = public.wms_inventory.total_units + excluded.total_units,
        net_kg = public.wms_inventory.net_kg + excluded.net_kg,
        gross_kg = public.wms_inventory.gross_kg + excluded.gross_kg,
        package_count = public.wms_inventory.package_count + excluded.package_count,
        updated_at = now()
      returning id into dst;
    else
      insert into public.wms_inventory(
        product_id, warehouse_id, location_id, logistic_unit_id, lot,
        total_units, reserved_units, net_kg, gross_kg, received_on,
        manufactured_on, expires_on, info1, info2, package_count, package_code
      ) values (
        src.product_id, tw, tl, target_lu, src.lot,
        q, 0, netpart, grosspart, src.received_on,
        src.manufactured_on, src.expires_on, src.info1, src.info2, packagepart, src.package_code
      ) returning id into dst;
    end if;
  end if;

  insert into public.wms_movements(
    movement_type, inventory_id, product_id, lot,
    from_warehouse_id, from_location_id, to_warehouse_id, to_location_id,
    quantity, idempotency_key, notes, performed_by
  ) values (
    'transfer', dst, src.product_id, src.lot,
    src.warehouse_id, src.location_id, tw, tl,
    q, idem, nullif(left(trim(coalesce(p_notes, '')), 500), ''), auth.uid()
  ) returning id into mid;

  perform public.wms_audit(
    'transfer', 'inventory', i::text, to_jsonb(src),
    jsonb_build_object(
      'destination_inventory_id', dst,
      'quantity', q,
      'source_logistic_unit_id', src.logistic_unit_id,
      'destination_logistic_unit_id', target_lu,
      'notes', nullif(left(trim(coalesce(p_notes, '')), 500), '')
    )
  );
  return mid;
end
$function$;

create or replace function public.wms_transfer_stock(
  i uuid, tw uuid, tl uuid, q numeric, idem text
) returns uuid
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
begin
  perform public.wms_require_permission('movements.transfer');
  return public.wms_transfer_stock_role_legacy(i, tw, tl, q, idem, null);
end
$function$;

create or replace function public.wms_transfer_stock(
  i uuid, tw uuid, tl uuid, q numeric, idem text, p_notes text
) returns uuid
language plpgsql
security definer
set search_path to 'public', 'auth'
as $function$
begin
  perform public.wms_require_permission('movements.transfer');
  return public.wms_transfer_stock_role_legacy(i, tw, tl, q, idem, p_notes);
end
$function$;

revoke all on function public.wms_transfer_stock_role_legacy(uuid,uuid,uuid,numeric,text,text) from public, anon, authenticated;
revoke all on function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text,text) from public, anon;
grant execute on function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text) to authenticated;
grant execute on function public.wms_transfer_stock(uuid,uuid,uuid,numeric,text,text) to authenticated;

commit;
