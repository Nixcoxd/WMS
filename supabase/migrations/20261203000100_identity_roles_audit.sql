-- WMS Ranchillo — foundation for multi-user identity and immutable audit.
-- Apply ONLY to the dedicated WMS Ranchillo Supabase project after review.
-- This migration intentionally does not modify or import existing inventory.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text not null default '',
  email_snapshot text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.warehouses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.warehouses(code,name) values
 ('INSUMOS','INSUMOS'),
 ('AND_INSUMOS','and insumos')
on conflict (code) do nothing;

create table if not exists public.app_roles (
  code text primary key,
  label text not null
);
insert into public.app_roles(code,label) values
 ('ADMIN','Administrador'),
 ('SUPERVISOR','Supervisor'),
 ('RECEPCION','Recepción'),
 ('OPERADOR_BODEGA','Operador de bodega'),
 ('PICKING_DESPACHO','Picking y despacho'),
 ('CONTROL_CALIDAD','Control de calidad'),
 ('AUDITOR','Auditor')
on conflict (code) do nothing;

create table if not exists public.user_warehouse_roles (
  user_id uuid not null references public.profiles(id) on delete restrict,
  warehouse_id uuid not null references public.warehouses(id) on delete restrict,
  role_code text not null references public.app_roles(code) on delete restrict,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  primary key(user_id,warehouse_id,role_code)
);

create table if not exists public.operations (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  operation_type text not null,
  status text not null check (status in ('PENDING','CONFIRMED','REJECTED','REVERSED')),
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  warehouse_id uuid references public.warehouses(id) on delete restrict,
  reference_document text,
  reason text,
  correlation_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null references public.operations(id) on delete restrict,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  movement_type text not null,
  sku text not null,
  product_description_snapshot text not null default '',
  lot text not null default '',
  sscc text,
  quantity numeric(18,3) not null check (quantity > 0),
  unit text not null default 'UN',
  from_warehouse_id uuid references public.warehouses(id) on delete restrict,
  from_location text,
  to_warehouse_id uuid references public.warehouses(id) on delete restrict,
  to_location text,
  balance_before numeric(18,3),
  balance_after numeric(18,3),
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_events (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid references public.operations(id) on delete restrict,
  actor_user_id uuid not null references public.profiles(id) on delete restrict,
  actor_email_snapshot text not null default '',
  actor_role_snapshot text not null default '',
  warehouse_code_snapshot text not null default '',
  event_type text not null,
  entity_table text not null,
  entity_id uuid,
  before_data jsonb,
  after_data jsonb,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_user_warehouse_roles_active
 on public.user_warehouse_roles(user_id,warehouse_id,role_code) where revoked_at is null;
create index if not exists idx_operations_actor_created
 on public.operations(actor_user_id,created_at desc);
create index if not exists idx_movements_sku_created
 on public.inventory_movements(sku,created_at desc);
create index if not exists idx_movements_operation
 on public.inventory_movements(operation_id);
create index if not exists idx_audit_actor_created
 on public.audit_events(actor_user_id,created_at desc);
create index if not exists idx_audit_operation
 on public.audit_events(operation_id);

create or replace function public.has_warehouse_role(
  p_warehouse_id uuid,
  p_roles text[] default null
) returns boolean
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.user_warehouse_roles uwr
    join public.profiles p on p.id = uwr.user_id and p.is_active
    where uwr.user_id = auth.uid()
      and uwr.warehouse_id = p_warehouse_id
      and uwr.revoked_at is null
      and (p_roles is null or uwr.role_code = any(p_roles))
  );
$$;

-- Avoid recursive RLS evaluation when a policy needs to test ADMIN membership.
-- The function is narrowly scoped to auth.uid() and is executable only by authenticated.
create or replace function public.is_wms_admin()
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
as $
  select exists (
    select 1
    from public.user_warehouse_roles uwr
    join public.profiles p on p.id = uwr.user_id and p.is_active
    where uwr.user_id = auth.uid()
      and uwr.role_code = 'ADMIN'
      and uwr.revoked_at is null
  );
$;

revoke all on function public.is_wms_admin() from public;
grant execute on function public.is_wms_admin() to authenticated;

alter table public.profiles enable row level security;
alter table public.warehouses enable row level security;
alter table public.app_roles enable row level security;
alter table public.user_warehouse_roles enable row level security;
alter table public.operations enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.audit_events enable row level security;

drop policy if exists profiles_read_self_or_admin on public.profiles;
create policy profiles_read_self_or_admin on public.profiles for select to authenticated
using (id = auth.uid() or public.is_wms_admin());

drop policy if exists warehouses_read_assigned on public.warehouses;
create policy warehouses_read_assigned on public.warehouses for select to authenticated
using (exists (
  select 1 from public.user_warehouse_roles uwr
  where uwr.user_id = auth.uid() and uwr.warehouse_id = id and uwr.revoked_at is null
));

drop policy if exists roles_read_authenticated on public.app_roles;
create policy roles_read_authenticated on public.app_roles for select to authenticated using (true);

drop policy if exists assignments_read_self_or_admin on public.user_warehouse_roles;
create policy assignments_read_self_or_admin on public.user_warehouse_roles for select to authenticated
using (user_id = auth.uid() or exists (
  select 1 from public.user_warehouse_roles a
  where a.user_id = auth.uid() and a.role_code = 'ADMIN' and a.revoked_at is null
));

drop policy if exists operations_read_assigned on public.operations;
create policy operations_read_assigned on public.operations for select to authenticated
using (warehouse_id is not null and public.has_warehouse_role(warehouse_id));

drop policy if exists movements_read_assigned on public.inventory_movements;
create policy movements_read_assigned on public.inventory_movements for select to authenticated
using (
  (from_warehouse_id is not null and public.has_warehouse_role(from_warehouse_id))
  or (to_warehouse_id is not null and public.has_warehouse_role(to_warehouse_id))
);

drop policy if exists audit_read_self_or_admin on public.audit_events;
create policy audit_read_self_or_admin on public.audit_events for select to authenticated
using (actor_user_id = auth.uid() or exists (
  select 1 from public.user_warehouse_roles a
  where a.user_id = auth.uid() and a.role_code = 'ADMIN' and a.revoked_at is null
));

-- No direct writes are granted to authenticated users. Writes must go through
-- reviewed transactional RPCs that derive actor identity from auth.uid().
revoke insert, update, delete on public.profiles, public.warehouses,
 public.app_roles, public.user_warehouse_roles, public.operations,
 public.inventory_movements, public.audit_events from anon, authenticated;
revoke all on function public.has_warehouse_role(uuid,text[]) from public;
grant execute on function public.has_warehouse_role(uuid,text[]) to authenticated;

-- Deliberately no public signup, bootstrap admin, stock migration or movement RPC
-- in this foundation. Those require the dedicated project's operational setup.
