-- AT-OPS-002 · blueprint migration 2a · bookings + master_shipments
-- The Q-INDEPENDENT half of the operational spine. house_records (the LR) and
-- its children stay gated on Q-04/Q-05 and are NOT here.
--
-- Blueprint's "customer_id→customers" maps to public.customer_relationships,
-- the precedent set by migration 001 (there is no bare customers table).

create table if not exists public.bookings (
  id            uuid primary key default extensions.uuid_generate_v4(),
  account_id    uuid not null references public.accounts(id) on delete cascade,
  customer_id   uuid not null references public.customer_relationships(id),
  requested_at  timestamptz not null default now(),
  status        text not null default 'received'
                check (status in ('received','confirmed','converted','cancelled')),
  notes         text,
  created_at    timestamptz not null default now(),
  last_modified timestamptz not null default now()
);
comment on table public.bookings is
  'AT-OPS-002 · customer request via portal or ops. Conversion into an LR is Q-04-gated and NOT modelled here.';

create index if not exists bookings_account_status_idx
  on public.bookings (account_id, status, requested_at);
create index if not exists bookings_account_customer_idx
  on public.bookings (account_id, customer_id);

alter table public.bookings enable row level security;
create policy "bookings_select_policy" on public.bookings
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "bookings_insert_policy" on public.bookings
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "bookings_update_policy" on public.bookings
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "bookings_delete_policy" on public.bookings
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

-- RLS filters on top of grants; without these authenticated dies before RLS.
grant select, insert, update, delete on table public.bookings to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.master_shipments (
  id                       uuid primary key default extensions.uuid_generate_v4(),
  account_id               uuid not null references public.accounts(id) on delete cascade,
  mawb_number              text,
  carrier_id               uuid references public.carriers(id),
  flight_number            text,
  origin_location_id       uuid references public.locations(id),
  destination_location_id  uuid references public.locations(id),
  mode                     public.transport_mode not null default 'air',
  etd timestamptz, atd timestamptz, eta timestamptz, ata timestamptz,
  mawb_assigned_at         timestamptz,
  created_at               timestamptz not null default now(),
  last_modified            timestamptz not null default now(),
  -- one MAWB number per account when assigned (partial: NULL until assignment)
  constraint master_shipments_mawb_chk check (mawb_number is null or length(trim(mawb_number)) > 0)
);
comment on table public.master_shipments is
  'AT-OPS-002 · one flight movement. MAWB assignment is an EVENT (AssignMAWB command); mawb_assigned_at records it. LR linkage is Q-05-gated and NOT modelled here.';

create unique index if not exists master_shipments_account_mawb_uniq
  on public.master_shipments (account_id, mawb_number) where mawb_number is not null;
create index if not exists master_shipments_account_etd_idx
  on public.master_shipments (account_id, etd);

alter table public.master_shipments enable row level security;
create policy "master_shipments_select_policy" on public.master_shipments
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "master_shipments_insert_policy" on public.master_shipments
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "master_shipments_update_policy" on public.master_shipments
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "master_shipments_delete_policy" on public.master_shipments
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

grant select, insert, update, delete on table public.master_shipments to authenticated, service_role;
