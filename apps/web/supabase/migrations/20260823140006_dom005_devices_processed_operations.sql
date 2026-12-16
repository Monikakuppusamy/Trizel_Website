-- AT-MOB-010 · blueprint migration 5 · mobile server-side (docs/05 §6.2)
--
-- devices: one row per enrolled field handset. revoked_at is the remote-revocation
-- hook (AT-MOBF-014): the server refuses commands and sync from a revoked device.
-- processed_operations: the server half of client-generated operation_id
-- idempotency, verified necessary by the spike (4 sends -> 1 effect requires the
-- server to REMEMBER, not merely reject).
--
-- Conventions per docs/isolation-convention.md: account_id column, exact RLS
-- pattern, account_id-leading indexes. Hand-written per the BLK-05 rule.

create table if not exists public.devices (
  id            uuid primary key default extensions.uuid_generate_v4(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  device_id     text not null,
  user_id       uuid not null references auth.users(id) on delete cascade,
  platform      text not null check (platform in ('ios','android')),
  app_version   text not null,
  push_token    text,
  last_seen_at  timestamptz not null default now(),
  revoked_at    timestamptz,
  created_at    timestamptz not null default now(),
  unique (account_id, device_id)
);

comment on table public.devices is
  'AT-MOB-010 · enrolled field handsets. revoked_at set = server refuses commands and sync from this device.';

create index if not exists devices_account_user_idx
  on public.devices (account_id, user_id);
create index if not exists devices_account_last_seen_idx
  on public.devices (account_id, last_seen_at);

alter table public.devices enable row level security;

create policy "devices_select_policy" on public.devices
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "devices_insert_policy" on public.devices
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "devices_update_policy" on public.devices
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "devices_delete_policy" on public.devices
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.processed_operations (
  operation_id  uuid primary key,
  account_id    uuid not null references public.accounts(id) on delete cascade,
  device_id     text,
  command_type  text not null,
  result        jsonb not null,
  processed_at  timestamptz not null default now()
);

comment on table public.processed_operations is
  'AT-MOB-010 · server half of operation_id idempotency. A replayed command returns the stored result and performs nothing.';

create index if not exists processed_operations_account_time_idx
  on public.processed_operations (account_id, processed_at);

alter table public.processed_operations enable row level security;

create policy "processed_operations_select_policy" on public.processed_operations
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "processed_operations_insert_policy" on public.processed_operations
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "processed_operations_update_policy" on public.processed_operations
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "processed_operations_delete_policy" on public.processed_operations
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

-- Table privileges. RLS FILTERS rows on top of grants; it does not replace them.
-- Without these the authenticated role gets "permission denied" before RLS is
-- even consulted. Platform convention verified in 20260328214331 (grant to
-- authenticated + service_role). Found 22-Aug when the acceptance test switched
-- to the authenticated role instead of running as superuser.
grant select, insert, update, delete on table public.devices to authenticated, service_role;
grant select, insert, update, delete on table public.processed_operations to authenticated, service_role;
