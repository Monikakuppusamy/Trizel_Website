/*
 * -------------------------------------------------------
 * Section: Purchase Orders Core Schema
 * Core tables for the PO Intake module
 * (Lovisa v1.6 — Excel-based PO ingestion)
 * -------------------------------------------------------
 */


-- ========================================================
-- ENUM TYPES
-- ========================================================

-- PO status lifecycle (D-15: all values upfront, Phase 24 uses 'draft' only)
create type public.po_status as enum ('draft', 'active', 'shipped', 'closed');

-- PO type (D-16: ex-China factory orders vs local pick-up)
create type public.po_type as enum ('ex_china', 'local_pick');


-- ========================================================
-- TABLES
-- ========================================================

-- 1. Purchase Orders — Primary entity
create table if not exists public.purchase_orders (
    id uuid unique not null default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Identifiers
    po_number varchar(50) not null,
    revision varchar(20),                          -- LEGACY: user-supplied; ignored by RPC post-TRZ-60
    revision_number integer not null default 1,    -- TRZ-60: system-owned monotonic counter per (account_id, po_number)
    store_name varchar(255),
    store_number varchar(50),
    country varchar(100),

    -- Classification
    po_type public.po_type not null default 'ex_china',
    status public.po_status not null default 'draft',

    -- File reference (raw Excel retained per DATA-03)
    raw_file_url text,
    raw_file_name varchar(500),

    -- Audit
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    primary key (id),

    -- D-18 (legacy): same PO number with different revisions were separate records
    -- pre-TRZ-60. Constraint kept as defensive cruft; revision_number is now the
    -- authoritative counter and the constraint below enforces single-row-per-PO.
    unique(account_id, po_number, revision),

    -- TRZ-60: enforce one row per (account_id, po_number). The legacy 3-tuple
    -- above is automatically satisfied for any row that satisfies this 2-tuple.
    constraint purchase_orders_account_po_unique unique(account_id, po_number)
);

comment on table public.purchase_orders is 'Purchase orders scoped to an account. One PO per store fitout.';

comment on column public.purchase_orders.po_number is 'PO number e.g. LOV32306';
comment on column public.purchase_orders.revision is 'Revision identifier; NULL for the original, alphanumeric for revisions';
comment on column public.purchase_orders.store_name is 'Target store name for this fitout';
comment on column public.purchase_orders.store_number is 'Store number identifier';
comment on column public.purchase_orders.country is 'Country where store is located';
comment on column public.purchase_orders.po_type is 'ex_china = factory order; local_pick = local warehouse pick-up';
comment on column public.purchase_orders.status is 'Lifecycle status: draft → active → shipped → closed';
comment on column public.purchase_orders.raw_file_url is 'Supabase Storage URL for the original uploaded Excel file';
comment on column public.purchase_orders.raw_file_name is 'Original filename of the uploaded Excel file';


-- 2. Purchase Order Line Items — Detail rows within a PO
create table if not exists public.purchase_order_line_items (
    id uuid unique not null default extensions.uuid_generate_v4(),
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,
    account_id uuid references public.accounts(id) on delete cascade not null,

    -- Item identifiers
    lovisa_item_no varchar(100),
    supplier_item_no varchar(100),
    description text,

    -- Quantities and pricing
    qty integer default 0,
    pick_warehouse varchar(255),
    supplier varchar(255),
    price_per_unit numeric(12,2),
    total_price numeric(12,2),

    -- Classification (D-17: free text, not enum — Lovisa has 6+ section types, may add more)
    section varchar(100),

    -- Sort order (preserve Excel row order)
    sort_order integer default 0,

    -- Audit
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    primary key (id)
);

comment on table public.purchase_order_line_items is 'Line items within a purchase order. 50-150+ items per PO.';

comment on column public.purchase_order_line_items.lovisa_item_no is 'Lovisa internal item number';
comment on column public.purchase_order_line_items.supplier_item_no is 'Supplier''s own item/SKU reference';
comment on column public.purchase_order_line_items.qty is 'Quantity ordered';
comment on column public.purchase_order_line_items.pick_warehouse is 'Warehouse location for local picks';
comment on column public.purchase_order_line_items.supplier is 'Supplier name e.g. Chan Iang, Wuxi Longma';
comment on column public.purchase_order_line_items.section is 'Section free text e.g. Joinery, Logo/Signage, Tiling';
comment on column public.purchase_order_line_items.sort_order is 'Row order from original Excel file';


-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists ix_purchase_orders_account_id on public.purchase_orders(account_id);
create index if not exists ix_purchase_orders_status on public.purchase_orders(status);
create index if not exists ix_purchase_orders_po_type on public.purchase_orders(po_type);
create index if not exists ix_purchase_order_line_items_purchase_order_id on public.purchase_order_line_items(purchase_order_id);
create index if not exists ix_purchase_order_line_items_account_id on public.purchase_order_line_items(account_id);

-- TRZ-52: dedup partial unique index for additive PO re-upload.
-- Enforces (purchase_order_id, lovisa_item_no) uniqueness only when
-- lovisa_item_no IS NOT NULL. Used by `confirm_po_upload_one`'s
-- INSERT ... ON CONFLICT DO NOTHING (schema 76) to skip-if-exists.
create unique index if not exists idx_pol_unique_lovisa_item_no
  on public.purchase_order_line_items (purchase_order_id, lovisa_item_no)
  where lovisa_item_no is not null;


-- ========================================================
-- TRIGGERS
-- ========================================================

-- Audit trigger for last_modified (matches shipment pattern from 63-shipment-tracking-core.sql)
create or replace function public.update_purchase_order_last_modified()
returns trigger as $$
begin
    new.last_modified = current_timestamp;
    return new;
end;
$$ language plpgsql;

create trigger purchase_orders_update_last_modified
  before update on public.purchase_orders
  for each row execute function public.update_purchase_order_last_modified();

create trigger purchase_orders_set_user_tracking
  before insert or update on public.purchase_orders
  for each row execute function public.trigger_set_user_tracking();

create trigger purchase_order_line_items_update_last_modified
  before update on public.purchase_order_line_items
  for each row execute function public.update_purchase_order_last_modified();

create trigger purchase_order_line_items_set_user_tracking
  before insert or update on public.purchase_order_line_items
  for each row execute function public.trigger_set_user_tracking();
