begin;
create schema if not exists private;

create sequence if not exists public.wms_receipt_no_seq start with 1 increment by 1;

create table if not exists public.wms_suppliers (
  id uuid primary key default gen_random_uuid(),
  rut text not null unique,
  name text not null,
  active boolean not null default true,
  created_by uuid not null references public.wms_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint wms_suppliers_rut_format check (rut ~ '^[0-9]{6,8}-[0-9K]$'),
  constraint wms_suppliers_name_nonempty check (length(trim(name)) > 0)
);

alter table public.wms_receipts
  add column if not exists supplier_id uuid references public.wms_suppliers(id),
  add column if not exists supplier_rut text,
  add column if not exists supplier_name text,
  add column if not exists destination_company text,
  add column if not exists document_type text,
  add column if not exists document_number text,
  add column if not exists lot_code text,
  add column if not exists expected_quantity numeric(18,3) not null default 0,
  add column if not exists counted_quantity numeric(18,3) not null default 0,
  add column if not exists has_discrepancy boolean not null default false;

alter table public.wms_receipts
  add constraint wms_receipts_destination_company_check
    check (destination_company is null or destination_company in ('LO_INFANTE','PORVENIR_SPA')),
  add constraint wms_receipts_document_type_check
    check (document_type is null or document_type in ('FACTURA','GUIA_DESPACHO')),
  add constraint wms_receipts_expected_quantity_check check (expected_quantity >= 0),
  add constraint wms_receipts_counted_quantity_check check (counted_quantity >= 0);

create unique index if not exists wms_receipts_lot_code_unique
  on public.wms_receipts(lot_code) where lot_code is not null;
create unique index if not exists wms_receipts_document_unique
  on public.wms_receipts(destination_company, document_type, document_number)
  where document_number is not null and status <> 'cancelled';

create table if not exists public.wms_receipt_lot_counters (
  company_code text primary key check (company_code in ('LO_INFANTE','PORVENIR_SPA')),
  next_number integer not null default 1 check (next_number between 1 and 100000)
);

create table if not exists public.wms_receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.wms_receipts(id) on delete cascade,
  product_id uuid not null references public.wms_products(id),
  expected_quantity numeric(18,3) not null check (expected_quantity > 0),
  net_kg numeric(18,3) not null default 0 check (net_kg >= 0),
  gross_kg numeric(18,3) not null default 0 check (gross_kg >= 0),
  manufactured_on date,
  expires_on date,
  created_at timestamptz not null default now(),
  unique(receipt_id, product_id)
);

create table if not exists public.wms_receipt_pallets (
  id uuid primary key default gen_random_uuid(),
  receipt_item_id uuid not null references public.wms_receipt_items(id) on delete cascade,
  sscc text not null unique,
  logistic_unit_id uuid references public.wms_logistic_units(id),
  location_id uuid not null references public.wms_locations(id),
  expected_quantity numeric(18,3) not null check (expected_quantity > 0),
  counted_quantity numeric(18,3) not null default 0 check (counted_quantity >= 0),
  net_kg numeric(18,3) not null default 0 check (net_kg >= 0),
  gross_kg numeric(18,3) not null default 0 check (gross_kg >= 0),
  status text not null default 'pending' check (status in ('pending','verified','shortage','missing')),
  created_at timestamptz not null default now()
);

create index if not exists wms_receipt_items_receipt_idx on public.wms_receipt_items(receipt_id);
create index if not exists wms_receipt_pallets_item_idx on public.wms_receipt_pallets(receipt_item_id);

alter table public.wms_suppliers enable row level security;
alter table public.wms_receipt_items enable row level security;
alter table public.wms_receipt_pallets enable row level security;

drop policy if exists wms_suppliers_receipt_read on public.wms_suppliers;
create policy wms_suppliers_receipt_read on public.wms_suppliers
  for select to authenticated
  using (public.wms_has_permission('receipts.view') or public.wms_has_permission('receipts.create'));

drop policy if exists wms_receipt_items_permission_read on public.wms_receipt_items;
create policy wms_receipt_items_permission_read on public.wms_receipt_items
  for select to authenticated
  using (public.wms_has_permission('receipts.view') or public.wms_has_permission('receipts.create'));

drop policy if exists wms_receipt_pallets_permission_read on public.wms_receipt_pallets;
create policy wms_receipt_pallets_permission_read on public.wms_receipt_pallets
  for select to authenticated
  using (public.wms_has_permission('receipts.view') or public.wms_has_permission('receipts.create'));

grant select on public.wms_suppliers, public.wms_receipt_items, public.wms_receipt_pallets to authenticated;

