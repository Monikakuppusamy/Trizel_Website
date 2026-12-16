-- =====================================================
-- Keep account-wide notices visible to all shipper staff, without touching any permission
--
-- WHY THIS FILE EXISTS, AND WHY IT IS ALONE
--   20261127090000_restrict_notifications_read.sql lets a member read an account-wide
--   notification only if they are an owner of the account or hold notifications.view,
--   notifications.manage or notifications.dispatch on it. Measured on role_permissions of a
--   database built from every migration, only owner and the lsp_* roles hold one. Without
--   this file, every shipper-side role except owner stops seeing the account-wide notices that
--   shipper accounts receive (invoice validation results, purchase order accepted or declined,
--   invitations accepted, subscription approved) and keeps only the rows addressed to it by
--   user_id.
--
--   Sai chose "all shipper staff, as today". This file keeps that by widening the two gates
--   on public.notifications for those roles. It is its own file so that it can be dropped,
--   with its test (notifications-shipper-staff-read.test.sql) and its rollback, without
--   touching the read gate. If it is dropped, the roles below lose account-wide notices by
--   design.
--
-- IT CHANGES NO PERMISSION
--   public.role_permissions is not touched. An earlier version of this change granted
--   notifications.view to these roles there, which is global: it made the domestic helper
--   trz_may_see true for them on EVERY account (member can sit on an LSP account), and that
--   would have opened the domestic notification gates (dom064, dom066, dom115, dom124),
--   including the message-body gates on notification_dispatches and pre_alerts that #461
--   closed. Deciding which notices shipper staff see is not deciding who reads message
--   bodies. So the widening is here, on public.notifications only, and notifications.view
--   stays held by the same roles as before. notifications-shipper-staff-read.test.sql pins
--   that trz_may_see for the notifications permissions is unchanged for member and
--   invoice_processor.
--
-- WHICH ROLES (read from public.role_permissions and public.roles on a built database)
--   A seat holding one of these roles on the notification's own account:
--     invoice_admin, invoice_approver, invoice_processor, invoice_viewer,
--     shipper_account_manager, shipper_procurement_manager, shipper_operations_coordinator,
--     shipper_finance_controller, shipper_auditor,
--     member (the platform's plain team member, staff on a shipper account).
--   None of them holds any notifications permission. owner is covered by the owner clause of
--   the read gate and is not listed.
--   member is a platform role any team account can seat, so on an LSP account a plain member
--   also reads that account's account-wide notices through this gate. That is today's
--   behaviour. It is the only effect: no domestic table is opened.
--
-- WHICH ROLES ARE NOT INCLUDED, ON PURPOSE
--   customer, partner, subcontractor and lsp_viewer are outside parties or LSP seats, not
--   shipper staff, and stay without account-wide rows (rows addressed to them by user_id are
--   still readable). vendor was already excluded from account-wide rows before the gate. The
--   three field seats (lsp_driver, lsp_airport_staff, lsp_delivery_staff) are the seats the
--   gate is meant to close.
--
-- WHAT THE TWO POLICIES ARE
--   notifications_read_gate and notifications_update_gate are recreated with the predicate of
--   20261127090000 plus one more alternative inside the no-token branch: the caller holds one
--   of the roles above on the row's account. The token rule is unchanged, so a row whose link
--   mentions a token stays addressee-only for these roles too. Written with the platform
--   table public.accounts_memberships only (no trz_* helper), so REG-05 stays clean.
--   Because a restrictive policy can only narrow, the widening has to live in the restrictive
--   policy itself; this file replaces those two policies, and dropping it (see its rollback)
--   puts the stricter versions back.
-- =====================================================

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
        OR EXISTS (
          SELECT 1
            FROM public.accounts_memberships m
           WHERE m.user_id = (SELECT auth.uid())
             AND m.account_id = notifications.account_id
             AND m.account_role IN (
               'invoice_admin', 'invoice_approver', 'invoice_processor', 'invoice_viewer',
               'shipper_account_manager', 'shipper_procurement_manager', 'shipper_operations_coordinator',
               'shipper_finance_controller', 'shipper_auditor', 'member')
        )
      )
    )
  );

COMMENT ON POLICY "notifications_read_gate" ON public.notifications IS
'Restrictive read gate: a notification is readable if it is addressed to the caller (user_id), or if its link carries no token and it sits on the caller''s personal account or the caller is an owner of its account, holds notifications.view, notifications.manage or notifications.dispatch on it (system role or active custom role), or holds a shipper staff role (invoice_*, shipper_*, member) on it. Rows whose link mentions a token are addressee-only. ANDed onto the permissive select policies.';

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
        OR EXISTS (
          SELECT 1
            FROM public.accounts_memberships m
           WHERE m.user_id = (SELECT auth.uid())
             AND m.account_id = notifications.account_id
             AND m.account_role IN (
               'invoice_admin', 'invoice_approver', 'invoice_processor', 'invoice_viewer',
               'shipper_account_manager', 'shipper_procurement_manager', 'shipper_operations_coordinator',
               'shipper_finance_controller', 'shipper_auditor', 'member')
        )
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
        OR EXISTS (
          SELECT 1
            FROM public.accounts_memberships m
           WHERE m.user_id = (SELECT auth.uid())
             AND m.account_id = notifications.account_id
             AND m.account_role IN (
               'invoice_admin', 'invoice_approver', 'invoice_processor', 'invoice_viewer',
               'shipper_account_manager', 'shipper_procurement_manager', 'shipper_operations_coordinator',
               'shipper_finance_controller', 'shipper_auditor', 'member')
        )
      )
    )
  );

COMMENT ON POLICY "notifications_update_gate" ON public.notifications IS
'Restrictive update gate, same predicate as notifications_read_gate (token rule included, shipper staff roles included) in USING and WITH CHECK, so a seat that cannot read a notification cannot dismiss it either, with or without a WHERE clause.';
