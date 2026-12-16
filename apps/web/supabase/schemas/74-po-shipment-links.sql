/*
 * -------------------------------------------------------
 * Section: PO-Shipment Links Junction Table
 * M:N relationship between purchase orders and shipments
 * (Lovisa v1.6 — Phase 26: PO-Shipment Linkage)
 * -------------------------------------------------------
 */


-- ========================================================
-- TABLE
-- ========================================================

create table if not exists public.po_shipment_links (
    id uuid unique not null default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,
    shipment_id uuid references public.shipments(id) on delete cascade not null,
    created_by uuid references auth.users on delete set null,
    created_at timestamptz default current_timestamp not null,
    primary key (id),
    unique(purchase_order_id, shipment_id)
);

comment on table public.po_shipment_links is 'M:N junction between purchase orders and shipments. One PO can ship across multiple containers (D-14), one shipment can carry goods from multiple POs (D-15).';

comment on column public.po_shipment_links.account_id is 'Scopes the link to a specific account for RLS enforcement';
comment on column public.po_shipment_links.purchase_order_id is 'FK to purchase_orders — the PO side of the link';
comment on column public.po_shipment_links.shipment_id is 'FK to shipments — the shipment side of the link';


-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists ix_po_shipment_links_account_id on public.po_shipment_links(account_id);
create index if not exists ix_po_shipment_links_purchase_order_id on public.po_shipment_links(purchase_order_id);
create index if not exists ix_po_shipment_links_shipment_id on public.po_shipment_links(shipment_id);


-- ========================================================
-- TRIGGERS
-- ========================================================

-- po_shipment_links is an immutable join table — it has only `created_by`,
-- no `updated_by` / `updated_at`. The shared `public.trigger_set_user_tracking()`
-- helper assigns NEW.updated_by unconditionally on INSERT, which raises Postgres
-- error 42703 ("record \"new\" has no field \"updated_by\"") on this table.
-- We therefore use a minimal helper that only sets `created_by`.
create or replace function kit.set_created_by () returns trigger
set
  search_path = '' as $$
begin
    new.created_by := auth.uid();
    return new;
end;
$$ language plpgsql;

drop trigger if exists po_shipment_links_set_user_tracking on public.po_shipment_links;

create trigger po_shipment_links_set_created_by
  before insert on public.po_shipment_links
  for each row execute function kit.set_created_by();


-- ========================================================
-- RLS
-- ========================================================

alter table public.po_shipment_links enable row level security;

revoke all on public.po_shipment_links from authenticated, service_role;

grant select, insert, delete on table public.po_shipment_links to authenticated, service_role;

create policy "po_shipment_links_select" on public.po_shipment_links
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

-- Scoped visibility for vendor-role members: can see a link when they can
-- already see the PO side (via po_lsp_assignments) or the shipment side
-- (via the shipment's vendor_relationship_id) of that link. Additive — OR'd
-- with po_shipment_links_select above, so shipper-side access is unaffected.
-- See migration 20260710090000_tighten_vendor_po_shipment_links_visibility.sql.
create policy "po_shipment_links_select_vendor_role" on public.po_shipment_links
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = po_shipment_links.purchase_order_id
        and a.shipper_account_id = po_shipment_links.account_id
        and public.has_role_on_account(a.shipper_account_id, 'vendor')
    )
    or exists (
      select 1
      from public.shipments s
      join public.vendor_relationships vr on vr.id = s.vendor_relationship_id
      where s.id = po_shipment_links.shipment_id
        and vr.shipper_account_id = s.account_id
        and public.has_role_on_account(vr.shipper_account_id, 'vendor')
    )
  );

-- INSERT additionally allowed for callers with shipments.manage to support the
-- v1.11 shipment milestone upload eager-resolve path. Phase 42 / SHIP-07.
-- Drop+recreate (NOT ALTER POLICY) per CONTEXT D-16 — matches the project's
-- existing schema-file convention for RLS updates.
drop policy if exists "po_shipment_links_insert" on public.po_shipment_links;

create policy "po_shipment_links_insert" on public.po_shipment_links
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
    or public.can_manage_shipments(account_id)
  );

create policy "po_shipment_links_delete" on public.po_shipment_links
  for delete to authenticated using (
    public.can_manage_purchase_orders(account_id)
  );
