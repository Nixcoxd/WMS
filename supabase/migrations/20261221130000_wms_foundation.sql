-- WMS Ranchillo: foundational relational schema. Empty inventory by design.
create extension if not exists pgcrypto;

create type public.wms_role as enum (
  'admin_principal','admin','supervisor','recepcion','inventario','picking','auditor'
);
create type public.wms_stock_status as enum ('available','reserved','blocked','dispatched');
create type public.wms_receipt_status as enum ('draft','received','cancelled');
create type public.wms_order_status as enum ('draft','reserved','picking','ready','dispatched','cancelled');
create type public.wms_movement_type as enum ('receipt','transfer','adjustment','reservation','release','pick','dispatch','count');

create table public.wms_profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  username text not null unique check (username = upper(username) and username ~ '^[A-Z0-9._-]{3,32}$'),
  display_name text not null,
  role public.wms_role not null default 'auditor',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.wms_warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.wms_warehouses(code,name) values
 ('INSUMOS','INSUMOS'), ('AND_INSUMOS','and insumos')
on conflict (code) do nothing;

create table public.wms_locations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  code text not null,
  aisle text,
  column_no text,
  level_no text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(warehouse_id,code),
  check (code ~ '^[^-]+-[^-]+-[^-]+$')
);

create table public.wms_products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  description text not null,
  net_kg_per_unit numeric(14,3),
  gross_kg_per_unit numeric(14,3),
  units_per_package numeric(14,3),
  package_code text,
  info1 text,
  info2 text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sku <> '')
);

create table public.wms_logistic_units (
  id uuid primary key default gen_random_uuid(),
  sscc text not null unique,
  sscc_parent_id uuid references public.wms_logistic_units(id),
  sscc_scheme text not null default 'INTERNAL',
  status text not null default 'open' check (status in ('open','closed','dispatched')),
  created_by uuid not null references public.wms_profiles(id),
  created_at timestamptz not null default now()
);

create table public.wms_inventory (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.wms_products(id),
  warehouse_id uuid not null references public.wms_warehouses(id),
  location_id uuid not null references public.wms_locations(id),
  logistic_unit_id uuid references public.wms_logistic_units(id),
  lot text not null,
  total_units numeric(14,3) not null default 0 check (total_units >= 0),
  reserved_units numeric(14,3) not null default 0 check (reserved_units >= 0 and reserved_units <= total_units),
  net_kg numeric(14,3) not null default 0 check (net_kg >= 0),
  gross_kg numeric(14,3) not null default 0 check (gross_kg >= 0),
  received_on date,
  manufactured_on date,
  expires_on date,
  info1 text,
  info2 text,
  package_count numeric(14,3) not null default 0,
  package_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_id,warehouse_id,location_id,logistic_unit_id,lot),
  check (expires_on is null or manufactured_on is null or expires_on >= manufactured_on)
);
create index wms_inventory_product_idx on public.wms_inventory(product_id);
create index wms_inventory_lot_idx on public.wms_inventory(lot);
create index wms_inventory_expiry_idx on public.wms_inventory(expires_on) where total_units > 0;

create table public.wms_receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique,
  warehouse_id uuid not null references public.wms_warehouses(id),
  status public.wms_receipt_status not null default 'draft',
  reference text,
  notes text,
  received_by uuid references public.wms_profiles(id),
  received_at timestamptz,
  created_by uuid not null references public.wms_profiles(id),
  created_at timestamptz not null default now()
);
create table public.wms_receipt_lines (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.wms_receipts(id) on delete restrict,
  product_id uuid not null references public.wms_products(id),
  location_id uuid not null references public.wms_locations(id),
  logistic_unit_id uuid references public.wms_logistic_units(id),
  lot text not null,
  quantity numeric(14,3) not null check (quantity > 0),
  net_kg numeric(14,3) not null default 0,
  gross_kg numeric(14,3) not null default 0,
  manufactured_on date,
  expires_on date
);

create table public.wms_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  customer text not null,
  status public.wms_order_status not null default 'draft',
  idempotency_key text unique,
  created_by uuid not null references public.wms_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.wms_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.wms_orders(id) on delete restrict,
  product_id uuid not null references public.wms_products(id),
  lot text,
  quantity numeric(14,3) not null check (quantity > 0),
  picked_quantity numeric(14,3) not null default 0 check (picked_quantity >= 0 and picked_quantity <= quantity)
);

