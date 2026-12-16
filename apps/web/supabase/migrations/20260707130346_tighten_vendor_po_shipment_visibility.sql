-- =====================================================================
-- Tighten vendor-role visibility on purchase_orders and shipments.
--
-- Problem: the 'vendor' role was seeded with blanket, account-wide
-- 'purchase_orders.view' and 'shipments.view' grants, so ANY vendor-role
-- member of a shipper's account could see the shipper's ENTIRE PO book and
-- ENTIRE shipment list -- not just what's actually assigned to / shared
-- with them via po_lsp_assignments / vendor_relationships.
--
-- Separately, the existing "shipments_select" policy has an independent
-- `has_role_on_account(account_id)` clause with no role filter -- this
-- grants blanket visibility to ANY membership role (including vendor)
-- regardless of the permission grants above, so it must be narrowed too.
--
-- This migration:
--   1. Removes the blanket 'vendor' -> purchase_orders.view / shipments.view
--      grants.
--   2. Narrows the existing shipments_select policy so the blanket
--      has_role_on_account(account_id) clause no longer covers vendor-role
--      members (all other roles are unaffected).
--   3. Adds new, precisely-scoped SELECT policies (additive, permissive --
--      OR'd with existing policies) so a vendor-role member can still see:
--        - purchase_orders assigned to them via po_lsp_assignments
--        - purchase_order_line_items for those same POs
--        - shipments tied to a vendor_relationship where they hold the
--          'vendor' role on the shipper account
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Remove the over-broad blanket permission grants for 'vendor'.
-- ---------------------------------------------------------------------

delete from public.role_permissions
where role = 'vendor' and permission = 'purchase_orders.view'::public.app_permissions;

delete from public.role_permissions
where role = 'vendor' and permission = 'shipments.view'::public.app_permissions;

-- ---------------------------------------------------------------------
-- 2. Narrow the existing shipments_select policy: any-role blanket access
--    no longer applies to the 'vendor' role specifically. Everyone else
--    (owner, member, lsp_* roles, customer, etc.) is unaffected.
-- ---------------------------------------------------------------------

drop policy if exists "shipments_select" on public.shipments;

create policy "shipments_select" on public.shipments
  for select to authenticated using (
    public.has_permission(auth.uid(), account_id, 'shipments.view'::public.app_permissions)
    or (
      public.has_role_on_account(account_id)
      and not public.has_role_on_account(account_id, 'vendor')
    )
  );

-- ---------------------------------------------------------------------
-- 3a. Scoped PO visibility for vendor-role members: only POs assigned to
--     this shipper's vendor(s) via po_lsp_assignments.
-- ---------------------------------------------------------------------

create policy "purchase_orders_select_vendor_role" on public.purchase_orders
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_orders.id
        and a.shipper_account_id = purchase_orders.account_id
        and public.has_role_on_account(a.shipper_account_id, 'vendor')
    )
  );

create policy "po_line_items_select_vendor_role" on public.purchase_order_line_items
  for select to authenticated using (
    exists (
      select 1
      from public.po_lsp_assignments a
      where a.purchase_order_id = purchase_order_line_items.purchase_order_id
        and a.shipper_account_id = purchase_order_line_items.account_id
        and public.has_role_on_account(a.shipper_account_id, 'vendor')
    )
  );

-- ---------------------------------------------------------------------
-- 3b. Scoped shipment visibility for vendor-role members: only shipments
--     tied to a vendor_relationship where they hold the vendor role on
--     the shipper account.
-- ---------------------------------------------------------------------

create policy "shipments_select_vendor_role" on public.shipments
  for select to authenticated using (
    vendor_relationship_id is not null
    and exists (
      select 1
      from public.vendor_relationships vr
      where vr.id = shipments.vendor_relationship_id
        and vr.shipper_account_id = shipments.account_id
        and public.has_role_on_account(vr.shipper_account_id, 'vendor')
    )
  );
