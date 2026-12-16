-- =====================================================
-- Atomic task: AT-FIN-001 (module FIN-04)
-- Blueprint: 05-domain-and-data-architecture.md §6.2 (Migration 4 · financial),
--            §6.3 (indexes), §6.4 (constraints)
--
-- Scope: public.spend_authorisations ONLY.
--
-- BOUNDARY — Q-08 (drawdown trigger: issued, accepted or paid?) is NOT encoded here.
-- public.spend_drawdown_ledger (the append-only drawdown table from §6.2 Migration 4)
-- is FIN-05 and is deliberately NOT created by this migration; it is blocked on Q-08.
-- This file only establishes the authorisation record and the one-active-per-customer
-- control (§6.4), which does not depend on drawdown semantics.
--
-- customer_id FK note: the export has no plain "customers" table (verified by grep
-- across apps/web/supabase/migrations — zero hits for `create table ... public.customers`).
-- The real per-LSP customer record is public.customer_relationships (id uuid primary key,
-- lsp_account_id -> accounts, customer_account_id -> accounts), and it is already the FK
-- target used elsewhere in the export (see public.customer_activities.customer_relationship_id
-- in 20250720000004_customer_details_rbac_and_indexes.sql). This migration therefore points
-- customer_id at public.customer_relationships(id), not at public.accounts directly.
-- =====================================================

-- Migration 1 enum from the blueprint (spend_auth_status), scoped to this table only.
create type public.spend_authorisation_status as enum (
  'active',
  'exhausted',
  'expired',
  'superseded'
);

create table public.spend_authorisations (
  id uuid default extensions.uuid_generate_v4() primary key,
  account_id uuid references public.accounts(id) on delete cascade not null,
  customer_id uuid references public.customer_relationships(id) on delete cascade not null,
  po_number text not null,
  authorised_amount numeric(14, 2) not null,
  effective_date date not null,
  expiry_date date not null,
  status public.spend_authorisation_status not null default 'active',
  alert_threshold_pct int not null default 80,
  created_at timestamptz default current_timestamp not null,
  updated_at timestamptz default current_timestamp not null,
  constraint spend_authorisations_amount_positive check (authorised_amount > 0),
  constraint spend_authorisations_expiry_after_effective check (expiry_date >= effective_date),
  constraint spend_authorisations_alert_threshold_pct_range
    check (alert_threshold_pct between 1 and 100)
);

-- §6.3 — every index leads with account_id
create index spend_authorisations_account_id_idx
  on public.spend_authorisations (account_id);

create index spend_authorisations_account_customer_idx
  on public.spend_authorisations (account_id, customer_id);

-- §6.4 — one ACTIVE spend authorisation per customer (01 §12)
create unique index spend_authorisations_one_active_per_customer
  on public.spend_authorisations (account_id, customer_id)
  where status = 'active';

alter table public.spend_authorisations enable row level security;

create policy "spend_authorisations_select_policy" on public.spend_authorisations
  for select using (
    account_id = (select auth.uid()) or
    public.has_role_on_account(account_id)
  );

create policy "spend_authorisations_insert_policy" on public.spend_authorisations
  for insert with check (
    account_id = (select auth.uid()) or
    public.has_role_on_account(account_id)
  );

create policy "spend_authorisations_update_policy" on public.spend_authorisations
  for update using (
    account_id = (select auth.uid()) or
    public.has_role_on_account(account_id)
  );

create policy "spend_authorisations_delete_policy" on public.spend_authorisations
  for delete using (
    account_id = (select auth.uid()) or
    public.has_role_on_account(account_id)
  );

-- Table privileges. RLS FILTERS rows on top of grants; it does not replace them.
-- Without these the authenticated role gets "permission denied" before RLS is
-- even consulted. Platform convention verified in 20260328214331 (grant to
-- authenticated + service_role). Found 22-Aug when the acceptance test switched
-- to the authenticated role instead of running as superuser.
grant select, insert, update, delete on table public.spend_authorisations to authenticated, service_role;
