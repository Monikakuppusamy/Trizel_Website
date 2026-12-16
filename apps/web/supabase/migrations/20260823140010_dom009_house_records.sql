-- Blueprint migration 2c · THE LR and its children · DEMO BUILD under labeled assumptions
--   ASM-01  one LR per consignor+consignee pair within a booking (Q-04 open)
--   ASM-02  one LR rides exactly one master shipment, FK not join table (Q-05 open)
--   ASM-10  LR number format BLIS/{branch}/{yy}/{seq6} (no client samples yet)
-- See docs/14-demo-assumptions.md. Swap points are the columns named there.

create table if not exists public.house_records (
  id                     uuid primary key default extensions.uuid_generate_v4(),
  account_id             uuid not null references public.accounts(id) on delete cascade,
  lr_number              text not null,                                   -- ASM-10
  booking_id             uuid references public.bookings(id),             -- ASM-01
  master_shipment_id     uuid references public.master_shipments(id),     -- ASM-02 (FK)
  billing_customer_id    uuid references public.customer_relationships(id),
  -- parties (docs/01 §6.2 section 2)
  consignor_name text not null, consignor_address text, consignor_pin text, consignor_gstin text,
  consignee_name text not null, consignee_address text, consignee_pin text, consignee_gstin text,
  -- movement
  mode                   public.transport_mode not null default 'air_a2a',
  payment_mode           public.payment_mode not null default 'prepaid',
  status                 public.lr_status not null default 'draft',
  origin_state           text, destination_state text,
  origin_location_id     uuid references public.locations(id),
  destination_location_id uuid references public.locations(id),
  -- cargo (section 3) · four weights, four captures; authority is ASM-03 config
  declared_pieces        int,
  gross_weight_declared  numeric(10,2),
  gross_weight_actual    numeric(10,2),      -- driver-captured at pickup
  airport_weight         numeric(10,2),      -- airport-captured
  airline_confirmed_weight numeric(10,2),    -- airline-confirmed
  volumetric_weight      numeric(10,2),
  chargeable_weight      numeric(10,2),      -- server-computed only; device never writes it
  commodity              text,
  -- special flags (section 9)
  sfr_number             text,               -- REQ-PLT-06: shown per configured customer
  -- assignment
  driver_id              uuid references public.drivers(id),
  vehicle_id             uuid references public.vehicles(id),
  -- delivery
  delivered_at           timestamptz, recipient_name text, pod_received_at timestamptz,
  created_at             timestamptz not null default now(),
  last_modified          timestamptz not null default now(),
  unique (account_id, lr_number)
);
comment on table public.house_records is
  'The LR (docs/01 §6.2 nine sections). DEMO under ASM-01/ASM-02/ASM-10 per docs/14. status is a projection; domain_events is the history.';

create index if not exists house_records_account_status_idx  on public.house_records (account_id, status, last_modified);
create index if not exists house_records_account_ms_idx      on public.house_records (account_id, master_shipment_id);
create index if not exists house_records_account_driver_idx  on public.house_records (account_id, driver_id) where driver_id is not null;

alter table public.house_records enable row level security;
create policy "house_records_select_policy" on public.house_records for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "house_records_insert_policy" on public.house_records for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "house_records_update_policy" on public.house_records for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "house_records_delete_policy" on public.house_records for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.house_records to authenticated, service_role;

create table if not exists public.lr_packages (
  id               uuid primary key default extensions.uuid_generate_v4(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  house_record_id  uuid not null references public.house_records(id) on delete cascade,
  pieces           int not null check (pieces > 0),
  length_cm numeric(8,2) not null, breadth_cm numeric(8,2) not null, height_cm numeric(8,2) not null,
  packaging        text,
  created_at       timestamptz not null default now()
);
create index if not exists lr_packages_account_lr_idx on public.lr_packages (account_id, house_record_id);
alter table public.lr_packages enable row level security;
create policy "lr_packages_select_policy" on public.lr_packages for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_packages_insert_policy" on public.lr_packages for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_packages_update_policy" on public.lr_packages for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_packages_delete_policy" on public.lr_packages for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.lr_packages to authenticated, service_role;

create table if not exists public.lr_customer_refs (
  id                       uuid primary key default extensions.uuid_generate_v4(),
  account_id               uuid not null references public.accounts(id) on delete cascade,
  house_record_id          uuid not null references public.house_records(id) on delete cascade,
  customer_invoice_number  text,
  e_way_bill_number        text,            -- typed, not scanned (no OCR in 1A)
  part_numbers             text[] not null default '{}',
  quantities               int[]  not null default '{}',
  captured_at              timestamptz not null default now(),
  captured_by_device       text
);
create index if not exists lr_customer_refs_account_lr_idx on public.lr_customer_refs (account_id, house_record_id);
alter table public.lr_customer_refs enable row level security;
create policy "lr_customer_refs_select_policy" on public.lr_customer_refs for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_customer_refs_insert_policy" on public.lr_customer_refs for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_customer_refs_update_policy" on public.lr_customer_refs for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "lr_customer_refs_delete_policy" on public.lr_customer_refs for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.lr_customer_refs to authenticated, service_role;

create table if not exists public.transport_legs (
  id               uuid primary key default extensions.uuid_generate_v4(),
  account_id       uuid not null references public.accounts(id) on delete cascade,
  house_record_id  uuid not null references public.house_records(id) on delete cascade,
  leg_kind         public.leg_kind not null,
  sequence         int not null,
  from_location_id uuid references public.locations(id),
  to_location_id   uuid references public.locations(id),
  vehicle_id       uuid references public.vehicles(id),
  driver_id        uuid references public.drivers(id),
  started_at       timestamptz, completed_at timestamptz,
  created_at       timestamptz not null default now(),
  unique (house_record_id, sequence)
);
create index if not exists transport_legs_account_lr_idx on public.transport_legs (account_id, house_record_id, sequence);
alter table public.transport_legs enable row level security;
create policy "transport_legs_select_policy" on public.transport_legs for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "transport_legs_insert_policy" on public.transport_legs for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "transport_legs_update_policy" on public.transport_legs for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "transport_legs_delete_policy" on public.transport_legs for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
grant select, insert, update, delete on table public.transport_legs to authenticated, service_role;
