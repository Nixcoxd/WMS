-- WMS Ranchillo: switch the existing internal SSCC generator to the confirmed
-- six-digit numeric series. Preserve every existing pallet/logistic-unit SSCC.
-- setval(..., true) makes the next nextval() return 400669 or the next higher
-- value required by the current sequence/database history.
do $$
declare
  v_sequence_last bigint;
  v_existing_max bigint;
  v_seed bigint;
begin
  select last_value into v_sequence_last
  from public.wms_sscc_internal_seq;

  select coalesce(max(code_value), 0)
    into v_existing_max
  from (
    select sscc::bigint as code_value
    from public.wms_logistic_units
    where sscc ~ '^[0-9]+$'
    union all
    select sscc::bigint as code_value
    from public.wms_receipt_pallets
    where sscc ~ '^[0-9]+$'
  ) existing_codes;

  v_seed := greatest(400668, coalesce(v_sequence_last, 0), coalesce(v_existing_max, 0));
  perform setval('public.wms_sscc_internal_seq'::regclass, v_seed, true);
end;
$$;

create or replace function public.wms_next_internal_sscc()
returns text
language plpgsql
security definer
set search_path to 'pg_catalog', 'public'
as $function$
declare
  v_candidate bigint;
  v_sscc text;
begin
  loop
    -- nextval is atomic and non-transactional: concurrent calls get different
    -- values, and values consumed by canceled/rolled-back operations are not reused.
    v_candidate := nextval('public.wms_sscc_internal_seq'::regclass);
    v_sscc := v_candidate::text;

    -- Defensive collision check against both canonical SSCC stores.
    exit when not exists (
      select 1 from public.wms_logistic_units lu where lu.sscc = v_sscc
    ) and not exists (
      select 1 from public.wms_receipt_pallets rp where rp.sscc = v_sscc
    );
  end loop;

  return v_sscc;
end;
$function$;

comment on function public.wms_next_internal_sscc() is
'Allocates a permanent, non-reusable numeric internal SSCC from wms_sscc_internal_seq. Historical floor: 400668; next value: 400669. Unique constraints remain enforced on logistic units and receipt pallets.';
