-- TRZ-52: Switch multi-PO upload RPC to additive merge on re-upload.
--
-- Quick task: 260427-pdv
-- Branch:     feat/trz13-multi-po-upload
-- Apply:      Dev → QA → Prod via standard migration pipeline
--
-- ─── Bug ────────────────────────────────────────────────────────────────────
-- The current `public.confirm_po_upload_one`
-- (migration 20260427230150_add_raw_file_name_to_po_upload_rpc.sql) deletes
-- every existing `public.purchase_order_line_items` row for the target PO
-- before re-inserting from the upload payload. A user re-uploading a file
-- with one new row loses every other line item on the PO. Unacceptable per
-- TRZ-52.
--
-- ─── Fix (Option B — Dedup-A: skip-if-exists on (purchase_order_id, lovisa_item_no))
-- 1. Add a partial unique index
--      idx_pol_unique_lovisa_item_no
--    on (purchase_order_id, lovisa_item_no) WHERE lovisa_item_no IS NOT NULL.
--    This enables `INSERT ... ON CONFLICT (...) DO NOTHING` and enforces
--    dedup at the constraint layer (defence in depth against concurrent
--    confirms). Partial: NULL lovisa_item_no rows are not constrained.
-- 2. Rewrite `confirm_po_upload_one` line-items section to:
--      - Compute v_sort_offset = coalesce(max(sort_order), -1) + 1 of the
--        existing line items on the PO. New rows append AFTER existing rows
--        in the UI (matches the "additive" UX expectation).
--      - INSERT line items with ON CONFLICT DO NOTHING. Rows whose
--        `lovisa_item_no` is already on the PO are SKIPPED (existing values
--        preserved unchanged). Rows whose `lovisa_item_no` is NULL always
--        insert (no dedup key available; intentional).
--      - Remove the prior DELETE.
-- All other RPC behaviour preserved verbatim from
-- 20260427230150_add_raw_file_name_to_po_upload_rpc.sql:
--   - D-01/D-02 NULL-revision normalization (Path C SELECT-then-INSERT/UPDATE)
--   - D-08 INSERT vs UPDATE branch protections (po_type, status, created_*,
--     raw_file_url unchanged on UPDATE)
--   - TRZ-57 raw_file_name latest-wins on UPDATE
--   - Canonical line-items target purchase_order_line_items with the TRZ-48
--     column mapping
-- Function signature, return type, search_path, language, and security model
-- (SECURITY INVOKER) all unchanged.
--
-- ─── Pre-flight verified ────────────────────────────────────────────────────
-- Developer must run, in every target environment, BEFORE applying:
--   SELECT purchase_order_id, lovisa_item_no, COUNT(*)
--     FROM public.purchase_order_line_items
--    WHERE lovisa_item_no IS NOT NULL
--    GROUP BY purchase_order_id, lovisa_item_no
--   HAVING COUNT(*) > 1;
-- If any rows return, the unique-index DDL below FAILS. Resolve duplicates
-- (or revise the dedup key) before proceeding.
-- Dev pre-flight on 2026-04-27: zero rows (table empty post-TRZ-48 cutover).
--
-- ─── Concurrency / correctness ─────────────────────────────────────────────
-- The unique index serializes concurrent inserts of the same
-- (purchase_order_id, lovisa_item_no): one wins, the loser's row is silently
-- dropped via ON CONFLICT DO NOTHING. Rows with NULL lovisa_item_no bypass
-- the partial index — both concurrent inserts succeed; this is correct for
-- additive semantics on rows without a natural identity.
--
-- ─── Skip-vs-update note ────────────────────────────────────────────────────
-- Dedup-A is SKIP, not UPSERT. If the user re-uploads with a CHANGED qty or
-- price for an existing lovisa_item_no, the existing row is preserved
-- unchanged. This matches the user's "preserve existing" wording explicitly.
-- If the team later wants edit-on-conflict behaviour, swap DO NOTHING for
-- DO UPDATE in a follow-up migration; the partial unique index already
-- supports it.
-- ────────────────────────────────────────────────────────────────────────────

-- 1. Partial unique index for dedup safety.
create unique index if not exists idx_pol_unique_lovisa_item_no
  on public.purchase_order_line_items (purchase_order_id, lovisa_item_no)
  where lovisa_item_no is not null;

comment on index public.idx_pol_unique_lovisa_item_no is
  'TRZ-52: enforces dedup on additive PO re-upload. Partial: NULL lovisa_item_no rows are not constrained.';

-- 2. Rewrite RPC with additive merge.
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
  v_sort_offset int;                      -- TRZ-52: append new rows after existing
begin
  -- D-01/D-02: Path C lookup with NULL-revision normalization
  select id into v_po_id
  from public.purchase_orders
  where account_id = p_account_id
    and po_number = v_po_number
    and coalesce(revision, '') = coalesce(v_revision, '');

  if v_po_id is null then
    -- INSERT branch (D-08: po_type='local_pick', status='active'; raw_file_url
    -- stays NULL per D-09; TRZ-57: raw_file_name writes from p_po).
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
    -- raw_file_url; TRZ-57 Option B: raw_file_name DOES update on each re-upload).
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

  -- TRZ-52: compute sort_order offset so new rows append AFTER existing rows.
  -- COALESCE(MAX,-1)+1 = 0 for fresh POs (no-op vs prior behaviour); = N for
  -- a PO with existing sort_order values 0..N-1.
  select coalesce(max(sort_order), -1) + 1
    into v_sort_offset
    from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- TRZ-52: ADDITIVE merge. ON CONFLICT DO NOTHING against the partial unique
  -- index idx_pol_unique_lovisa_item_no — rows whose lovisa_item_no is already
  -- on this PO are SKIPPED (existing values preserved). Rows with NULL
  -- lovisa_item_no bypass the index and always INSERT.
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
    (ord - 1 + v_sort_offset)::int                                     -- TRZ-52: append after existing rows
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord)
  on conflict (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null
    do nothing;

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
