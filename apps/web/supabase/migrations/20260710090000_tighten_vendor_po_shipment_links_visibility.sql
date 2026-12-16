-- =====================================================================
-- Close a leftover gap from 20260707130346_tighten_vendor_po_shipment_visibility.sql.
--
-- Problem: po_shipment_links_select still gates on can_view_purchase_orders(),
-- which returns false for vendor-role members after the blanket
-- 'purchase_orders.view' grant was removed from the 'vendor' role. This left
-- vendor-role members with scoped visibility into purchase_orders and
-- shipments individually, but no visibility into the po_shipment_links join
-- rows connecting them.
--
-- Fix: add an additive, narrowly-scoped SELECT policy so a vendor-role
-- member can see a po_shipment_links row when they can already see the PO
-- side (via po_lsp_assignments) or the shipment side (via the shipment's
-- vendor_relationship_id) of that link. The existing "po_shipment_links_select"
-- policy is untouched, so shipper-side access is unaffected.
-- =====================================================================

create policy "po_shipment_links_select_vendor_role" on public.po_shipment_links
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = po_shipment_links.purchase_order_id
        and a.shipper_account_id = po_shipment_links.account_id
        and public.has_role_on_account(a.shipper_account_id, 'vendor')
    )
    or exists (
      select 1
      from public.shipments s
      join public.vendor_relationships vr on vr.id = s.vendor_relationship_id
      where s.id = po_shipment_links.shipment_id
        and vr.shipper_account_id = s.account_id
        and public.has_role_on_account(vr.shipper_account_id, 'vendor')
    )
  );
