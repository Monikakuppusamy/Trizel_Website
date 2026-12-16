/*
 * -------------------------------------------------------
 * Section: Shipment Tracking Core Schema
 * Core tables for the Shipment Tracking module
 * (Lovisa Phase 1 — FCL Ocean)
 * Integrates with Makerkit's team account architecture
 * -------------------------------------------------------
 */


-- ========================================================
-- ENUM TYPES
-- ========================================================

-- Shipment status lifecycle
create type public.shipment_status as enum (
  'created',
  'booked',
  'in_transit',
  'arrived',
  'customs',
  'delivered',
  'completed'
);

-- Shipment phase (derived from milestone progression)
create type public.shipment_phase as enum (
  'origin',
  'in_transit',
  'final_mile'
);

-- Change source for audit trail
create type public.shipment_change_source as enum (
  'template',
  'manual',
  'system'
);


-- ========================================================
-- TABLES
-- ========================================================

-- 1. Shipments — Primary entity
create table if not exists public.shipments (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Identifiers
    po_number varchar(50),
    shipment_number varchar(50),         -- HBL number
    container_number varchar(20),         -- ISO container ID (primary, for single-container FCL)

    -- Relationships
    vendor_relationship_id uuid,          -- FK to vendor_relationships (forwarder/LSP assignment)

    -- Location
    destination_location varchar(255),    -- e.g. 'Melbourne DC', 'Sydney Store 12'

    -- 14 Milestone date fields (Order Placement → Empty Return)
    order_placement_date date not null,   -- Trigger date: pick issued to DSV KUS
    booking_date date,
    empty_pickup_date date,
    container_loading_date date,
    gate_in_date date,
    etd date,                             -- Estimated Time of Departure
    atd date,                             -- Actual Time of Departure
    eta date,                             -- Estimated Time of Arrival
    ata date,                             -- Actual Time of Arrival
    customs_clearance_date date,
    target_delivery_date date,
    -- Origin of target_delivery_date: 'system' (default) = BR-03 auto-calculated
    -- by risk-engine.ts; 'manual'/'template' = set directly (milestone edit or
    -- bulk upload) and protected from BR-03 recalculation. See migration
    -- 20260803120000_shipment_target_delivery_date_source.sql.
    target_delivery_date_source public.shipment_change_source default 'system' not null,
    actual_delivery_date date,
    empty_return_date date,

    -- Status & Phase
    status public.shipment_status default 'created' not null,
    phase public.shipment_phase default 'origin' not null,

    -- Risk
    is_at_risk boolean default false not null,
    risk_reason text,

    -- Notes
    notes text,

    -- Audit
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    -- Constraints
    -- NOTE: unique(account_id, po_number) dropped in Phase 26 migration (D-04)
    -- Split-container scenarios require multiple shipments per PO number
    -- See migration 20260330032950_create_po_shipment_links.sql
    -- unique(account_id, po_number)
);

comment on table public.shipments is 'Ocean freight shipments tracked per organization. One row per PO/HBL.';


-- 2. Shipment Containers — Junction table (M:N PO ↔ Container)
create table if not exists public.shipment_containers (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    shipment_id uuid references public.shipments(id) on delete cascade not null,
    container_number varchar(20) not null,
    seal_number varchar(30),
    container_type varchar(10),           -- e.g. '40HC', '20GP', '40GP'
    created_at timestamptz default current_timestamp not null
);

comment on table public.shipment_containers is 'Container assignments per shipment. Supports multi-container FCL shipments.';


-- 3. Shipment ETA History — ETD/ETA versioning (Chris requirement)
create table if not exists public.shipment_eta_history (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    shipment_id uuid references public.shipments(id) on delete cascade not null,
    field_name varchar(10) not null check (field_name in ('etd', 'eta')),
    previous_value date,
    new_value date not null,
    is_initial boolean default false not null,
    changed_by uuid references auth.users on delete set null,
    change_source public.shipment_change_source default 'manual' not null,
    created_at timestamptz default current_timestamp not null
);

comment on table public.shipment_eta_history is 'Full version history for ETD/ETA changes. Tracks every schedule revision with source attribution.';


-- 4. Shipment Audit Log — All milestone field changes
create table if not exists public.shipment_audit_log (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null,
    shipment_id uuid references public.shipments(id) on delete cascade not null,
    field_name varchar(50) not null,
    old_value text,
    new_value text,
    changed_by uuid references auth.users on delete set null,
    change_source public.shipment_change_source default 'manual' not null,
    reason text,                          -- Required for manual overrides (BR-09)
    created_at timestamptz default current_timestamp not null
);

comment on table public.shipment_audit_log is 'Complete audit trail for all shipment field changes including milestone dates.';


-- 5. Shipment Lead Time Config — Per-org benchmarks for risk calculation
create table if not exists public.shipment_lead_time_config (
    id uuid default extensions.uuid_generate_v4() primary key,
    account_id uuid references public.accounts(id) on delete cascade not null unique,
    origin_days integer default 21 not null,       -- Order Placement → ATD benchmark
    p2p_days integer,                               -- Port-to-port (variable by lane)
    destination_days integer default 7 not null,   -- ATA → Delivery benchmark
    risk_threshold_days integer default 7 not null, -- Days over benchmark = at risk
    lane_origin varchar(10),                        -- Origin port code (e.g. 'SHA')
    lane_destination varchar(10),                   -- Destination port code (e.g. 'AUMEL')
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null
);

comment on table public.shipment_lead_time_config is 'Per-organization lead time benchmarks and risk thresholds for shipment tracking.';


-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists idx_shipments_account_id on public.shipments(account_id);
create index if not exists idx_shipments_status on public.shipments(account_id, status);
create index if not exists idx_shipments_phase on public.shipments(account_id, phase);
create index if not exists idx_shipments_at_risk on public.shipments(account_id, is_at_risk) where is_at_risk = true;
create index if not exists idx_shipments_po_number on public.shipments(account_id, po_number);
create index if not exists idx_shipment_containers_shipment on public.shipment_containers(shipment_id);
create index if not exists idx_shipment_eta_history_shipment on public.shipment_eta_history(shipment_id);
create index if not exists idx_shipment_audit_log_shipment on public.shipment_audit_log(shipment_id);


-- ========================================================
-- AUDIT TRIGGER (auto-track last_modified)
-- ========================================================

create or replace function public.update_shipment_last_modified()
  returns trigger as $$
  begin
    new.last_modified = current_timestamp;
    return new;
  end;
$$ language plpgsql;

create trigger shipments_update_last_modified
  before update on public.shipments
  for each row execute function public.update_shipment_last_modified();

create trigger shipment_lead_time_config_update_last_modified
  before update on public.shipment_lead_time_config
  for each row execute function public.update_shipment_last_modified();
