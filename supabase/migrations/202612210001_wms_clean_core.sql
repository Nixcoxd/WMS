-- WMS Ranchillo clean foundation. Apply only to the dedicated WMS Supabase project.
begin;
create extension if not exists pgcrypto;
create schema if not exists private;

create table if not exists public.wms_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wms_warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create table if not exists public.wms_warehouse_memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  warehouse_id uuid not null references public.wms_warehouses(id) on delete cascade,
  role text not null check (role in ('ADMIN','SUPERVISOR','OPERATOR','VIEWER')),
  created_at timestamptz not null default now(),
  primary key(user_id, warehouse_id)
);
create table if not exists public.wms_locations (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  code text not null,
  aisle text,
  column_no text,
  level_no text,
  location_type text not null default 'STORAGE' check(location_type in ('RECEIVING','STORAGE','PICKING','STAGING','DISPATCH','QUARANTINE')),
  active boolean not null default true,
  unique(warehouse_id, code)
);
create table if not exists public.wms_items (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique,
  description text not null,
  base_uom text not null default 'UN',
  barcode text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.wms_lots (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.wms_items(id),
  lot_code text not null,
  production_date date,
  expiry_date date,
  created_at timestamptz not null default now(),
  unique(item_id, lot_code)
);
create table if not exists public.wms_handling_units (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  sscc text not null,
  parent_id uuid references public.wms_handling_units(id),
  status text not null default 'OPEN' check(status in ('OPEN','STORED','ALLOCATED','PICKED','DISPATCHED','BLOCKED')),
  created_at timestamptz not null default now(),
  unique(sscc)
);
create table if not exists public.wms_stock (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  location_id uuid not null references public.wms_locations(id),
  item_id uuid not null references public.wms_items(id),
  lot_id uuid references public.wms_lots(id),
  handling_unit_id uuid references public.wms_handling_units(id),
  quantity numeric(18,3) not null check(quantity >= 0),
  reserved_quantity numeric(18,3) not null default 0 check(reserved_quantity >= 0 and reserved_quantity <= quantity),
  updated_at timestamptz not null default now(),
  unique(warehouse_id, location_id, item_id, lot_id, handling_unit_id)
);
create table if not exists public.wms_receipts (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  reference text not null,
  supplier text,
  status text not null default 'DRAFT' check(status in ('DRAFT','RECEIVING','QC','PUTAWAY','CLOSED','CANCELLED')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(warehouse_id, reference)
);
create table if not exists public.wms_orders (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  reference text not null,
  customer text,
  status text not null default 'DRAFT' check(status in ('DRAFT','RELEASED','ALLOCATED','PICKING','PACKED','DISPATCHED','CANCELLED')),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique(warehouse_id, reference)
);
create table if not exists public.wms_order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.wms_orders(id) on delete cascade,
  item_id uuid not null references public.wms_items(id),
  requested_quantity numeric(18,3) not null check(requested_quantity > 0),
  allocated_quantity numeric(18,3) not null default 0 check(allocated_quantity >= 0)
);
create table if not exists public.wms_movements (
  id uuid primary key default gen_random_uuid(),
  warehouse_id uuid not null references public.wms_warehouses(id),
  movement_type text not null check(movement_type in ('RECEIPT','PUTAWAY','TRANSFER','ADJUSTMENT','RESERVATION','PICK','DISPATCH','COUNT')),
  reference text not null,
  idempotency_key text not null unique,
  payload jsonb not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create table if not exists public.wms_audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references auth.users(id),
  warehouse_id uuid references public.wms_warehouses(id),
  entity_table text not null,
  entity_id text not null,
  action text not null,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index if not exists wms_stock_lookup_idx on public.wms_stock(warehouse_id,item_id,location_id);
create index if not exists wms_lots_expiry_idx on public.wms_lots(expiry_date);
create index if not exists wms_movements_warehouse_created_idx on public.wms_movements(warehouse_id,created_at desc);
create index if not exists wms_audit_created_idx on public.wms_audit_log(created_at desc);

create or replace function private.wms_has_access(target_warehouse uuid, allowed_roles text[] default array['ADMIN','SUPERVISOR','OPERATOR','VIEWER'])
returns boolean language sql stable security definer set search_path = pg_catalog, public
as $$
 select exists(select 1 from public.wms_warehouse_memberships m
 where m.user_id = auth.uid() and m.warehouse_id = target_warehouse and m.role = any(allowed_roles))
$$;
revoke all on function private.wms_has_access(uuid,text[]) from public;
grant usage on schema private to authenticated;
grant execute on function private.wms_has_access(uuid,text[]) to authenticated;

alter table public.wms_profiles enable row level security;
alter table public.wms_warehouses enable row level security;
alter table public.wms_warehouse_memberships enable row level security;
alter table public.wms_locations enable row level security;
alter table public.wms_items enable row level security;
alter table public.wms_lots enable row level security;
alter table public.wms_handling_units enable row level security;
alter table public.wms_stock enable row level security;
alter table public.wms_receipts enable row level security;
alter table public.wms_orders enable row level security;
alter table public.wms_order_lines enable row level security;
alter table public.wms_movements enable row level security;
alter table public.wms_audit_log enable row level security;

create policy wms_profile_self on public.wms_profiles for select to authenticated using(user_id = auth.uid());
create policy wms_memberships_self on public.wms_warehouse_memberships for select to authenticated using(user_id = auth.uid());
create policy wms_warehouses_member_read on public.wms_warehouses for select to authenticated using(private.wms_has_access(id));
create policy wms_locations_member_read on public.wms_locations for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_items_member_read on public.wms_items for select to authenticated using(exists(select 1 from public.wms_stock s where s.item_id = id and private.wms_has_access(s.warehouse_id)));
create policy wms_lots_member_read on public.wms_lots for select to authenticated using(exists(select 1 from public.wms_stock s where s.lot_id = id and private.wms_has_access(s.warehouse_id)));
create policy wms_hu_member_read on public.wms_handling_units for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_stock_member_read on public.wms_stock for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_receipts_member_read on public.wms_receipts for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_orders_member_read on public.wms_orders for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_order_lines_member_read on public.wms_order_lines for select to authenticated using(exists(select 1 from public.wms_orders o where o.id = order_id and private.wms_has_access(o.warehouse_id)));
create policy wms_movements_member_read on public.wms_movements for select to authenticated using(private.wms_has_access(warehouse_id));
create policy wms_audit_member_read on public.wms_audit_log for select to authenticated using(private.wms_has_access(warehouse_id,array['ADMIN','SUPERVISOR']));

-- Client-side writes are intentionally denied. Business mutations must be implemented as audited,
-- transactional database functions with idempotency keys in the next migration.
revoke insert, update, delete on all tables in schema public from anon, authenticated;
grant select on public.wms_profiles,public.wms_warehouses,public.wms_warehouse_memberships,public.wms_locations,public.wms_items,public.wms_lots,public.wms_handling_units,public.wms_stock,public.wms_receipts,public.wms_orders,public.wms_order_lines,public.wms_movements,public.wms_audit_log to authenticated;
commit;
