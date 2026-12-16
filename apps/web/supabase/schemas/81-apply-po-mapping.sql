/*
 * -------------------------------------------------------
 * Section: Apply PO Mapping (shared helper)
 * Phase 47 (v1.12) — Auto-Link Validation + UAT + Deploy
 *
 * Single source of truth for the data mutation that links a shipment to
 * a purchase order. Called from two places:
 *   1. public.resolve_po_mapping (Phase 46) — user-facing manual resolve
 *      via the /unmatched-pos mapping view. Caller is gated by
 *      has_permission(..., 'shipments.manage') BEFORE delegating here.
 *   2. kit.trg_purchase_orders_auto_link_shipments() (schema 78) — Path A
 *      auto-link triggered when a PO row is inserted or its po_number
 *      updated. Trigger filters Unmatched shipments via SQL predicate;
 *      no per-row permission check (the upstream PO-insert call already
 *      passed purchase_orders.manage).
 *
 * Why no permission check inside this helper (D-05): account_id equality
 * is enforced via (a) step 1's account-scoped lookup of po_number, which
 * RAISEs if the PO doesn't belong to p_account_id, and (b) step 2's
 * UPDATE WHERE clause's account_id = p_account_id. Both call sites
 * pre-validate account scope.
 *
 * Why this helper does NOT set shipments.updated_by (D-09): auth.uid()
 * inside the trigger path is the PO uploader, not the shipment editor.
 * resolve_po_mapping sets updated_by itself before delegating, so the
 * user-path retains its updated_by audit trail.
 *
 * Schema number 81: Phase 46 already shipped 80-resolve-po-mapping.sql.
 * 81 is the next free slot (verified via RESEARCH §2).
 * -------------------------------------------------------
 */

create or replace function kit.apply_po_mapping(
  p_account_id uuid,
  p_shipment_id uuid,
  p_purchase_order_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_po_number text;
begin
  -- 1. Account-scoped lookup of po_number. RAISEs if the PO does not
  --    exist or belongs to a different account — closes the cross-tenant
  --    hole even though the helper has no permission gate.
  select po_number
    into v_po_number
    from public.purchase_orders
   where id = p_purchase_order_id
     and account_id = p_account_id;

  if v_po_number is null then
    raise exception 'apply_po_mapping: purchase order % not found in account % (or has NULL po_number)',
      p_purchase_order_id, p_account_id;
  end if;

  -- 2. Update the shipment row — clear raw_po_reference, set po_number,
  --    flip status. account_id equality in WHERE prevents cross-tenant
  --    writes even if a stale p_shipment_id is passed.
  --    Deliberately does NOT set updated_by (D-09 — trigger path);
  --    callers that want updated_by set must do it themselves before
  --    delegating here (resolve_po_mapping does this).
  update public.shipments
     set po_number = v_po_number,
         po_link_status = 'matched'::public.shipment_po_link_status,
         raw_po_reference = null
   where id = p_shipment_id
     and account_id = p_account_id;

  -- 3. Insert junction row idempotently. Unique constraint on
  --    (purchase_order_id, shipment_id) backs ON CONFLICT.
  insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
  values (p_account_id, p_purchase_order_id, p_shipment_id)
  on conflict (purchase_order_id, shipment_id) do nothing;
end;
$$;

-- authenticated needed because the trigger fires under the authenticated
-- session that inserted the PO. SECURITY DEFINER means execution runs
-- with the function-owner's privileges regardless of the caller.
grant execute on function kit.apply_po_mapping(uuid, uuid, uuid) to authenticated, service_role;
