/*
 * -------------------------------------------------------
 * Section: Master Bills of Lading (MBL) Schema
 * Extends the Shipment Tracking module with MBL as a
 * first-class entity. Enables the R1 hierarchy:
 *   MBL -> HBL (shipment) -> Container -> PO
 * -------------------------------------------------------
 */


-- ========================================================
-- SECTION 1: MBL STATUS ENUM
-- ========================================================

-- Vessel-focused status lifecycle (distinct from shipment_status which is cargo-focused)
create type public.mbl_status as enum (
  'pending',       -- ETD set but vessel has not departed
  'departed',      -- ATD set, vessel underway
  'in_transit',    -- Synonym for departed (reserved for future granularity)
  'arrived',       -- ATA set, vessel at destination port
  'closed'         -- All linked HBLs (shipments) completed
);


-- ========================================================
-- SECTION 2: MASTER_BILLS TABLE
-- ========================================================

create table if not exists public.master_bills (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Identifiers
    mbl_number varchar(50) not null,
    booking_number varchar(50),

    -- Vessel & Voyage
    carrier varchar(100),
    vessel varchar(100),
    voyage varchar(50),

    -- Route
    route varchar(255),                    -- e.g. 'SHA -> AUMEL'
    port_of_loading varchar(100),
    port_of_discharge varchar(100),

    -- Vessel milestones (MBL-level dates)
    etd date,                              -- Estimated Time of Departure
    atd date,                              -- Actual Time of Departure
    eta date,                              -- Estimated Time of Arrival
    ata date,                              -- Actual Time of Arrival

    -- Status (auto-derived from milestones via trigger)
    status public.mbl_status default 'pending' not null,

    -- Notes
    notes text,

    -- Audit
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    -- Constraints
    unique(account_id, mbl_number)         -- MBL number unique per account
);

comment on table public.master_bills is 'Master Bills of Lading. Top-level vessel booking entity in the R1 hierarchy (MBL -> HBL -> Container).';
comment on column public.master_bills.mbl_number is 'Master Bill of Lading number, unique per account.';
comment on column public.master_bills.carrier is 'Shipping line or carrier name (e.g. Maersk, MSC).';
comment on column public.master_bills.vessel is 'Vessel name for this voyage.';
comment on column public.master_bills.voyage is 'Voyage number assigned by the carrier.';
comment on column public.master_bills.route is 'Route description, e.g. SHA -> AUMEL.';
comment on column public.master_bills.status is 'Vessel-focused status, auto-derived from milestone dates. Closed when all linked HBLs complete.';
comment on column public.master_bills.etd is 'Estimated Time of Departure from port of loading.';
comment on column public.master_bills.atd is 'Actual Time of Departure from port of loading.';
comment on column public.master_bills.eta is 'Estimated Time of Arrival at port of discharge.';
comment on column public.master_bills.ata is 'Actual Time of Arrival at port of discharge.';


-- ========================================================
-- SECTION 3: ALTER SHIPMENTS - ADD MBL FK
-- ========================================================

-- Nullable FK: deleting an MBL does NOT delete shipments (SET NULL)
alter table public.shipments
  add column if not exists master_bill_id uuid references public.master_bills(id) on delete set null;

create index if not exists idx_shipments_master_bill_id on public.shipments(master_bill_id);

comment on column public.shipments.master_bill_id is 'Optional link to the Master Bill of Lading this shipment (HBL) belongs to.';


-- ========================================================
-- SECTION 4: ALTER SHIPMENT_CONTAINERS - PHYSICAL MILESTONES
-- ========================================================

-- Per-container milestone dates, independent from shipment-level milestone fields
alter table public.shipment_containers
  add column if not exists empty_pickup_date date;

alter table public.shipment_containers
  add column if not exists container_loading_date date;

alter table public.shipment_containers
  add column if not exists gate_in_date date;

comment on column public.shipment_containers.empty_pickup_date is 'Date empty container was picked up from depot.';
comment on column public.shipment_containers.container_loading_date is 'Date container was loaded at origin.';
comment on column public.shipment_containers.gate_in_date is 'Date container entered the port terminal gate.';


-- ========================================================
-- SECTION 5: ALTER SHIPMENT_ETA_HISTORY - MBL SUPPORT
-- ========================================================

-- Add MBL FK (nullable, for MBL-level ETA tracking)
alter table public.shipment_eta_history
  add column if not exists master_bill_id uuid references public.master_bills(id) on delete cascade;

-- Make shipment_id nullable (was NOT NULL, now either shipment_id or master_bill_id must be set)
alter table public.shipment_eta_history
  alter column shipment_id drop not null;

-- XOR constraint: exactly one of shipment_id or master_bill_id must be non-null
alter table public.shipment_eta_history
  add constraint chk_eta_history_entity_xor
  check ((shipment_id is not null) != (master_bill_id is not null));

-- Drop the existing field_name check to expand with ATD/ATA values
alter table public.shipment_eta_history
  drop constraint if exists shipment_eta_history_field_name_check;

-- Re-create field_name check to include all 4 vessel milestones
alter table public.shipment_eta_history
  add constraint shipment_eta_history_field_name_check
  check (field_name in ('etd', 'atd', 'eta', 'ata'));

create index if not exists idx_shipment_eta_history_master_bill
  on public.shipment_eta_history(master_bill_id);


