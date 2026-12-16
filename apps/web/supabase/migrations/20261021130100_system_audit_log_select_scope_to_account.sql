-- =====================================================
-- FIX: public.system_audit_log was readable across tenants
--
-- system_audit_log_select (20251122051943_fix_invoice_deletion_constraints.sql)
-- allowed a read to any user holding invoices.admin on ANY account:
--
--   is_super_admin() OR EXISTS (
--     SELECT 1 FROM accounts_memberships am
--       JOIN role_permissions rp ON am.account_role = rp.role
--      WHERE am.user_id = auth.uid() AND rp.permission = 'invoices.admin')
--
-- The EXISTS never relates the membership to the audit row. Every team owner holds
-- invoices.admin, so every team owner could read every tenant's audit rows, including
-- entity_snapshot, which deleteInvoiceAction fills with the deleted invoice's
-- file_path and extracted_data. The file_path is also the object path the
-- invoice-file confused deputy (20261021130000) needs.
--
-- THE TABLE HAS NO ACCOUNT COLUMN, and adding one is not a safe change here: the
-- table is append-only evidence and the only writer is deleteInvoiceAction, which
-- records the owning account twice, in metadata.account_id and in
-- entity_snapshot.account_id. The narrowest correct predicate available is therefore:
--
--   super admin, OR a member holding invoices.admin on the account named by
--   metadata.account_id (falling back to entity_snapshot.account_id).
--
-- A row that names no account is readable by a super admin only.
--
-- Two deliberate choices:
--
--   * The comparison is done as TEXT (am.account_id::text = <json text>), never by
--     casting the JSON value to uuid. The INSERT policy only checks performed_by, so
--     metadata is caller-controlled; a malformed value cast to uuid inside a SELECT
--     policy would make every audit read raise an error for every reader.
--
--   * The permission test is the same system-role join the old policy used
--     (role_permissions), not has_permission(), so this change only narrows the old
--     predicate and cannot admit anyone it did not admit before.
--
-- The INSERT policies are untouched. Be aware that metadata.account_id is written by
-- the caller, so an authenticated user can create a row that NAMES another account
-- (it then shows up for that account's admins). That is pollution, not disclosure,
-- and tightening it needs the writer moved server-side: recorded in the PR, not done
-- here.
-- =====================================================

DROP POLICY IF EXISTS system_audit_log_select ON public.system_audit_log;

CREATE POLICY system_audit_log_select ON public.system_audit_log
FOR SELECT
TO authenticated
USING (
    public.is_super_admin()
    OR EXISTS (
        SELECT 1
        FROM public.accounts_memberships am
        JOIN public.role_permissions rp ON am.account_role = rp.role
        WHERE am.user_id = (SELECT auth.uid())
          AND rp.permission = 'invoices.admin'
          AND am.account_id::text = COALESCE(
                system_audit_log.metadata ->> 'account_id',
                system_audit_log.entity_snapshot ->> 'account_id'
              )
    )
);

COMMENT ON POLICY system_audit_log_select ON public.system_audit_log IS
  'Super admin, or a member holding invoices.admin on the account named by metadata.account_id (fallback entity_snapshot.account_id). Rows naming no account: super admin only. Compared as text on purpose. See 20261021130100_system_audit_log_select_scope_to_account.sql.';
