-- =====================================================================
-- Fix cross-vendor data leak introduced by
-- 20260707130346_tighten_vendor_po_shipment_visibility.sql.
--
-- Bug: purchase_orders_select_vendor_role, po_line_items_select_vendor_role,
-- and shipments_select_vendor_role all check
-- has_role_on_account(shipper_account_id, 'vendor') -- i.e. "is the caller
-- ANY vendor-role member of the shipper's account" -- instead of checking
-- that the caller specifically belongs to the ASSIGNED vendor account
-- (po_lsp_assignments.lsp_account_id / vendor_relationships.vendor_account_id).
--
-- Since RLS SELECT policies are OR'd together (permissive), this let any
-- vendor-role member of a shipper's account see every OTHER vendor's
-- assigned POs and shipments on that same shipper account, as soon as at
-- least one po_lsp_assignments/vendor_relationship row existed for them.
--
-- Fix: drop these three policies outright. They are fully redundant --
-- the correctly-scoped policies already grant the same legitimate access:
--   - purchase_orders_select_assigned_lsp / po_line_items_select_assigned_lsp
--     check has_role_on_account(a.lsp_account_id) -- the SPECIFIC assigned
--     vendor account, not "any vendor role on the shipper account".
--   - shipments_select_party (via is_shipment_party()) checks
--     can_view_shipments(vendor_relationships.vendor_account_id) -- again
--     the SPECIFIC vendor account tied to that shipment's relationship.
-- Removing the buggy policies does not remove any legitimate access.
-- =====================================================================

drop policy if exists "purchase_orders_select_vendor_role" on public.purchase_orders;
drop policy if exists "po_line_items_select_vendor_role" on public.purchase_order_line_items;
drop policy if exists "shipments_select_vendor_role" on public.shipments;
