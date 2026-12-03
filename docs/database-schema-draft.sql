-- WMS RANCHILLO — BORRADOR DE ESQUEMA FASE 2. NO APLICADO.
-- Requiere revisión y pruebas aisladas. Sin datos reales ni credenciales.
begin;
create extension if not exists pgcrypto;
create table if not exists public.user_profiles (
 user_id uuid primary key references auth.users(id) on delete restrict,
 display_name text not null, employee_code text unique, is_active boolean not null default true,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.warehouses (
 id uuid primary key default gen_random_uuid(), code text not null unique, name text not null,
 is_active boolean not null default true, created_at timestamptz not null default now(),
 check (code in ('INSUMOS','and insumos'))
);
create table if not exists public.locations (
 id uuid primary key default gen_random_uuid(), warehouse_id uuid not null references public.warehouses(id) on delete restrict,
 aisle integer not null check (aisle > 0), column_no integer not null check (column_no > 0),
 level_no integer not null check (level_no > 0),
 location_code text generated always as (aisle::text || '-' || column_no::text || '-' || level_no::text) stored,
 location_type text not null default 'RACK' check (location_type in ('RACK','DOCK','STAGING','QA','RETURNS')),
 is_active boolean not null default true, unique (warehouse_id,aisle,column_no,level_no), unique (id,warehouse_id)
);
create table if not exists public.role_definitions (
 role_code text primary key check (role_code in ('ADMIN','SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR')),
 description text not null
);
create table if not exists public.user_warehouse_roles (
 user_id uuid not null references public.user_profiles(user_id) on delete restrict,
 warehouse_id uuid not null references public.warehouses(id) on delete restrict,
 role_code text not null references public.role_definitions(role_code) on delete restrict,
 granted_by uuid references public.user_profiles(user_id) on delete restrict,
 granted_at timestamptz not null default now(), primary key(user_id,warehouse_id,role_code)
);
create table if not exists public.products (
 id uuid primary key default gen_random_uuid(), sku text not null unique, description text not null,
 info1 text, info2 text, packaging_code text, created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), check(length(trim(sku))>0), check(length(trim(description))>0)
);
create table if not exists public.lots (
 id uuid primary key default gen_random_uuid(), product_id uuid not null references public.products(id) on delete restrict,
 lot_code text not null, received_on date, produced_on date, expires_on date, created_at timestamptz not null default now(),
 unique(product_id,lot_code), check(expires_on is null or produced_on is null or expires_on>=produced_on)
);
create table if not exists public.license_plates (
 id uuid primary key default gen_random_uuid(), sscc char(18) not null unique check(sscc ~ '^[0-9]{18}$'),
 parent_sscc char(18) references public.license_plates(sscc) on delete restrict,
 status text not null default 'ACTIVE' check(status in ('ACTIVE','CLOSED','SHIPPED','VOID')),
 created_at timestamptz not null default now()
);
create table if not exists public.inventory_balances (
 id uuid primary key default gen_random_uuid(), warehouse_id uuid not null references public.warehouses(id) on delete restrict,
 location_id uuid not null, product_id uuid not null references public.products(id) on delete restrict,
 lot_id uuid not null references public.lots(id) on delete restrict,
 license_plate_id uuid references public.license_plates(id) on delete restrict,
 total_units numeric(18,3) not null default 0 check(total_units>=0),
 reserved_units numeric(18,3) not null default 0 check(reserved_units>=0 and reserved_units<=total_units),
 net_kg numeric(18,3) not null default 0 check(net_kg>=0), gross_kg numeric(18,3) not null default 0 check(gross_kg>=0),
 updated_at timestamptz not null default now(),
 foreign key(location_id,warehouse_id) references public.locations(id,warehouse_id) on delete restrict,
 unique nulls not distinct(warehouse_id,location_id,product_id,lot_id,license_plate_id)
);
create table if not exists public.stock_reservations (
 id uuid primary key default gen_random_uuid(), balance_id uuid not null references public.inventory_balances(id) on delete restrict,
 reference_code text not null, units numeric(18,3) not null check(units>0),
 status text not null default 'ACTIVE' check(status in ('ACTIVE','RELEASED','FULFILLED','CANCELLED')),
 created_by uuid not null references public.user_profiles(user_id) on delete restrict,
 created_at timestamptz not null default now(), closed_at timestamptz
);
create table if not exists public.stock_movements (
 id uuid primary key default gen_random_uuid(),
 movement_type text not null check(movement_type in ('RECEIPT','TRANSFER','PICK','DISPATCH','RETURN','ADJUSTMENT','COUNT','RESERVATION','RELEASE')),
 reference_code text, status text not null default 'POSTED' check(status in ('POSTED','REVERSED')),
 reason text, performed_by uuid not null references public.user_profiles(user_id) on delete restrict,
 occurred_at timestamptz not null default now(), reversed_movement_id uuid references public.stock_movements(id) on delete restrict,
 created_at timestamptz not null default now()
);
create table if not exists public.stock_movement_lines (
 id uuid primary key default gen_random_uuid(), movement_id uuid not null references public.stock_movements(id) on delete restrict,
 balance_id uuid references public.inventory_balances(id) on delete restrict,
 product_id uuid not null references public.products(id) on delete restrict,
 lot_id uuid not null references public.lots(id) on delete restrict,
 license_plate_id uuid references public.license_plates(id) on delete restrict,
 from_warehouse_id uuid references public.warehouses(id) on delete restrict,
 from_location_id uuid references public.locations(id) on delete restrict,
 to_warehouse_id uuid references public.warehouses(id) on delete restrict,
 to_location_id uuid references public.locations(id) on delete restrict,
 units_delta numeric(18,3) not null check(units_delta<>0), net_kg_delta numeric(18,3) not null default 0,
 gross_kg_delta numeric(18,3) not null default 0, created_at timestamptz not null default now()
);
create table if not exists public.audit_events (
 id bigint generated always as identity primary key, actor_user_id uuid references public.user_profiles(user_id) on delete restrict,
 action text not null, entity_table text not null, entity_id text,
 warehouse_id uuid references public.warehouses(id) on delete restrict,
 before_data jsonb, after_data jsonb, reason text, request_id uuid, occurred_at timestamptz not null default now()
);
create index if not exists idx_inventory_product_lot on public.inventory_balances(product_id,lot_id);
create index if not exists idx_inventory_location on public.inventory_balances(warehouse_id,location_id);
create index if not exists idx_lots_expiry on public.lots(expires_on);
create index if not exists idx_movements_time on public.stock_movements(occurred_at desc);
create index if not exists idx_movements_actor on public.stock_movements(performed_by,occurred_at desc);
create index if not exists idx_audit_entity on public.audit_events(entity_table,entity_id,occurred_at desc);
create index if not exists idx_audit_actor on public.audit_events(actor_user_id,occurred_at desc);
insert into public.role_definitions(role_code,description) values
 ('ADMIN','Administración total'),('SUPERVISOR','Supervisión operativa'),
 ('RECEPTION','Recepción'),('WAREHOUSE_OPERATOR','Operación de bodega'),
 ('PICK_DISPATCH','Picking y despacho'),('AUDITOR','Solo lectura y auditoría')
