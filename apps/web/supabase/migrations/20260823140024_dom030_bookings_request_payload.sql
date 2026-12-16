-- TRZ-WEB-OPS · 030 · booking request payload + booking_customer_refs
-- First of the web/portal range 030-039 (nerv/SESSIONS.md rule 5).
--
-- Proposal row P1 (docs/15): a booking request carries service mode, route, packages, weight,
-- pickup date, invoice refs, part numbers, PO number and E-Way Bill numbers, and ops converts it
-- into a live LR (docs/01 §8 steps 1-2, §17; client scope §16.1). Migration 006 created OUR
-- public.bookings with customer_id / requested_at / status / notes only, so this extends it.
-- The parties ride on the booking so CreateDraftLR can pre-populate the LR (docs/01 §8 step 2).
--
-- Status vocabulary for the ops inbox: requested -> converted | declined | cancelled.
-- booking_customer_refs mirrors lr_customer_refs (009) column for column so CreateDraftLR copies
-- the customer's references into the LR without reshaping them (ASM-01: one LR per
-- consignor+consignee pair within a booking).
--
-- Conventions: docs/isolation-convention.md (account_id, four policies, grants, tenant-leading index).

alter table public.bookings
  add column if not exists source                  text not null default 'ops',
  add column if not exists mode                    public.transport_mode not null default 'air_a2a',
  add column if not exists payment_mode            public.payment_mode not null default 'prepaid',
  add column if not exists origin_location_id      uuid references public.locations(id),
  add column if not exists destination_location_id uuid references public.locations(id),
  add column if not exists origin_state            text,
  add column if not exists destination_state       text,
  add column if not exists consignor_name          text,
  add column if not exists consignor_address       text,
  add column if not exists consignor_pin           text,
  add column if not exists consignor_gstin         text,
  add column if not exists consignee_name          text,
  add column if not exists consignee_address       text,
  add column if not exists consignee_pin           text,
  add column if not exists consignee_gstin         text,
  add column if not exists pieces                  int,
  add column if not exists declared_weight_kg      numeric(10,2),
  add column if not exists commodity               text,
  add column if not exists pickup_date             date,
  add column if not exists po_number               text,
  add column if not exists converted_at            timestamptz,
  add column if not exists decline_reason          text;

comment on column public.bookings.source is 'portal = the customer submitted it (WEB-02); ops = captured on the desktop from a call or mail (CreateBooking).';
comment on column public.bookings.mode is 'Requested service mode; the same enum as house_records.mode so conversion copies it.';
comment on column public.bookings.po_number is 'The customer PO the shipment draws on (FIN-04); carried to the LR and, later, the invoice.';
comment on column public.bookings.pickup_date is 'Planned pickup date requested by the customer. The actual instant is house_records.picked_up_at (050).';

-- Status vocabulary. 006 shipped received|confirmed|converted|cancelled; the inbox decision is
-- requested -> converted (CreateDraftLR) | declined (DeclineBooking) | cancelled (by the customer).
alter table public.bookings drop constraint if exists bookings_status_check;
update public.bookings set status = 'requested' where status in ('received', 'confirmed');
alter table public.bookings alter column status set default 'requested';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'bookings_status_check') then
    alter table public.bookings add constraint bookings_status_check
      check (status in ('requested', 'converted', 'declined', 'cancelled'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bookings_source_check') then
    alter table public.bookings add constraint bookings_source_check check (source in ('portal', 'ops'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bookings_converted_chk') then
    -- a converted booking always knows when; the LR side of the link is house_records.booking_id (ASM-01)
    alter table public.bookings add constraint bookings_converted_chk
      check (status <> 'converted' or converted_at is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bookings_declined_chk') then
    alter table public.bookings add constraint bookings_declined_chk
      check (status <> 'declined' or decline_reason is not null);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bookings_pieces_chk') then
    alter table public.bookings add constraint bookings_pieces_chk check (pieces is null or pieces > 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'bookings_weight_chk') then
    alter table public.bookings add constraint bookings_weight_chk
      check (declared_weight_kg is null or declared_weight_kg > 0);
  end if;
end $$;

-- the inbox reads (account, status, requested_at) via bookings_account_status_idx from 006;
-- the planner's view of upcoming pickups leads with the account as every index here must
create index if not exists bookings_account_pickup_idx
  on public.bookings (account_id, pickup_date) where status = 'requested';

-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.booking_customer_refs (
  id                       uuid primary key default extensions.uuid_generate_v4(),
  account_id               uuid not null references public.accounts(id) on delete cascade,
  booking_id               uuid not null references public.bookings(id) on delete cascade,
  customer_invoice_number  text,
  e_way_bill_number        text,            -- typed by the customer or ops; no OCR in 1A
  part_numbers             text[] not null default '{}',
  quantities               int[]  not null default '{}',
  created_at               timestamptz not null default now(),
  -- part numbers and quantities are parallel arrays (the lr_customer_refs shape); keep them paired
  constraint booking_customer_refs_pairs_chk check (cardinality(part_numbers) = cardinality(quantities))
);
comment on table public.booking_customer_refs is
  'Customer references on a booking request: invoice number, E-Way Bill, part numbers + quantities. Same shape as lr_customer_refs so CreateDraftLR copies rows 1:1.';

create index if not exists booking_customer_refs_account_booking_idx
  on public.booking_customer_refs (account_id, booking_id);

alter table public.booking_customer_refs enable row level security;
create policy "booking_customer_refs_select_policy" on public.booking_customer_refs
  for select using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "booking_customer_refs_insert_policy" on public.booking_customer_refs
  for insert with check (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "booking_customer_refs_update_policy" on public.booking_customer_refs
  for update using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));
create policy "booking_customer_refs_delete_policy" on public.booking_customer_refs
  for delete using (account_id = (select auth.uid()) or public.has_role_on_account(account_id));

-- RLS filters on top of grants; without these authenticated dies before RLS.
grant select, insert, update, delete on table public.booking_customer_refs to authenticated, service_role;
