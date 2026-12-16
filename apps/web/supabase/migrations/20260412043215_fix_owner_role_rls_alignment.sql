-- Fix owner-role RLS alignment (PERM-01, PERM-02)
-- Allow users with settings.manage / purchase_orders.manage permissions
-- to update accounts and delete POs, in addition to primary account owners.
-- These changes are additive — primary owner capabilities are unchanged.

-- PERM-01: accounts_self_update — add has_permission('settings.manage') OR clause
DROP POLICY IF EXISTS accounts_self_update ON public.accounts;
CREATE POLICY accounts_self_update ON public.accounts
FOR UPDATE
  TO authenticated USING (
    (SELECT auth.uid()) = primary_owner_user_id
    OR public.has_permission(auth.uid(), id, 'settings.manage'::app_permissions)
  )
WITH CHECK (
    (SELECT auth.uid()) = primary_owner_user_id
    OR public.has_permission(auth.uid(), id, 'settings.manage'::app_permissions)
  );

-- PERM-02: purchase_orders_delete — add has_permission('purchase_orders.manage') OR clause
DROP POLICY IF EXISTS purchase_orders_delete ON public.purchase_orders;
CREATE POLICY "purchase_orders_delete" ON public.purchase_orders
  FOR DELETE TO authenticated USING (
    public.has_permission(auth.uid(), account_id, 'purchase_orders.manage'::app_permissions)
    OR public.is_account_owner(account_id)
  );

-- PERM-02: po_line_items_delete — add has_permission('purchase_orders.manage') OR clause
DROP POLICY IF EXISTS po_line_items_delete ON public.purchase_order_line_items;
CREATE POLICY "po_line_items_delete" ON public.purchase_order_line_items
  FOR DELETE TO authenticated USING (
    public.has_permission(auth.uid(), account_id, 'purchase_orders.manage'::app_permissions)
    OR public.is_account_owner(account_id)
  );
