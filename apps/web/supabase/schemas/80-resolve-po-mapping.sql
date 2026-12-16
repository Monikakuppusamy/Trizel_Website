/*
 * -------------------------------------------------------
 * Section: Resolve PO Mapping
 * SECURITY DEFINER function powering the manual mapping/resolution view.
 * Atomically: (1) checks shipments.manage permission, (2) validates the
 * shipment + PO belong to the account and the shipment is in a
 * resolvable state, (3) sets shipments.updated_by = auth.uid() (manual
 * resolve is a user-attributable mutation), (4) delegates the actual
 * UPDATE + junction-row INSERT to kit.apply_po_mapping (Phase 47, schema
 * 81 — single source of truth shared with the auto-link trigger).
 * (Lovisa v1.12 — Phase 46 created; Phase 47 refactored body to delegate)
 * -------------------------------------------------------
 */

create or replace function public.resolve_po_mapping(
  p_account_id uuid,
  p_shipment_id uuid,
  p_purchase_order_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current_status public.shipment_po_link_status;
  v_shipment_account uuid;
  v_po_account uuid;
  v_po_status text;
begin
  -- 1. Permission gate — FIRST, before any read/write that could leak data
  if not public.has_permission(auth.uid(), p_account_id, 'shipments.manage'::public.app_permissions) then
    raise exception 'Access denied: shipments.manage required';
  end if;

  -- 2. Validate the shipment belongs to the account and is currently resolvable
  select account_id, po_link_status
    into v_shipment_account, v_current_status
  from public.shipments
  where id = p_shipment_id;

  if v_shipment_account is null then
    raise exception 'Shipment % not found', p_shipment_id;
  end if;

  if v_shipment_account <> p_account_id then
    raise exception 'Shipment does not belong to account %', p_account_id;
  end if;

  if v_current_status not in ('unmatched'::public.shipment_po_link_status,
                              'no_po'::public.shipment_po_link_status) then
    raise exception 'Shipment is not in a resolvable state (current: %)', v_current_status;
  end if;

  -- 3. Validate the PO belongs to the account; refuse to map to closed POs.
  select account_id, status::text
    into v_po_account, v_po_status
  from public.purchase_orders
  where id = p_purchase_order_id;

  if v_po_account is null then
    raise exception 'Purchase order % not found', p_purchase_order_id;
  end if;

  if v_po_account <> p_account_id then
    raise exception 'Purchase order does not belong to account %', p_account_id;
  end if;

  if v_po_status = 'closed' then
    raise exception 'Cannot map shipment to a closed purchase order';
  end if;

  -- 4. Set updated_by on the shipment BEFORE delegating to the helper.
  --    Manual resolve is a user-attributable mutation; the helper itself
  --    deliberately does not set updated_by (D-09) because the trigger
  --    path's auth.uid() is the PO uploader, not the shipment editor.
  update public.shipments
     set updated_by = auth.uid()
   where id = p_shipment_id
     and account_id = p_account_id;

  -- 5. Delegate the UPDATE + junction-row INSERT to the shared helper.
  perform kit.apply_po_mapping(p_account_id, p_shipment_id, p_purchase_order_id);
end;
$$;

grant execute on function public.resolve_po_mapping(uuid, uuid, uuid) to authenticated;
