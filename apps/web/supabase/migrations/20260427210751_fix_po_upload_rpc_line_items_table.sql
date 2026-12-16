-- TRZ-48 follow-up: Fix multi-PO upload RPC to insert line items into the
-- canonical `public.purchase_order_line_items` table.
--
-- Quick task: 260427-m3x
-- Branch:     feat/trz13-multi-po-upload
-- Apply:      Dev → QA → Prod via standard migration pipeline
--
-- ─── Bug ────────────────────────────────────────────────────────────────────
-- The TRZ-13 multi-PO upload appeared to succeed end-to-end (RPC returned
-- (po_id, was_insert) cleanly, server action reported created/updated
-- tallies), but every PO detail page showed "No line items found" and the PO
-- list "Line Items" column reported 0 for every uploaded PO.
--
-- Root cause: two line-item tables exist in the database.
--   - Canonical table read by every consumer:
--       public.purchase_order_line_items
--       (apps/web/supabase/schemas/70-purchase-orders-core.sql:71)
--   - Orphan table written by the RPC, read by nobody:
--       public.po_line_items
--       (apps/web/supabase/migrations/20260421090900_trz13_po_upload_schema.sql:20)
--
-- The RPC `public.confirm_po_upload_one`
-- (migration 20260426145100_trz13_po_save_rpc.sql) deleted from and inserted
-- into the orphan `po_line_items`. Inserts succeeded silently — the orphan
-- has its own RLS that allows authenticated members of the account to write,
-- and its column set (`item_no`, `unit_price`, `pick_warehouse`, …) accepted
-- the payload. Readers
-- (apps/web/app/home/[account]/purchase-orders/_lib/server/po-queries.ts:14,
-- 77, 124) all query the canonical `purchase_order_line_items`, which never
-- received the rows. The bug surfaces only on read.
--
-- ─── Fix ────────────────────────────────────────────────────────────────────
-- 1. Rewrite `public.confirm_po_upload_one` so the line-items DELETE/INSERT
--    targets `public.purchase_order_line_items`. Column mapping:
--      TS payload key         → target column on purchase_order_line_items
--      ─────────────────────────────────────────────────────────────────────
--      item_no                → lovisa_item_no
--      supplier_item_no       → supplier_item_no
--      description            → description
--      qty                    → qty
--      unit_price             → price_per_unit
--      pick_warehouse         → pick_warehouse
--      (derived) qty*unit_price → total_price
--      (derived) array index  → sort_order  (via WITH ORDINALITY, 0-indexed)
--    `supplier` and `section` columns on `purchase_order_line_items` are not
--    supplied by the upload payload and remain NULL (both are nullable).
--    Audit columns (`created_by`, `updated_by`, `created_at`, `last_modified`)
--    are populated by the existing
--    `purchase_order_line_items_set_user_tracking` and
--    `purchase_order_line_items_update_last_modified` triggers; the RPC must
--    not set them explicitly. Header upsert behaviour is preserved verbatim
--    from the previous version (D-01/D-02 NULL-revision normalization,
--    D-08 INSERT-vs-UPDATE branch protections, D-09 raw_file_url/raw_file_name
--    untouched). Function signature, return type, search_path, language, and
--    security model (SECURITY INVOKER) all unchanged.
--
-- 2. Drop the orphan `public.po_line_items` table cascade. Verified by grep
--    across `apps/web/`: no application code references `po_line_items`
--    outside the original migration. The cascade removes the orphan's RLS
--    policies and indexes from migration 20260421090900_trz13_po_upload_schema.sql.
--
-- ─── Safety ─────────────────────────────────────────────────────────────────
-- All PO data uploaded to date on this feature branch is test data; no
-- production environment has consumers of `po_line_items`. The orphan table
-- has never been populated outside of TRZ-13 dev testing.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.confirm_po_upload_one(
  p_account_id uuid,
  p_user_id uuid,
  p_po jsonb,
  p_line_items jsonb
)
returns table(po_id uuid, was_insert boolean)
set search_path = ''
as $$
declare
  v_po_id uuid;
  v_was_insert boolean;
  v_po_number text := p_po->>'po_number';
  v_revision text := p_po->>'revision';  -- NULL-safe: ->> returns NULL for missing keys
begin
  -- D-01/D-02: Path C lookup with NULL-revision normalization
  select id into v_po_id
  from public.purchase_orders
  where account_id = p_account_id
    and po_number = v_po_number
    and coalesce(revision, '') = coalesce(v_revision, '');

  if v_po_id is null then
    -- INSERT branch (D-08: po_type='local_pick', status='active'; raw_file_* stay NULL per D-09)
    insert into public.purchase_orders (
      account_id,
      po_number,
      revision,
      store_name,
      store_number,
      country,
      currency,
      supplier,
      order_date,
      po_type,
      status
    ) values (
      p_account_id,
      v_po_number,
      v_revision,
      p_po->>'store_name',
      p_po->>'store_no',
      p_po->>'country',
      p_po->>'currency',
      p_po->>'supplier',
      (p_po->>'order_date')::date,
      'local_pick',
      'active'
    )
    returning id into v_po_id;

    v_was_insert := true;
  else
    -- UPDATE branch (D-08: NEVER touch po_type, status, created_at, created_by,
    -- raw_file_url, raw_file_name)
    update public.purchase_orders
       set store_name = p_po->>'store_name',
           store_number = p_po->>'store_no',
           country = p_po->>'country',
           currency = p_po->>'currency',
           supplier = p_po->>'supplier',
           order_date = (p_po->>'order_date')::date
     where id = v_po_id;

    v_was_insert := false;
  end if;

  -- SAVE-02: full-replace line items under purchase_order_id (RLS-scoped via account_id)
  -- TRZ-48 fix: target canonical purchase_order_line_items (was: orphan po_line_items)
  delete from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- Insert line items in input order via jsonb_array_elements WITH ORDINALITY
  -- (preserves array order via sort_order = ord-1 for 0-indexed positions).
  insert into public.purchase_order_line_items (
    account_id,
    purchase_order_id,
    lovisa_item_no,
    supplier_item_no,
    description,
    qty,
    price_per_unit,
    total_price,
    pick_warehouse,
    sort_order
  )
  select
    p_account_id,
    v_po_id,
    elem->>'item_no',                                                  -- TS sends 'item_no'  → 'lovisa_item_no'
    elem->>'supplier_item_no',
    elem->>'description',
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,                                    -- TS sends 'unit_price' → 'price_per_unit'
    ((elem->>'qty')::int * (elem->>'unit_price')::numeric),            -- derived total_price
    elem->>'pick_warehouse',
    (ord - 1)::int                                                     -- 0-indexed sort_order from ordinality
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord);

  po_id := v_po_id;
  was_insert := v_was_insert;
  return next;
end;
$$ language plpgsql security invoker;

-- D-05: SECURITY INVOKER (NOT DEFINER) — RLS still enforces account_id scope on every
-- operation inside the function; the wrapper's has_permission re-check is the auth
-- layer, RLS is the defense in depth.

grant execute on function public.confirm_po_upload_one(uuid, uuid, jsonb, jsonb)
  to authenticated, service_role;

-- ─── Drop orphan po_line_items table ────────────────────────────────────────
-- CASCADE removes the orphan's RLS policies and indexes from
-- migration 20260421090900_trz13_po_upload_schema.sql. No production reads.

drop table if exists public.po_line_items cascade;