on conflict(role_code) do nothing;
create or replace function public.has_warehouse_role(p_warehouse_id uuid,p_roles text[])
returns boolean language sql stable security definer set search_path=public,auth as $$
 select exists(select 1 from public.user_profiles up join public.user_warehouse_roles uwr on uwr.user_id=up.user_id
 where up.user_id=auth.uid() and up.is_active and uwr.warehouse_id=p_warehouse_id
 and (uwr.role_code='ADMIN' or uwr.role_code=any(p_roles)));
$$;
create or replace function public.reject_audit_mutation()
returns trigger language plpgsql set search_path=public as $$
begin raise exception 'audit_events es inmutable; registre un evento correctivo'; end; $$;
drop trigger if exists audit_events_immutable on public.audit_events;
create trigger audit_events_immutable before update or delete on public.audit_events
for each row execute function public.reject_audit_mutation();
alter table public.user_profiles enable row level security;
alter table public.warehouses enable row level security;
alter table public.locations enable row level security;
alter table public.role_definitions enable row level security;
alter table public.user_warehouse_roles enable row level security;
alter table public.products enable row level security;
alter table public.lots enable row level security;
alter table public.license_plates enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.stock_reservations enable row level security;
alter table public.stock_movements enable row level security;
alter table public.stock_movement_lines enable row level security;
alter table public.audit_events enable row level security;
create policy profiles_self_or_admin_read on public.user_profiles for select using(
 user_id=auth.uid() or exists(select 1 from public.user_warehouse_roles r where r.user_id=auth.uid() and r.role_code='ADMIN'));
create policy warehouses_assigned_read on public.warehouses for select using(
 public.has_warehouse_role(id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']));
create policy locations_assigned_read on public.locations for select using(
 public.has_warehouse_role(warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']));
create policy roles_authenticated_read on public.role_definitions for select using(auth.uid() is not null);
create policy user_roles_self_or_admin_read on public.user_warehouse_roles for select using(
 user_id=auth.uid() or exists(select 1 from public.user_warehouse_roles r where r.user_id=auth.uid() and r.role_code='ADMIN'));
create policy products_assigned_read on public.products for select using(
 exists(select 1 from public.inventory_balances b where b.product_id=id and public.has_warehouse_role(b.warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']))
 or exists(select 1 from public.user_warehouse_roles r where r.user_id=auth.uid() and r.role_code='ADMIN'));
create policy lots_assigned_read on public.lots for select using(
 exists(select 1 from public.inventory_balances b where b.lot_id=id and public.has_warehouse_role(b.warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']))
 or exists(select 1 from public.user_warehouse_roles r where r.user_id=auth.uid() and r.role_code='ADMIN'));
create policy plates_authenticated_read on public.license_plates for select using(auth.uid() is not null);
create policy balances_assigned_read on public.inventory_balances for select using(
 public.has_warehouse_role(warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']));
create policy reservations_assigned_read on public.stock_reservations for select using(
 exists(select 1 from public.inventory_balances b where b.id=balance_id and public.has_warehouse_role(b.warehouse_id,array['SUPERVISOR','PICK_DISPATCH','AUDITOR'])));
create policy movements_assigned_read on public.stock_movements for select using(
 exists(select 1 from public.stock_movement_lines ml where ml.movement_id=id and
 ((ml.from_warehouse_id is not null and public.has_warehouse_role(ml.from_warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']))
 or (ml.to_warehouse_id is not null and public.has_warehouse_role(ml.to_warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR'])))));
create policy movement_lines_assigned_read on public.stock_movement_lines for select using(
 (from_warehouse_id is not null and public.has_warehouse_role(from_warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR']))
 or (to_warehouse_id is not null and public.has_warehouse_role(to_warehouse_id,array['SUPERVISOR','RECEPTION','WAREHOUSE_OPERATOR','PICK_DISPATCH','AUDITOR'])));
create policy audit_supervisor_auditor_read on public.audit_events for select using(
 actor_user_id=auth.uid() or (warehouse_id is not null and public.has_warehouse_role(warehouse_id,array['SUPERVISOR','AUDITOR'])));
-- No se habilitan escrituras directas. Las RPC transaccionales se implementarán y probarán
-- antes de producción, validando actor, rol, almacén, stock, idempotencia y auditoría.
commit;
