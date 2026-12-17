-- WMS Ranchillo — esquema base preparado, NO APLICADO.
-- RLS queda cerrado por defecto: sin políticas no hay acceso de cliente.
-- No crear este proyecto dentro de la organización Supabase de Vicetagram.

create extension if not exists pgcrypto;

create table if not exists public.wms_warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code in ('INSUMOS', 'AND_INSUMOS')),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.wms_logistic_units (
  id uuid primary key default gen_random_uuid(),
  internal_code text not null unique check (internal_code like 'WMS-UL-%'),
  identifier_type text not null default 'INTERNAL_WMS' check (identifier_type = 'INTERNAL_WMS'),
  gs1_sscc text null check (gs1_sscc is null),
  status text not null default 'CREATED' check (status in ('CREATED','IN_STOCK','PICKED','DISPATCHED','VOID')),
  created_at timestamptz not null default now(),
  created_by uuid null
);

create table if not exists public.wms_stock_balances (
  id uuid primary key default gen_random_uuid(),
  sku text not null check (length(trim(sku)) > 0),
  description text not null,
  warehouse_code text not null references public.wms_warehouses(code),
  location text not null,
  lot text not null default '',
  logistic_unit_id uuid null references public.wms_logistic_units(id),
  quantity numeric(18,3) not null default 0 check (quantity >= 0),
  reserved numeric(18,3) not null default 0 check (reserved >= 0 and reserved <= quantity),
  expiry_date date null,
  updated_at timestamptz not null default now()
);

-- PostgreSQL UNIQUE treats NULL values as distinct. Use separate partial indexes
-- so balances without a logistic unit cannot be duplicated either.
create unique index if not exists wms_stock_balance_without_unit_uq
  on public.wms_stock_balances (sku, warehouse_code, location, lot)
  where logistic_unit_id is null;
create unique index if not exists wms_stock_balance_with_unit_uq
  on public.wms_stock_balances (sku, warehouse_code, location, lot, logistic_unit_id)
  where logistic_unit_id is not null;

create table if not exists public.wms_logistic_unit_contents (
  id uuid primary key default gen_random_uuid(),
  logistic_unit_id uuid not null references public.wms_logistic_units(id) on delete restrict,
  sku text not null,
  description text not null,
  lot text not null default '',
  quantity numeric(18,3) not null check (quantity > 0),
  unit text not null default 'UN',
  expiry_date date null,
  created_at timestamptz not null default now()
);

create table if not exists public.wms_reservations (
  id uuid primary key default gen_random_uuid(),
  stock_balance_id uuid not null references public.wms_stock_balances(id) on delete restrict,
  reference text not null,
  quantity numeric(18,3) not null check (quantity > 0),
  status text not null default 'ACTIVE' check (status in ('ACTIVE','RELEASED','FULFILLED','CANCELLED')),
  created_at timestamptz not null default now(),
  created_by uuid null
);

create table if not exists public.wms_movements (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null,
  movement_type text not null,
  sku text not null,
  lot text not null default '',
  logistic_unit_id uuid null references public.wms_logistic_units(id),
  from_warehouse text null,
  from_location text null,
  to_warehouse text null,
  to_location text null,
  quantity_delta numeric(18,3) not null,
  balance_before numeric(18,3) not null check (balance_before >= 0),
  balance_after numeric(18,3) not null check (balance_after >= 0),
  actor_id uuid null,
  actor_label text not null default '',
  occurred_at timestamptz not null default now()
);

create table if not exists public.wms_audit_log (
  id bigint generated always as identity primary key,
  operation_id uuid null,
  actor_id uuid null,
  actor_label text not null default '',
  action text not null,
  entity_type text not null,
  entity_id text not null,
  details jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now()
);

