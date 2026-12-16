/*
 * -------------------------------------------------------
 * Section: Purchase Orders — Bulk Upload RPC
 *
 * Declarative schema mirror for `public.confirm_po_upload_one`, the per-PO
 * atomic upsert called by the multi-PO upload Confirm flow
 * (apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts).
 *
 * History:
 *   - Introduced via migration 20260426145100_trz13_po_save_rpc.sql (TRZ-13 Phase 41).
 *   - Patched via migration 20260427210751_fix_po_upload_rpc_line_items_table.sql
 *     (TRZ-48, quick task 260427-m3x): redirect line-item writes from the
 *     orphan `public.po_line_items` table to the canonical
 *     `public.purchase_order_line_items` table; drop the orphan.
 *   - Patched via migration 20260427230150_add_raw_file_name_to_po_upload_rpc.sql
 *     (TRZ-57, quick task 260427-oew): write `raw_file_name` to
 *     `public.purchase_orders` on both INSERT and UPDATE branches (Option B —
 *     latest upload wins).
 *   - Patched via migration 20260427232258_fix_po_upload_rpc_additive_merge.sql
 *     (TRZ-52, quick task 260427-pdv): switch line-items section from
 *     full-replace (DELETE+INSERT) to additive merge — skip-if-exists on
 *     (purchase_order_id, lovisa_item_no) via INSERT ... ON CONFLICT
 *     DO NOTHING against partial unique index `idx_pol_unique_lovisa_item_no`
 *     (defined in schemas/70-purchase-orders-core.sql).
 *   - Patched via migration 20260428015748_trz60_61_system_revision_and_upload_history.sql
 *     (TRZ-60 + TRZ-61, quick task 260427-swi):
 *       * TRZ-60: revision becomes a system-owned monotonic counter
 *         (`revision_number` int, schemas/70). Path C lookup keyed on
 *         (account_id, po_number) only with SELECT ... FOR UPDATE for atomic
 *         concurrent re-upload serialisation. Legacy `revision` varchar
 *         column kept but no longer read; `p_po->>'revision'` ignored.
 *       * TRZ-61: write a po_upload_history entry on every confirmed upload
 *         (including the first). Summary captures count of new line items
 *         via GET DIAGNOSTICS ROW_COUNT after the additive INSERT.
 *
 * This schema file exists so future `pnpm --filter web supabase:db:diff`
 * runs do NOT regenerate any pre-TRZ-48/-57/-52/-60/-61 RPC body.
 * -------------------------------------------------------
 */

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
  v_sort_offset int;
  v_existing_rev int;
  v_new_rev int;
  v_new_line_items int;
  v_summary text;
begin
  -- TRZ-60: Path C lookup keyed by (account_id, po_number) with FOR UPDATE
  -- row lock. Legacy `revision` column intentionally NOT in the predicate;
  -- p_po->>'revision' is intentionally ignored.
  select id, revision_number
    into v_po_id, v_existing_rev
    from public.purchase_orders
   where account_id = p_account_id
     and po_number = v_po_number
   for update;

  if v_po_id is null then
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
    -- TRZ-60: increment revision_number atomically under FOR UPDATE.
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

  -- TRZ-52: compute sort_order offset so new rows append AFTER existing rows.
  select coalesce(max(sort_order), -1) + 1
    into v_sort_offset
    from public.purchase_order_line_items
   where purchase_order_id = v_po_id
     and account_id = p_account_id;

  -- TRZ-52: ADDITIVE merge into canonical purchase_order_line_items.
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
    (elem->>'qty')::int,
    (elem->>'unit_price')::numeric,
    ((elem->>'qty')::int * (elem->>'unit_price')::numeric),
    elem->>'pick_warehouse',
    (ord - 1 + v_sort_offset)::int
  from jsonb_array_elements(p_line_items) with ordinality as t(elem, ord)
  on conflict (purchase_order_id, lovisa_item_no)
    where lovisa_item_no is not null
    do nothing;

  -- TRZ-61: capture new-line-item count from the additive insert.
  get diagnostics v_new_line_items = row_count;

  -- TRZ-61: build summary and write history entry (every confirmed upload).
  if v_was_insert then
    v_summary := format('Initial upload, %s line items', v_new_line_items);
  else
    v_summary := format('%s new line item(s) added', v_new_line_items);
  end if;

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
$$ language plpgsql security invoker;

grant execute on function public.confirm_po_upload_one(uuid, uuid, jsonb, jsonb)
  to authenticated, service_role;
