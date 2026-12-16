/*
 * Fix: Allow LSP/vendor/shipper users to read accounts connected via
 * customer_relationships and vendor_relationships.
 *
 * Root cause: The lsp_all_customers_view and lsp_customers_view use
 * security_invoker=true and JOIN with the accounts table. The existing
 * accounts RLS only allows reading accounts where you are the owner,
 * a direct member, or a team member. LSP users are NOT members of their
 * customers' accounts, so the JOIN silently drops rows.
 *
 * This caused the "My Customers" page to show empty even though
 * customer_relationships existed in the database.
 */

-- Allow users to read accounts connected through customer or vendor relationships
CREATE POLICY accounts_read_via_relationships ON public.accounts
FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.user_id = (SELECT auth.uid())
    AND (
      -- LSP user can read their customer accounts
      EXISTS (
        SELECT 1 FROM public.customer_relationships cr
        WHERE cr.lsp_account_id = am.account_id
          AND cr.customer_account_id = accounts.id
      )
      OR
      -- Customer can read their LSP accounts
      EXISTS (
        SELECT 1 FROM public.customer_relationships cr
        WHERE cr.customer_account_id = am.account_id
          AND cr.lsp_account_id = accounts.id
      )
      OR
      -- Vendor/LSP can read shipper accounts they serve
      EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
        WHERE vr.vendor_account_id = am.account_id
          AND vr.shipper_account_id = accounts.id
      )
      OR
      -- Shipper can read their vendor/LSP accounts
      EXISTS (
        SELECT 1 FROM public.vendor_relationships vr
        WHERE vr.shipper_account_id = am.account_id
          AND vr.vendor_account_id = accounts.id
      )
    )
  )
);