create table if not exists public.wms_idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  operation_type text not null,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists wms_stock_sku_lot_idx on public.wms_stock_balances (sku, lot);
create index if not exists wms_stock_warehouse_location_idx on public.wms_stock_balances (warehouse_code, location);
create index if not exists wms_contents_unit_idx on public.wms_logistic_unit_contents (logistic_unit_id);
create index if not exists wms_movements_sku_date_idx on public.wms_movements (sku, occurred_at desc);
create index if not exists wms_audit_entity_date_idx on public.wms_audit_log (entity_type, entity_id, occurred_at desc);

alter table public.wms_warehouses enable row level security;
alter table public.wms_logistic_units enable row level security;
alter table public.wms_stock_balances enable row level security;
alter table public.wms_logistic_unit_contents enable row level security;
alter table public.wms_reservations enable row level security;
alter table public.wms_movements enable row level security;
alter table public.wms_audit_log enable row level security;
alter table public.wms_idempotency_keys enable row level security;

-- Seed is intentionally idempotent. No client policies are created until auth/RBAC is designed.
insert into public.wms_warehouses (code, name) values
  ('INSUMOS', 'INSUMOS'),
  ('AND_INSUMOS', 'and insumos')
on conflict (code) do nothing;


-- Atomic outbound dispatch. Locks the balance row and records movement/audit/idempotency together.
create or replace function public.wms_dispatch_stock(
  p_balance_id uuid,
  p_quantity numeric,
  p_idempotency_key text,
  p_actor_label text default ''
) returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_balance public.wms_stock_balances%rowtype;
  v_operation_id uuid := gen_random_uuid();
  v_before numeric(18,3);
  v_after numeric(18,3);
  v_existing jsonb;
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad debe ser mayor que cero';
  end if;
  if nullif(trim(p_idempotency_key), '') is null then
    raise exception 'Se requiere clave de idempotencia';
  end if;

  insert into public.wms_idempotency_keys(idempotency_key, operation_type, result)
  values (p_idempotency_key, 'DESPACHO', '{}'::jsonb)
  on conflict (idempotency_key) do nothing;

  if not found then
    select result into v_existing
    from public.wms_idempotency_keys
    where idempotency_key = p_idempotency_key;
    return coalesce(v_existing, '{}'::jsonb) || jsonb_build_object('duplicate', true);
  end if;

  select * into v_balance
  from public.wms_stock_balances
  where id = p_balance_id
  for update;

  if not found then
    raise exception 'No existe el saldo de inventario';
  end if;
  if v_balance.quantity - v_balance.reserved < p_quantity then
    raise exception 'Disponible insuficiente para despachar';
  end if;

  v_before := v_balance.quantity;
  v_after := v_before - p_quantity;

  update public.wms_stock_balances
  set quantity = v_after, updated_at = now()
  where id = p_balance_id;

  insert into public.wms_movements(
    operation_id, movement_type, sku, lot, logistic_unit_id,
    from_warehouse, from_location, quantity_delta,
    balance_before, balance_after, actor_label
  ) values (
    v_operation_id, 'DESPACHO', v_balance.sku, v_balance.lot, v_balance.logistic_unit_id,
    v_balance.warehouse_code, v_balance.location, -p_quantity,
    v_before, v_after, coalesce(p_actor_label, '')
  );

  insert into public.wms_audit_log(
    operation_id, actor_label, action, entity_type, entity_id, details
  ) values (
    v_operation_id, coalesce(p_actor_label, ''), 'DESPACHO',
    'STOCK_BALANCE', p_balance_id::text,
    jsonb_build_object('sku', v_balance.sku, 'quantity', p_quantity, 'before', v_before, 'after', v_after)
  );

  update public.wms_idempotency_keys
  set result = jsonb_build_object('operation_id', v_operation_id, 'balance', v_after, 'duplicate', false)
  where idempotency_key = p_idempotency_key;

  return jsonb_build_object('operation_id', v_operation_id, 'balance', v_after, 'duplicate', false);
end;
$$;

-- No authenticated/anonymous execution until a dedicated WMS auth/RBAC model is installed.
revoke all on function public.wms_dispatch_stock(uuid, numeric, text, text) from public, anon, authenticated;
