-- AT-OPS-003 · blueprint migration 2b · drivers + vehicles

create table if not exists public.drivers (
  id             uuid primary key default extensions.uuid_generate_v4(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  full_name      text not null,
  phone          text not null,
  licence_number text,
  -- nullable: a driver may exist before they ever get an app login
  user_id        uuid references auth.users(id) on delete set null,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  last_modified  timestamptz not null default now()
);
comment on table public.drivers is
  'AT-OPS-003 · driver master. user_id links a field login when the driver gets the app; rows exist without one.';

create index if not exists drivers_account_active_idx on public.drivers (account_id, is_active);
create index if not exists drivers_account_user_idx   on public.drivers (account_id, user_id);

alter table public.drivers enable row level security;
create policy "drivers_select_policy" on public.drivers
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "drivers_insert_policy" on public.drivers
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "drivers_update_policy" on public.drivers
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "drivers_delete_policy" on public.drivers
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

grant select, insert, update, delete on table public.drivers to authenticated, service_role;

create table if not exists public.vehicles (
  id             uuid primary key default extensions.uuid_generate_v4(),
  account_id     uuid not null references public.accounts(id) on delete cascade,
  vehicle_number text not null,
  vehicle_type   text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  last_modified  timestamptz not null default now(),
  unique (account_id, vehicle_number)
);

create index if not exists vehicles_account_active_idx on public.vehicles (account_id, is_active);

alter table public.vehicles enable row level security;
create policy "vehicles_select_policy" on public.vehicles
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "vehicles_insert_policy" on public.vehicles
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "vehicles_update_policy" on public.vehicles
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "vehicles_delete_policy" on public.vehicles
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

grant select, insert, update, delete on table public.vehicles to authenticated, service_role;
