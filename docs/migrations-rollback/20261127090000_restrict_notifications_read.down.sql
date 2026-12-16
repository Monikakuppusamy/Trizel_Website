/*
 * Rollback for 20261127090000_restrict_notifications_read.sql
 *
 * WARNING: this removes the read gate and the update gate, including the rule that
 * notification rows whose link carries an approval token are readable and updatable only
 * by the person they are addressed to. After it runs, every
 * non-vendor member of an account (field seats, lsp_viewer and the plain member role
 * included) can read and dismiss the account-level rows of public.notifications again,
 * as the permissive policies allow. It also restores the allow-all INSERT policy and the
 * authenticated EXECUTE on get_unread_notifications_count and get_pending_approvals_count. Use it only to back out a
 * deploy that broke a notification flow, and re-apply the migration (or an equivalent)
 * afterwards.
 *
 * notifications_insert is recreated from the text in the repository
 * (20250629000000_consolidated_invoice_approval_system.sql). If production's policy of
 * that name had been edited by hand, this does not restore that earlier state.
 * get_unread_notifications_count and get_pending_approvals_count get back the grant
 * 20250628120000 gave them (authenticated). The migration also revoked it from anon and PUBLIC, and this does not
 * give those back, because nothing calls the function.
 *
 * The migration creates no function and changes no domestic helper, so there is nothing else to drop.
 * The widening of the two gates for shipper staff roles is a separate migration with its own
 * rollback (20261127110000_notifications_shipper_staff_read.down.sql). Roll that one back first
 * if both are applied; the two policies are dropped here either way.
 */
DROP POLICY IF EXISTS "notifications_read_gate" ON public.notifications;
DROP POLICY IF EXISTS "notifications_update_gate" ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_denied" ON public.notifications;

DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
CREATE POLICY "notifications_insert" ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (true);

GRANT EXECUTE ON FUNCTION public.get_unread_notifications_count(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_pending_approvals_count(uuid) TO authenticated;
