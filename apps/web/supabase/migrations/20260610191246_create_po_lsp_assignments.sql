/*
 * -------------------------------------------------------
 * Section: Purchase Order -> LSP Assignment
 * Feature: a shipper assigns a Purchase Order to an LSP (vendor) for a chosen
 *          rate-card lane; the LSP accepts/declines; on accept a draft shipment
 *          is created downstream (handled in the application layer).
 *
 * SAFETY: This migration is PURELY ADDITIVE.
 *   - Creates ONE new enum and ONE new table.
 *   - Adds NEW, named SELECT policies to purchase_orders / purchase_order_line_items
 *     so an assigned LSP can read the PO it has been assigned (existing
 *     shipper-only policies are left untouched; permissive policies are OR'd).
 *   - Does NOT alter or drop any existing column, type, policy, or trigger.
 *
 * Rollback: docs/migrations-rollback/20260610191246_create_po_lsp_assignments.down.sql
 * -------------------------------------------------------
 */


-- ========================================================
-- ENUM TYPE
-- ========================================================

-- Assignment lifecycle. PO-level status (po_status) is intentionally NOT touched;
-- the assignment lifecycle is tracked here so existing PO filters/flows are unaffected.
create type public.po_lsp_assignment_status as enum (
  'pending',    -- shipper assigned, awaiting LSP response
  'accepted',   -- LSP accepted; ready to proceed to shipment
  'declined',   -- LSP declined (shipper may re-assign)
  'cancelled'   -- shipper withdrew the assignment (shipper may re-assign)
);


-- ========================================================
-- TABLE
-- ========================================================

create table if not exists public.po_lsp_assignments (
    id uuid unique not null default extensions.uuid_generate_v4(),

    -- The purchase order being assigned
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,

    -- Denormalized account anchors (mirrors the line-items pattern) so RLS avoids JOINs.
    -- shipper_account_id MUST equal the PO's account_id (enforced in the server action).
    shipper_account_id uuid references public.accounts(id) on delete cascade not null,
    lsp_account_id uuid references public.accounts(id) on delete cascade not null,

    -- Provenance of the choice the shipper made on the comparison screen
    vendor_relationship_id uuid references public.vendor_relationships(id) on delete set null,
    rate_card_id uuid references public.rate_cards(id) on delete set null,
    lane_pair_id uuid references public.rate_card_lane_pairs(id) on delete set null,

    -- Lifecycle
    status public.po_lsp_assignment_status not null default 'pending',
    decline_reason text,
    notes text,

    -- Who/when
    assigned_by uuid references auth.users on delete set null,
    assigned_at timestamptz default current_timestamp not null,
    responded_by uuid references auth.users on delete set null,
    responded_at timestamptz,

    -- Audit (managed by shared triggers, same as PO tables)
    created_by uuid references auth.users on delete set null,
    updated_by uuid references auth.users on delete set null,
    created_at timestamptz default current_timestamp not null,
    last_modified timestamptz default current_timestamp not null,

    primary key (id),

    -- An account cannot be assigned to itself
    constraint po_lsp_assignments_distinct_accounts check (shipper_account_id <> lsp_account_id)
);

comment on table public.po_lsp_assignments is 'Assignment of a purchase order to an LSP (vendor) for a chosen rate-card lane. Shipper assigns, LSP accepts/declines.';
comment on column public.po_lsp_assignments.shipper_account_id is 'Owning shipper account (equals purchase_orders.account_id)';
comment on column public.po_lsp_assignments.lsp_account_id is 'LSP/vendor account being assigned the PO';
comment on column public.po_lsp_assignments.rate_card_id is 'The approved rate card chosen during comparison';
comment on column public.po_lsp_assignments.lane_pair_id is 'The specific lane (origin->destination) chosen during comparison';
comment on column public.po_lsp_assignments.status is 'Assignment lifecycle: pending -> accepted | declined | cancelled';


-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists ix_po_lsp_assignments_purchase_order_id on public.po_lsp_assignments(purchase_order_id);
create index if not exists ix_po_lsp_assignments_shipper_account_id on public.po_lsp_assignments(shipper_account_id);
create index if not exists ix_po_lsp_assignments_lsp_account_id on public.po_lsp_assignments(lsp_account_id);
create index if not exists ix_po_lsp_assignments_status on public.po_lsp_assignments(status);

-- At most ONE active (pending/accepted) assignment per PO.
-- Re-assignment is allowed after a decline/cancel (those rows are excluded).
create unique index if not exists uq_po_lsp_assignments_active_per_po
  on public.po_lsp_assignments(purchase_order_id)
  where status in ('pending', 'accepted');


-- ========================================================
-- TRIGGERS (reuse shared functions, same as purchase_orders)
-- ========================================================

create trigger po_lsp_assignments_update_last_modified
  before update on public.po_lsp_assignments
  for each row execute function public.update_purchase_order_last_modified();

create trigger po_lsp_assignments_set_user_tracking
  before insert or update on public.po_lsp_assignments
  for each row execute function public.trigger_set_user_tracking();


-- ========================================================
-- RLS
-- ========================================================

alter table public.po_lsp_assignments enable row level security;

revoke all on public.po_lsp_assignments from authenticated, service_role;
grant select, insert, update, delete on table public.po_lsp_assignments to authenticated, service_role;

-- SELECT: visible to members of either the shipper account or the LSP account
-- (plus super admins, consistent with other tables).
create policy "po_lsp_assignments_select" on public.po_lsp_assignments
  for select to authenticated using (
    public.has_role_on_account(shipper_account_id)
    or public.has_role_on_account(lsp_account_id)
    or public.is_super_admin()
  );

-- INSERT: only the shipper (with PO management rights) can create an assignment.
create policy "po_lsp_assignments_insert" on public.po_lsp_assignments
  for insert to authenticated with check (
    public.can_manage_purchase_orders(shipper_account_id)
  );

-- UPDATE: the LSP responds (accept/decline) on its own account; the shipper may
-- cancel from its account. Status-transition rules are enforced in the server action.
create policy "po_lsp_assignments_update" on public.po_lsp_assignments
  for update to authenticated using (
    public.has_role_on_account(lsp_account_id)
    or public.can_manage_purchase_orders(shipper_account_id)
  ) with check (
    public.has_role_on_account(lsp_account_id)
    or public.can_manage_purchase_orders(shipper_account_id)
  );

-- DELETE: only the shipper (PO management rights / owner). Normal flow uses
-- 'cancelled' status rather than deletion.
create policy "po_lsp_assignments_delete" on public.po_lsp_assignments
  for delete to authenticated using (
    public.can_manage_purchase_orders(shipper_account_id)
  );


-- ========================================================
-- ADDITIVE cross-account read policies on existing PO tables
-- (so an assigned LSP can read the PO + its line items)
-- These are NEW, separately-named permissive SELECT policies. The existing
-- purchase_orders_select / po_line_items_select policies are NOT modified;
-- PostgreSQL ORs permissive policies, so shipper access is unchanged.
-- ========================================================

create policy "purchase_orders_select_assigned_lsp" on public.purchase_orders
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_orders.id
        and public.has_role_on_account(a.lsp_account_id)
    )
  );

create policy "po_line_items_select_assigned_lsp" on public.purchase_order_line_items
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_order_line_items.purchase_order_id
        and public.has_role_on_account(a.lsp_account_id)
    )
  );