create or replace function private.wms_normalize_chilean_rut(p_rut text)
returns text
language plpgsql
immutable
set search_path = pg_catalog
as $function$
declare
  v_raw text := upper(regexp_replace(coalesce(p_rut,''), '[^0-9K]', '', 'g'));
  v_body text;
  v_dv text;
  v_sum integer := 0;
  v_weight integer := 2;
  v_i integer;
  v_calc integer;
  v_expected text;
begin
  if length(v_raw) < 7 or length(v_raw) > 9 then
    raise exception 'RUT_PROVEEDOR_INVALIDO';
  end if;
  v_body := left(v_raw, length(v_raw)-1);
  v_dv := right(v_raw,1);
  if v_body !~ '^[0-9]+$' then raise exception 'RUT_PROVEEDOR_INVALIDO'; end if;
  for v_i in reverse length(v_body)..1 loop
    v_sum := v_sum + substring(v_body from v_i for 1)::integer * v_weight;
    v_weight := case when v_weight = 7 then 2 else v_weight + 1 end;
  end loop;
  v_calc := 11 - mod(v_sum,11);
  v_expected := case when v_calc = 11 then '0' when v_calc = 10 then 'K' else v_calc::text end;
  if v_dv <> v_expected then raise exception 'RUT_PROVEEDOR_INVALIDO'; end if;
  return v_body || '-' || v_dv;
end;
$function$;

