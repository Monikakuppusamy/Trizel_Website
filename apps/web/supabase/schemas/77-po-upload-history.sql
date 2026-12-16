/*
 * -------------------------------------------------------
 * Section: PO Upload History
 *
 * TRZ-61 (quick task 260427-swi): append-only per-upload history for
 * `public.purchase_orders`. One row per confirmed upload (including the
 * first). Written by `public.confirm_po_upload_one` (schemas/76) at the end
 * of every successful confirm.
 *
 * Why a dedicated table (Option δ from PLAN):
 *   po_audit_log is field-level (field_name, old_value, new_value) and does
 *   not model multi-attribute upload events. A dedicated table gives a clean
 *   data model, a clean RLS policy, and a clean read path for the "Upload
 *   History" UI on the PO detail page. The existing audit-trail UI (status
 *   changes) remains untouched.
 *
 * Migration: 20260428015748_trz60_61_system_revision_and_upload_history.sql
 * -------------------------------------------------------
 */

create table if not exists public.po_upload_history (
    id uuid primary key default extensions.uuid_generate_v4(),
    account_id uuid references public.accounts(id) on delete cascade not null,
    purchase_order_id uuid references public.purchase_orders(id) on delete cascade not null,

    revision_number integer not null,            -- post-increment value
    raw_file_name varchar(500),                  -- nullable: matches purchase_orders.raw_file_name
    new_line_item_count integer not null default 0,
    summary text not null,

    uploaded_by uuid references auth.users on delete set null,
    uploaded_at timestamptz default current_timestamp not null,

    -- Defence-in-depth concurrency: complements the RPC's SELECT ... FOR UPDATE.
    -- If two transactions both compute revision N+1, the loser fails here.
    unique(purchase_order_id, revision_number)
);

comment on table public.po_upload_history is
  'TRZ-61: append-only history of PO uploads / re-uploads. One row per confirmed upload (including the first). Revision is the post-increment value from purchase_orders.revision_number.';


-- ========================================================
-- INDEXES
-- ========================================================

create index if not exists ix_po_upload_history_purchase_order_id
  on public.po_upload_history(purchase_order_id);
create index if not exists ix_po_upload_history_account_id
  on public.po_upload_history(account_id);


-- ========================================================
-- RLS
-- ========================================================

alter table public.po_upload_history enable row level security;

revoke all on public.po_upload_history from authenticated, service_role;

-- Append-only: SELECT + INSERT only. No UPDATE, no DELETE.
grant select, insert on table public.po_upload_history to authenticated, service_role;

create policy "po_upload_history_select" on public.po_upload_history
  for select to authenticated using (
    public.can_view_purchase_orders(account_id)
  );

create policy "po_upload_history_insert" on public.po_upload_history
  for insert to authenticated with check (
    public.can_manage_purchase_orders(account_id)
  );
