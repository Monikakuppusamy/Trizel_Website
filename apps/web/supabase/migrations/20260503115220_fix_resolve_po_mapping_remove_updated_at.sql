-- Fix: resolve_po_mapping referenced public.shipments.updated_at, which does
-- not exist. The shipments table tracks modification time via `last_modified`,
-- auto-set by the shipments_update_last_modified BEFORE UPDATE trigger.
-- Caught by Phase 46 PgTAP suite (plan 46-07) execution after the corrective
-- po_status→status fix landed.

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
  v_po_number text;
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

  -- 3. Validate the PO belongs to the account and read po_number
  select account_id, po_number, status::text
    into v_po_account, v_po_number, v_po_status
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

  -- 4. Update the shipment row — clear raw_po_reference, set po_number, flip status.
  -- last_modified is auto-set by the shipments_update_last_modified trigger.
  update public.shipments
  set
    po_number = v_po_number,
    po_link_status = 'matched'::public.shipment_po_link_status,
    raw_po_reference = null,
    updated_by = auth.uid()
  where id = p_shipment_id
    and account_id = p_account_id;

  -- 5. Insert the junction row idempotently. The ONLY UNIQUE on
  --    public.po_shipment_links is (purchase_order_id, shipment_id) —
  --    account_id is denormalized for RLS scoping, NOT in the unique tuple.
  insert into public.po_shipment_links (account_id, purchase_order_id, shipment_id)
  values (p_account_id, p_purchase_order_id, p_shipment_id)
  on conflict (purchase_order_id, shipment_id) do nothing;
end;
$$;

grant execute on function public.resolve_po_mapping(uuid, uuid, uuid) to authenticated;