-- ========================================================
-- SECTION 6: ALTER SHIPMENT_AUDIT_LOG - MBL SUPPORT
-- ========================================================

-- Add MBL FK (nullable, for MBL-level audit entries)
alter table public.shipment_audit_log
  add column if not exists master_bill_id uuid references public.master_bills(id) on delete cascade;

-- Make shipment_id nullable (was NOT NULL)
alter table public.shipment_audit_log
  alter column shipment_id drop not null;

-- XOR constraint: exactly one of shipment_id or master_bill_id must be non-null
alter table public.shipment_audit_log
  add constraint chk_audit_log_entity_xor
  check ((shipment_id is not null) != (master_bill_id is not null));

create index if not exists idx_shipment_audit_log_master_bill
  on public.shipment_audit_log(master_bill_id);


-- ========================================================
-- SECTION 7: INDEXES FOR MASTER_BILLS
-- ========================================================

create index if not exists idx_master_bills_account_id
  on public.master_bills(account_id);

create index if not exists idx_master_bills_status
  on public.master_bills(account_id, status);

create index if not exists idx_master_bills_mbl_number
  on public.master_bills(account_id, mbl_number);


-- ========================================================
-- SECTION 8: TRIGGERS
-- ========================================================

-- Reuse existing update_shipment_last_modified() trigger function
-- (it simply sets last_modified = current_timestamp, works for any table with that column)
create trigger master_bills_update_last_modified
  before update on public.master_bills
  for each row execute function public.update_shipment_last_modified();

-- Reuse existing trigger_set_timestamps() for created_at/updated_at tracking
-- Note: master_bills uses last_modified instead of updated_at, but trigger_set_timestamps
-- sets updated_at if column exists. We rely on master_bills_update_last_modified for last_modified.

-- Reuse existing trigger_set_user_tracking() for created_by/updated_by
create trigger master_bills_set_user_tracking
  before insert or update on public.master_bills
  for each row execute function public.trigger_set_user_tracking();


-- ========================================================
-- SECTION 9: MBL STATUS AUTO-DERIVATION TRIGGERS
-- ========================================================

-- 9a. Derive MBL status from milestone dates (BEFORE UPDATE)
create or replace function public.derive_mbl_status()
  returns trigger
  language plpgsql
  set search_path = '' as $$
begin
  -- Only auto-derive if status is not 'closed' (closed is managed by auto_close_mbl)
  if new.status = 'closed' and old.status = 'closed' then
    return new;
  end if;

  -- Derive status from milestone progression
  if new.ata is not null then
    new.status = 'arrived';
  elsif new.atd is not null then
    new.status = 'departed';
  else
    new.status = 'pending';
  end if;

  return new;
end;
$$;

create trigger master_bills_derive_status
  before update on public.master_bills
  for each row
  when (
    old.etd is distinct from new.etd or
    old.atd is distinct from new.atd or
    old.eta is distinct from new.eta or
    old.ata is distinct from new.ata
  )
  execute function public.derive_mbl_status();


-- 9b. Auto-close MBL when all linked shipments are completed (AFTER UPDATE on shipments)
create or replace function public.auto_close_mbl()
  returns trigger
  language plpgsql
  set search_path = '' as $$
declare
  all_completed boolean;
begin
  -- Only fire when master_bill_id is set and status actually changed
  if new.master_bill_id is null then
    return new;
  end if;

  if old.status is not distinct from new.status then
    return new;
  end if;

  -- Only proceed if the new status is 'completed'
  if new.status <> 'completed' then
    return new;
  end if;

  -- Check if ALL shipments linked to this MBL are now completed
  select not exists(
    select 1
    from public.shipments s
    where s.master_bill_id = new.master_bill_id
      and s.status <> 'completed'
  ) into all_completed;

  if all_completed then
    update public.master_bills
    set status = 'closed'
    where id = new.master_bill_id
      and status <> 'closed';
  end if;

  return new;
end;
$$;

create trigger shipments_auto_close_mbl
  after update on public.shipments
  for each row
  when (old.status is distinct from new.status)
  execute function public.auto_close_mbl();


-- ========================================================
-- SECTION 10: RLS FOR MASTER_BILLS
-- ========================================================

alter table public.master_bills enable row level security;

-- Revoke and re-grant (follow project convention)
revoke all on public.master_bills from authenticated, service_role;
grant select, insert, update, delete on table public.master_bills to authenticated, service_role;

-- SELECT: reuse can_view_shipments (includes shipments.view, shipments.manage, shipments.admin, owner)
create policy "master_bills_select" on public.master_bills
  for select to authenticated using (
    public.can_view_shipments(account_id)
  );

-- INSERT: reuse can_manage_shipments (includes shipments.manage, shipments.admin, owner)
create policy "master_bills_insert" on public.master_bills
  for insert to authenticated with check (
    public.can_manage_shipments(account_id)
  );

-- UPDATE: reuse can_manage_shipments for both USING and WITH CHECK
create policy "master_bills_update" on public.master_bills
  for update to authenticated using (
    public.can_manage_shipments(account_id)
  ) with check (
    public.can_manage_shipments(account_id)
  );

-- DELETE: admin-level or account owner only
create policy "master_bills_delete" on public.master_bills
  for delete to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.admin'::app_permissions) or
    public.is_account_owner(account_id)
  );