create or replace function public.wms_create_receipt_order(
  p_supplier_rut text,
  p_supplier_name text,
  p_destination_company text,
  p_document_type text,
  p_document_number text,
  p_warehouse_id uuid,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_user uuid := auth.uid();
  v_rut text;
  v_name text := trim(coalesce(p_supplier_name,''));
  v_supplier_id uuid;
  v_prefix text;
  v_lot_number integer;
  v_lot text;
  v_receipt_no text;
  v_receipt_id uuid;
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.wms_has_permission('receipts.create') then raise exception 'PERMISO_RECEPCION_INSUFICIENTE'; end if;
  if p_destination_company not in ('LO_INFANTE','PORVENIR_SPA') then raise exception 'EMPRESA_DESTINO_INVALIDA'; end if;
  if p_document_type not in ('FACTURA','GUIA_DESPACHO') then raise exception 'TIPO_DOCUMENTO_INVALIDO'; end if;
  if length(trim(coalesce(p_document_number,''))) = 0 then raise exception 'NUMERO_DOCUMENTO_OBLIGATORIO'; end if;
  if length(v_name) < 2 then raise exception 'NOMBRE_PROVEEDOR_OBLIGATORIO'; end if;
  if not exists(select 1 from public.wms_warehouses where id=p_warehouse_id and active) then raise exception 'ALMACEN_INVALIDO'; end if;

  v_rut := private.wms_normalize_chilean_rut(p_supplier_rut);

  insert into public.wms_suppliers(rut,name,created_by)
  values(v_rut,v_name,v_user)
  on conflict(rut) do update set name=excluded.name,active=true,updated_at=now()
  returning id into v_supplier_id;

  if exists (
    select 1 from public.wms_receipts
    where destination_company=p_destination_company
      and document_type=p_document_type
      and document_number=trim(p_document_number)
      and status <> 'cancelled'
  ) then raise exception 'DOCUMENTO_YA_REGISTRADO_EN_EMPRESA'; end if;

  v_prefix := case p_destination_company when 'LO_INFANTE' then 'ML' else 'M' end;
  insert into public.wms_receipt_lot_counters(company_code,next_number)
  values(p_destination_company,1) on conflict(company_code) do nothing;
  select next_number into v_lot_number
  from public.wms_receipt_lot_counters where company_code=p_destination_company for update;

  loop
    if v_lot_number > 99999 then raise exception 'CORRELATIVO_LOTE_AGOTADO'; end if;
    v_lot := v_prefix || lpad(v_lot_number::text,5,'0');
    exit when not exists(select 1 from public.wms_receipts where lot_code=v_lot)
      and not exists(select 1 from public.wms_inventory where lot=v_lot)
      and not exists(select 1 from public.wms_receipt_lines where lot=v_lot);
    v_lot_number := v_lot_number + 1;
  end loop;
  update public.wms_receipt_lot_counters
    set next_number=v_lot_number+1 where company_code=p_destination_company;

  v_receipt_no := 'REC-' || to_char(current_date,'YYYY') || '-' ||
    lpad(nextval('public.wms_receipt_no_seq')::text,6,'0');

  insert into public.wms_receipts(
    receipt_no,warehouse_id,status,reference,notes,created_by,
    supplier_id,supplier_rut,supplier_name,destination_company,
    document_type,document_number,lot_code,expected_quantity,counted_quantity,has_discrepancy
  ) values (
    v_receipt_no,p_warehouse_id,'draft',
    p_document_type || ' ' || trim(p_document_number),nullif(trim(coalesce(p_notes,'')),''),
    v_user,v_supplier_id,v_rut,v_name,p_destination_company,
    p_document_type,trim(p_document_number),v_lot,0,0,false
  ) returning id into v_receipt_id;

  insert into public.wms_audit_logs(actor_id,action,entity,entity_id,after_data)
  values(v_user,'receipt.order_created','receipt',v_receipt_id::text,
    jsonb_build_object('receipt_no',v_receipt_no,'supplier_rut',v_rut,'supplier_name',v_name,
      'destination_company',p_destination_company,'document_type',p_document_type,
      'document_number',trim(p_document_number),'lot_code',v_lot,'warehouse_id',p_warehouse_id));

  return jsonb_build_object('id',v_receipt_id,'receipt_no',v_receipt_no,'lot_code',v_lot,
    'supplier_id',v_supplier_id,'supplier_rut',v_rut,'supplier_name',v_name,
    'destination_company',p_destination_company,'document_type',p_document_type,
    'document_number',trim(p_document_number),'status','draft');
end;
$function$;

create or replace function public.wms_save_receipt_plan(
  p_receipt_id uuid,
  p_lines jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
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
      if not exists(select 1 from public.wms_locations where id=v_location_id and warehouse_id=v_receipt.warehouse_id and active) then raise exception 'UBICACION_NO_VALIDA_PARA_ALMACEN'; end if;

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
$function$;

create or replace function public.wms_confirm_receipt_order(
  p_receipt_id uuid,
  p_counts jsonb
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private, auth
as $function$
declare
  v_user uuid := auth.uid();
  v_receipt public.wms_receipts%rowtype;
  v_pallet public.wms_receipt_pallets%rowtype;
  v_item public.wms_receipt_items%rowtype;
  v_product public.wms_products%rowtype;
  v_count numeric(18,3);
  v_lu_id uuid;
  v_inventory_id uuid;
  v_total_counted numeric(18,3) := 0;
  v_pallet_count integer := 0;
  v_has_discrepancy boolean := false;
  v_expected_item numeric(18,3);
  v_counted_item numeric(18,3);
begin
  if v_user is null then raise exception 'AUTH_REQUIRED'; end if;
  if not (public.wms_has_permission('receipts.create') or public.wms_has_permission('receipts.confirm')) then
    raise exception 'PERMISO_CONFIRMACION_RECEPCION_INSUFICIENTE';
  end if;
  select * into v_receipt from public.wms_receipts where id=p_receipt_id for update;
  if not found or v_receipt.status <> 'draft' then raise exception 'RECEPCION_NO_CONFIRMABLE'; end if;
  if not exists(select 1 from public.wms_receipt_items where receipt_id=p_receipt_id) then raise exception 'RECEPCION_SIN_ARTICULOS'; end if;

  if jsonb_typeof(p_counts) <> 'array' then raise exception 'CONTEOS_INVALIDOS'; end if;
  if jsonb_array_length(p_counts) <> (select count(*) from public.wms_receipt_pallets rp join public.wms_receipt_items ri on ri.id=rp.receipt_item_id where ri.receipt_id=p_receipt_id) then
    raise exception 'FALTAN_CONTEOS_DE_PALLETS';
  end if;

  for v_pallet in
    select rp.* from public.wms_receipt_pallets rp
    join public.wms_receipt_items ri on ri.id=rp.receipt_item_id
    where ri.receipt_id=p_receipt_id for update of rp
  loop
    select nullif(x->>'counted_quantity','')::numeric into v_count
    from jsonb_array_elements(p_counts) x where x->>'pallet_id'=v_pallet.id::text;
    if not found or v_count is null or v_count < 0 then raise exception 'CONTEO_PALLET_FALTANTE_O_INVALIDO'; end if;
    if v_count > v_pallet.expected_quantity then raise exception 'PALLET_SUPERA_CANTIDAD_PLANIFICADA'; end if;
    update public.wms_receipt_pallets
      set counted_quantity=v_count,
          status=case when v_count=expected_quantity then 'verified' when v_count=0 then 'missing' else 'shortage' end
      where id=v_pallet.id;
  end loop;

  for v_item in select * from public.wms_receipt_items where receipt_id=p_receipt_id loop
    select coalesce(sum(expected_quantity),0),coalesce(sum(counted_quantity),0)
      into v_expected_item,v_counted_item
      from public.wms_receipt_pallets where receipt_item_id=v_item.id;
    if abs(v_expected_item-v_item.expected_quantity)>0.001 then raise exception 'PLAN_PALLETS_NO_CUADRA_CON_FACTURA'; end if;
    if v_counted_item>v_item.expected_quantity then raise exception 'TOTAL_ARTICULO_SUPERA_FACTURA'; end if;
    if v_counted_item<v_item.expected_quantity then v_has_discrepancy:=true; end if;
  end loop;

  for v_pallet in
    select rp.* from public.wms_receipt_pallets rp
    join public.wms_receipt_items ri on ri.id=rp.receipt_item_id
    where ri.receipt_id=p_receipt_id order by rp.created_at for update of rp
  loop
    v_pallet_count:=v_pallet_count+1;
    v_total_counted:=v_total_counted+v_pallet.counted_quantity;
    if v_pallet.counted_quantity>0 then
      select * into v_item from public.wms_receipt_items where id=v_pallet.receipt_item_id;
      select * into v_product from public.wms_products where id=v_item.product_id;
      insert into public.wms_logistic_units(sscc,sscc_scheme,status,created_by)
      values(v_pallet.sscc,'INTERNAL','open',v_user) returning id into v_lu_id;

      insert into public.wms_receipt_lines(
        receipt_id,product_id,location_id,logistic_unit_id,lot,quantity,net_kg,gross_kg,manufactured_on,expires_on
      ) values (
        p_receipt_id,v_item.product_id,v_pallet.location_id,v_lu_id,v_receipt.lot_code,
        v_pallet.counted_quantity,v_pallet.net_kg,v_pallet.gross_kg,v_item.manufactured_on,v_item.expires_on
      );

      insert into public.wms_inventory(
        product_id,warehouse_id,location_id,logistic_unit_id,lot,total_units,net_kg,gross_kg,
        received_on,manufactured_on,expires_on,package_code
      ) values (
        v_item.product_id,v_receipt.warehouse_id,v_pallet.location_id,v_lu_id,v_receipt.lot_code,
        v_pallet.counted_quantity,v_pallet.net_kg,v_pallet.gross_kg,current_date,
        v_item.manufactured_on,v_item.expires_on,v_product.package_code
      ) returning id into v_inventory_id;

      insert into public.wms_movements(
        movement_type,inventory_id,product_id,lot,to_warehouse_id,to_location_id,
        quantity,reference_type,reference_id,performed_by
      ) values (
        'receipt',v_inventory_id,v_item.product_id,v_receipt.lot_code,
        v_receipt.warehouse_id,v_pallet.location_id,v_pallet.counted_quantity,
        'receipt',p_receipt_id,v_user
      );

      update public.wms_receipt_pallets set logistic_unit_id=v_lu_id where id=v_pallet.id;
    end if;
  end loop;

  update public.wms_receipts
    set status='received',received_by=v_user,received_at=now(),
        counted_quantity=v_total_counted,has_discrepancy=v_has_discrepancy
    where id=p_receipt_id;

  insert into public.wms_audit_logs(actor_id,action,entity,entity_id,before_data,after_data)
  values(v_user,'receipt.confirmed','receipt',p_receipt_id::text,
    jsonb_build_object('status','draft'),
    jsonb_build_object('receipt_no',v_receipt.receipt_no,'lot_code',v_receipt.lot_code,
      'expected_quantity',v_receipt.expected_quantity,'counted_quantity',v_total_counted,
      'has_discrepancy',v_has_discrepancy,'pallet_count',v_pallet_count));

  return jsonb_build_object('receipt_id',p_receipt_id,'receipt_no',v_receipt.receipt_no,
    'lot_code',v_receipt.lot_code,'expected_quantity',v_receipt.expected_quantity,
    'counted_quantity',v_total_counted,'shortage_quantity',greatest(0,v_receipt.expected_quantity-v_total_counted),
    'has_discrepancy',v_has_discrepancy,'pallet_count',v_pallet_count,'status','received');
end;
$function$;

revoke all on function public.wms_create_receipt_order(text,text,text,text,text,uuid,text) from public, anon;
revoke all on function public.wms_save_receipt_plan(uuid,jsonb) from public, anon;
revoke all on function public.wms_confirm_receipt_order(uuid,jsonb) from public, anon;
grant execute on function public.wms_create_receipt_order(text,text,text,text,text,uuid,text) to authenticated;
grant execute on function public.wms_save_receipt_plan(uuid,jsonb) to authenticated;
grant execute on function public.wms_confirm_receipt_order(uuid,jsonb) to authenticated;

commit;