create table public.wms_movements (
  id uuid primary key default gen_random_uuid(),
  movement_no bigint generated always as identity unique,
  movement_type public.wms_movement_type not null,
  inventory_id uuid references public.wms_inventory(id),
  product_id uuid not null references public.wms_products(id),
  lot text not null,
  from_warehouse_id uuid references public.wms_warehouses(id),
  from_location_id uuid references public.wms_locations(id),
  to_warehouse_id uuid references public.wms_warehouses(id),
  to_location_id uuid references public.wms_locations(id),
  quantity numeric(14,3) not null check (quantity > 0),
  reference_type text,
  reference_id uuid,
  idempotency_key text unique,
  notes text,
  performed_by uuid not null references public.wms_profiles(id),
  created_at timestamptz not null default now()
);
create index wms_movements_created_idx on public.wms_movements(created_at desc);
create index wms_movements_product_idx on public.wms_movements(product_id,lot);

create table public.wms_cycle_counts (
  id uuid primary key default gen_random_uuid(),
  count_no text not null unique,
  warehouse_id uuid not null references public.wms_warehouses(id),
  status text not null default 'open' check (status in ('open','counted','posted','cancelled')),
  created_by uuid not null references public.wms_profiles(id),
  counted_by uuid references public.wms_profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create table public.wms_cycle_count_lines (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.wms_cycle_counts(id) on delete restrict,
  inventory_id uuid not null references public.wms_inventory(id),
  expected_quantity numeric(14,3) not null,
  counted_quantity numeric(14,3),
  difference numeric(14,3) generated always as (counted_quantity - expected_quantity) stored
);

create table public.wms_dispatches (
  id uuid primary key default gen_random_uuid(),
  dispatch_no text not null unique,
  order_id uuid not null unique references public.wms_orders(id),
  guide_no text not null unique,
  dispatched_by uuid not null references public.wms_profiles(id),
  dispatched_at timestamptz not null default now()
);

create table public.wms_audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.wms_profiles(id),
  action text not null,
  entity text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  request_id uuid,
  created_at timestamptz not null default now()
);
create index wms_audit_created_idx on public.wms_audit_logs(created_at desc);

-- Authenticated staff can read operational data. Writes are role-scoped in policies;
-- critical stock changes must be performed by server-side transactional RPCs.
alter table public.wms_profiles enable row level security;
alter table public.wms_warehouses enable row level security;
alter table public.wms_locations enable row level security;
alter table public.wms_products enable row level security;
alter table public.wms_logistic_units enable row level security;
alter table public.wms_inventory enable row level security;
alter table public.wms_receipts enable row level security;
alter table public.wms_receipt_lines enable row level security;
alter table public.wms_orders enable row level security;
alter table public.wms_order_lines enable row level security;
alter table public.wms_movements enable row level security;
alter table public.wms_cycle_counts enable row level security;
alter table public.wms_cycle_count_lines enable row level security;
alter table public.wms_dispatches enable row level security;
alter table public.wms_audit_logs enable row level security;

create policy "profile self read" on public.wms_profiles for select to authenticated using (id = (select auth.uid()));
create policy "profile admin read" on public.wms_profiles for select to authenticated using (
 exists(select 1 from public.wms_profiles p where p.id=(select auth.uid()) and p.active and p.role in ('admin_principal','admin','supervisor','auditor'))
);
create policy "profile self update" on public.wms_profiles for update to authenticated using (id=(select auth.uid())) with check (id=(select auth.uid()));

create policy "warehouses staff read" on public.wms_warehouses for select to authenticated using (
 exists(select 1 from public.wms_profiles p where p.id=(select auth.uid()) and p.active)
);
create policy "locations staff read" on public.wms_locations for select to authenticated using (
 exists(select 1 from public.wms_profiles p where p.id=(select auth.uid()) and p.active)
);
create policy "products staff read" on public.wms_products for select to authenticated using (
 exists(select 1 from public.wms_profiles p where p.id=(select auth.uid()) and p.active)
);

do $$
declare t text;
begin
 foreach t in array array['wms_logistic_units','wms_inventory','wms_receipts','wms_receipt_lines','wms_orders','wms_order_lines','wms_movements','wms_cycle_counts','wms_cycle_count_lines','wms_dispatches','wms_audit_logs'] loop
  execute format('create policy %I on public.%I for select to authenticated using (exists(select 1 from public.wms_profiles p where p.id=(select auth.uid()) and p.active))', t||'_staff_read', t);
 end loop;
end $$;

grant usage on schema public to authenticated;
grant select, update on public.wms_profiles to authenticated;
grant select on public.wms_warehouses, public.wms_locations, public.wms_products,
 public.wms_logistic_units, public.wms_inventory, public.wms_receipts, public.wms_receipt_lines,
 public.wms_orders, public.wms_order_lines, public.wms_movements, public.wms_cycle_counts,
 public.wms_cycle_count_lines, public.wms_dispatches, public.wms_audit_logs to authenticated;
revoke all on all tables in schema public from anon;
