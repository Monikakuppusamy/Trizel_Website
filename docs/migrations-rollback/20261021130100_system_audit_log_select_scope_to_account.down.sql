/*
 * ROLLBACK for 20261021130100_system_audit_log_select_scope_to_account.sql
 * Restores the policy exactly as 20251122051943_fix_invoice_deletion_constraints.sql
 * created it.
 *
 * Rolling back reopens the cross-tenant read: every user holding invoices.admin on any
 * account (every team owner) can again read every tenant's audit rows, including the
 * file_path and extracted_data of deleted invoices.
 */
drop policy if exists system_audit_log_select on public.system_audit_log;

create policy system_audit_log_select on public.system_audit_log
for select
to authenticated
using (
    public.is_super_admin() or
    exists (
        select 1
        from public.accounts_memberships am
        join public.role_permissions rp on am.account_role = rp.role
        where am.user_id = auth.uid()
        and rp.permission = 'invoices.admin'
    )
);
