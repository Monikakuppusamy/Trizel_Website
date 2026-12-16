-- TRZ-13: Multi-PO Upload — Save RPC
-- Phase 41: Per-PO atomic upsert (header + line items) via SECURITY INVOKER PL/pgSQL
-- Apply: Dev → QA → Prod via standard migration pipeline
-- Safe: Adds public.confirm_po_upload_one(...) function; no DDL on existing tables.

-- ─────────────────────────────────────────────────────────────────────────────
-- public.confirm_po_upload_one
--
-- Atomically upserts ONE PO header + replaces all its line items.
--
-- Args:
--   p_account_id  : team account UUID (RLS scopes every operation to this account)
--   p_user_id     : invoking user UUID (passed explicitly for code clarity; auth still
--                   enforced by RLS via auth.uid() in policies)
--   p_po          : jsonb header payload — { po_number, revision, store_name, store_no,
--                                            country, currency, supplier, order_date }
--   p_line_items  : jsonb array of line-item payloads
--
-- Returns table(po_id uuid, was_insert boolean):
--   - po_id       : id of the upserted purchase_orders row
--   - was_insert  : true if the function INSERTed a new row, false if it UPDATEd
--
-- Atomicity:
--   Postgres wraps the function body in an implicit transaction. Any error during
--   line-item INSERT rolls back the header upsert — no partial state.
--
-- Path C upsert (D-01/D-02):
--   We do NOT use ON CONFLICT because Postgres treats every NULL as distinct in
--   unique constraints, so re-uploading "PO-001 with NULL revision" would insert
--   duplicates. Instead we SELECT with coalesce(revision, '') = coalesce(?, '') to
--   normalize NULL to empty-string FOR MATCHING ONLY. The persisted revision column
--   value remains NULL when no revision was provided.
--
-- INSERT vs UPDATE branch (D-08):
--   - INSERT: po_type='local_pick', status='active' (extends savePurchaseOrder posture
--             to bulk uploads). raw_file_url/raw_file_name stay NULL (D-09).
--   - UPDATE: NEVER touches po_type, status, created_at, created_by, raw_file_url,
--             raw_file_name. Manually-promoted-to-'shipped' POs and operator-edited
--             po_type='ex_china' values survive subsequent re-uploads.
--
-- Audit columns (updated_at, updated_by, last_modified):
--   Set automatically by purchase_orders_set_user_tracking and
--   purchase_orders_update_last_modified triggers — RPC does not set them explicitly.
-- ─────────────────────────────────────────────────────────────────────────────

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
  delete from public.po_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- Insert line items in input order via jsonb_array_elements (preserves array order)
  insert into public.po_line_items (
    account_id,
    purchase_order_id,
    item_no,
    supplier_item_no,
    description,
    qty,
    unit_price,
    pick_warehouse
  )
  select
    p_account_id,
    v_po_id,
    elem->>'item_no',
    elem->>'supplier_item_no',
    elem->>'description',
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,
    elem->>'pick_warehouse'
  from jsonb_array_elements(p_line_items) as elem;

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
