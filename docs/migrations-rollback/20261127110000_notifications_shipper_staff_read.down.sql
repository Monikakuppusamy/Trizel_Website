/*
 * Rollback for 20261127110000_notifications_shipper_staff_read.sql
 *
 * WARNING: this puts the stricter read and update gates of
 * 20261127090000_restrict_notifications_read.sql back. Shipper staff (the invoice_* and
 * shipper_* roles and the plain member role) then see only the notifications addressed to
 * them by user_id and no account-wide rows, unless they are an owner or hold a notifications
 * permission. Use it to apply that decision on purpose, not to back out a fault.
 *
 * The migration changes no permission, so there is no role_permissions change to undo.
 */
DROP POLICY IF EXISTS "notifications_read_gate" ON public.notifications;

CREATE POLICY "notifications_read_gate" ON public.notifications
  AS RESTRICTIVE
  FOR SELECT
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      lower(coalesce(link, '')) NOT LIKE '%token%'
      AND (
        account_id = (SELECT auth.uid())
        OR public.has_role_on_account(account_id, 'owner')
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.view'::public.app_permissions)
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.manage'::public.app_permissions)
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.dispatch'::public.app_permissions)
      )
    )
  );

COMMENT ON POLICY "notifications_read_gate" ON public.notifications IS
'Restrictive read gate: a notification is readable if it is addressed to the caller (user_id), or if its link carries no token and it sits on the caller''s personal account or the caller is an owner of its account or holds notifications.view, notifications.manage or notifications.dispatch on its account (system role or active custom role). Rows whose link mentions a token are addressee-only. ANDed onto the permissive select policies.';

DROP POLICY IF EXISTS "notifications_update_gate" ON public.notifications;

CREATE POLICY "notifications_update_gate" ON public.notifications
  AS RESTRICTIVE
  FOR UPDATE
  TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      lower(coalesce(link, '')) NOT LIKE '%token%'
      AND (
        account_id = (SELECT auth.uid())
        OR public.has_role_on_account(account_id, 'owner')
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.view'::public.app_permissions)
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.manage'::public.app_permissions)
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.dispatch'::public.app_permissions)
      )
    )
  )
  WITH CHECK (
    user_id = (SELECT auth.uid())
    OR (
      lower(coalesce(link, '')) NOT LIKE '%token%'
      AND (
        account_id = (SELECT auth.uid())
        OR public.has_role_on_account(account_id, 'owner')
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.view'::public.app_permissions)
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.manage'::public.app_permissions)
        OR public.has_permission((SELECT auth.uid()), account_id, 'notifications.dispatch'::public.app_permissions)
      )
    )
  );

COMMENT ON POLICY "notifications_update_gate" ON public.notifications IS
'Restrictive update gate, same predicate as notifications_read_gate (token rule included) in USING and WITH CHECK, so a seat that cannot read a notification cannot dismiss it either, with or without a WHERE clause.';
