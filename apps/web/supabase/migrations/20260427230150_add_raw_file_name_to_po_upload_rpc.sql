-- TRZ-57: Persist raw_file_name on the PO upload RPC.
--
-- Quick task: 260427-oew
-- Branch:     feat/trz13-multi-po-upload
-- Apply:      Dev → QA → Prod via standard migration pipeline
--
-- ─── Bug ────────────────────────────────────────────────────────────────────
-- The "File" field on the PO detail page renders '—' for every uploaded PO.
-- The column `public.purchase_orders.raw_file_name varchar(500)` already
-- exists (apps/web/supabase/schemas/70-purchase-orders-core.sql:43), but
-- prior versions of `public.confirm_po_upload_one` intentionally held it
-- NULL on both INSERT and UPDATE (TRZ-13 Phase 41 D-09; reaffirmed in
-- 20260427210751_fix_po_upload_rpc_line_items_table.sql lines 121–122
-- "NEVER touch po_type, status, created_at, created_by, raw_file_url,
-- raw_file_name").
--
-- ─── Fix (Option B — latest upload wins) ────────────────────────────────────
-- Patch `confirm_po_upload_one` so:
--   - INSERT branch writes `raw_file_name` from `p_po->>'raw_file_name'`.
--   - UPDATE branch overwrites `raw_file_name` on every re-upload.
-- This is Option B. Rationale: the user-facing intent of TRZ-57 is to make
-- the "File" field on the PO detail page useful — they expect to see the
-- filename of the most recent upload. Option A (preserve the original
-- filename on UPDATE) would leave the field stale: an Excel re-upload from
-- a renamed file would still display the old name. Option B aligns the
-- field with user expectation.
--
-- All other RPC behaviour preserved verbatim from
-- 20260427210751_fix_po_upload_rpc_line_items_table.sql:
--   - D-01/D-02 NULL-revision normalization (Path C SELECT-then-INSERT/UPDATE).
--   - D-08 INSERT vs UPDATE branch protections (po_type, status, created_*,
--     raw_file_url all unchanged).
--   - Canonical line-items target `purchase_order_line_items` with the
--     TRZ-48 column mapping and `WITH ORDINALITY` sort_order.
-- Function signature, return type, search_path, language, and security
-- model (SECURITY INVOKER) all unchanged.
--
-- ─── Safety ─────────────────────────────────────────────────────────────────
-- No schema change required — column already exists. The TS payload at
-- po-upload-actions.ts adds `raw_file_name` to the `p_po` jsonb; existing
-- jsonb keys for header fields are unchanged. Existing PO rows on the
-- feature branch keep their NULL `raw_file_name` until they are re-uploaded.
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
    -- INSERT branch (D-08: po_type='local_pick', status='active'; raw_file_url
    -- stays NULL per D-09; TRZ-57: raw_file_name now writes from p_po).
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
      status,
      raw_file_name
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
      'active',
      p_po->>'raw_file_name'
    )
    returning id into v_po_id;

    v_was_insert := true;
  else
    -- UPDATE branch (D-08: NEVER touch po_type, status, created_at, created_by,
    -- raw_file_url; TRZ-57 Option B: raw_file_name DOES update on each re-upload
    -- so the detail page's "File" field reflects the most recent upload).
    update public.purchase_orders
       set store_name = p_po->>'store_name',
           store_number = p_po->>'store_no',
           country = p_po->>'country',
           currency = p_po->>'currency',
           supplier = p_po->>'supplier',
           order_date = (p_po->>'order_date')::date,
           raw_file_name = p_po->>'raw_file_name'
     where id = v_po_id;

    v_was_insert := false;
  end if;

  -- TRZ-48: full-replace line items into canonical purchase_order_line_items
  -- (was: orphan po_line_items prior to migration 20260427210751).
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
