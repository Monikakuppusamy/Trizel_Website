/*
 * Fix: PO line-item quantity accepts decimals (numeric(16,2)).
 * Client requirement: qty values like 0.34, 0.08, 23.04. Still must be > 0
 * (enforced in app-layer upload validation).
 * - widen purchase_order_line_items.qty integer -> numeric(16,2)
 * - replace confirm_po_upload_one RPC qty cast ::int -> ::numeric (else
 *   '0.34'::int errors). Function body reproduced verbatim from the live
 *   definition with only the two (elem->>'qty')::int casts changed.
 * Rollback: docs/migrations-rollback/20260618064023_po_qty_decimal.down.sql
 */

alter table public.purchase_order_line_items
  alter column qty type numeric(16,2);

CREATE OR REPLACE FUNCTION public.confirm_po_upload_one(p_account_id uuid, p_user_id uuid, p_po jsonb, p_line_items jsonb)
 RETURNS TABLE(po_id uuid, was_insert boolean)
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_po_id uuid;
  v_was_insert boolean;
  v_po_number text := p_po->>'po_number';
  v_sort_offset int;
  v_existing_rev int;
  v_new_rev int;
  v_new_line_items int;
  v_summary text;
begin
  -- TRZ-60: Path C lookup keyed by (account_id, po_number) with FOR UPDATE row
  -- lock to serialise concurrent re-uploads. The legacy `revision` column is
  -- intentionally NOT in the predicate; p_po->>'revision' is intentionally
  -- ignored (RPC reads only the system counter from now on).
  select id, revision_number
    into v_po_id, v_existing_rev
    from public.purchase_orders
   where account_id = p_account_id
     and po_number = v_po_number
   for update;

  if v_po_id is null then
    -- INSERT branch — first upload, revision_number = 1 (column default).
    -- D-08 (preserved): po_type='local_pick', status='active'; raw_file_url
    -- stays NULL per D-09. TRZ-57: raw_file_name writes from p_po.
    insert into public.purchase_orders (
      account_id,
      po_number,
      store_name,
      store_number,
      country,
      currency,
      supplier,
      order_date,
      po_type,
      status,
      raw_file_name
      -- NB: legacy `revision` (varchar) intentionally NOT written — stays NULL.
      -- `revision_number` defaults to 1.
    ) values (
      p_account_id,
      v_po_number,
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
    v_new_rev := 1;
  else
    -- UPDATE branch — increment revision_number atomically (under FOR UPDATE).
    -- D-08 (preserved): NEVER touch po_type, status, created_at, created_by,
    -- raw_file_url. TRZ-57 Option B: raw_file_name DOES update each re-upload.
    -- TRZ-60: revision_number increments here.
    v_new_rev := v_existing_rev + 1;
    update public.purchase_orders
       set store_name      = p_po->>'store_name',
           store_number    = p_po->>'store_no',
           country         = p_po->>'country',
           currency        = p_po->>'currency',
           supplier        = p_po->>'supplier',
           order_date      = (p_po->>'order_date')::date,
           raw_file_name   = p_po->>'raw_file_name',
           revision_number = v_new_rev
     where id = v_po_id;

    v_was_insert := false;
  end if;

  -- TRZ-52 (preserved): compute sort_order offset so new rows append AFTER
  -- existing rows. COALESCE(MAX,-1)+1 = 0 for fresh POs (no-op).
  select coalesce(max(sort_order), -1) + 1
    into v_sort_offset
    from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- TRZ-52 (preserved): ADDITIVE merge. ON CONFLICT DO NOTHING against the
  -- partial unique index idx_pol_unique_lovisa_item_no — rows whose
  -- lovisa_item_no is already on this PO are SKIPPED (existing values
  -- preserved). NULL lovisa_item_no rows bypass the index and always INSERT.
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
    elem->>'item_no',
    elem->>'supplier_item_no',
    elem->>'description',
    (elem->>'qty')::numeric,
    (elem->>'unit_price')::numeric,
    ((elem->>'qty')::numeric * (elem->>'unit_price')::numeric),
    elem->>'pick_warehouse',
    (ord - 1 + v_sort_offset)::int
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord)
  on conflict (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null
    do nothing;

  -- TRZ-61: capture the count of newly-inserted line items via GET DIAGNOSTICS.
  -- ROW_COUNT = total payload rows minus rows skipped by ON CONFLICT.
  get diagnostics v_new_line_items = row_count;

  -- TRZ-61: build summary text. First upload reports total; re-upload reports new.
  if v_was_insert then
    v_summary := format('Initial upload, %s line items', v_new_line_items);
  else
    v_summary := format('%s new line item(s) added', v_new_line_items);
  end if;

  -- TRZ-61: write history entry (every confirmed upload, including the first).
  insert into public.po_upload_history (
    account_id,
    purchase_order_id,
    revision_number,
    raw_file_name,
    new_line_item_count,
    summary,
    uploaded_by
  ) values (
    p_account_id,
    v_po_id,
    v_new_rev,
    p_po->>'raw_file_name',
    v_new_line_items,
    v_summary,
    p_user_id
  );

  po_id := v_po_id;
  was_insert := v_was_insert;
  return next;
end;
$function$

;
