/*
 * Migration: create_po_shipment_links
 * Phase 26: PO-Shipment Linkage
 *
 * 1. Creates po_shipment_links junction table for M:N PO ↔ shipment relationships
 * 2. Drops UNIQUE(account_id, po_number) constraint on shipments (D-04)
 *    — split-container scenarios require multiple shipments per PO
 */


-- ========================================================
-- JUNCTION TABLE
-- ========================================================

create table if not exists public.po_shipment_links (
    id uuid unique not null default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,
    shipment_id uuid references public.shipments(id) on delete cascade not null,
    created_by uuid references auth.users,
    created_at timestamptz default current_timestamp not null,
    primary key (id),
    unique(purchase_order_id, shipment_id)
);

comment on table public.po_shipment_links is 'M:N junction between purchase orders and shipments. One PO can ship across multiple containers (D-14), one shipment can carry goods from multiple POs (D-15).';


-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists ix_po_shipment_links_account_id on public.po_shipment_links(account_id);
create index if not exists ix_po_shipment_links_purchase_order_id on public.po_shipment_links(purchase_order_id);
create index if not exists ix_po_shipment_links_shipment_id on public.po_shipment_links(shipment_id);


-- ========================================================
-- TRIGGERS
-- ========================================================

create or replace trigger po_shipment_links_set_user_tracking
  before insert on public.po_shipment_links
  for each row execute function public.trigger_set_user_tracking();


-- ========================================================
-- RLS
-- ========================================================

alter table public.po_shipment_links enable row level security;

revoke all on public.po_shipment_links from authenticated, service_role;

grant select, insert, delete on table public.po_shipment_links to authenticated, service_role;

-- Drop existing policies if they exist (idempotent)
drop policy if exists "po_shipment_links_select" on public.po_shipment_links;
drop policy if exists "po_shipment_links_insert" on public.po_shipment_links;
drop policy if exists "po_shipment_links_delete" on public.po_shipment_links;

create policy "po_shipment_links_select" on public.po_shipment_links
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_shipment_links_insert" on public.po_shipment_links
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );

create policy "po_shipment_links_delete" on public.po_shipment_links
  for delete to authenticated using (
    public.can_manage_purchase_orders(account_id)
  );


-- ========================================================
-- DROP UNIQUE CONSTRAINT (D-04)
-- One PO can now appear on multiple shipments (split containers)
-- ========================================================

ALTER TABLE public.shipments DROP CONSTRAINT IF EXISTS shipments_account_id_po_number_key;
