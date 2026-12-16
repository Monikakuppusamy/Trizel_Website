-- =====================================================
-- Restrict who can READ account notifications (public.notifications)
--
-- WHAT THIS CHANGES
--   Until now notifications_select (20251209120755_fix_vendor_notifications_visibility.sql)
--   let any non-vendor member of an account read every account-level notification row,
--   including its title and body. Field seats (lsp_driver, lsp_airport_staff,
--   lsp_delivery_staff), lsp_viewer and the plain `member` role could read the notices
--   the app posts to an account, such as rate-card and invoice-approval messages.
--
--   This migration adds one RESTRICTIVE select policy on public.notifications. A row is
--   readable only if ONE of these holds:
--
--     1. it is addressed to the caller (user_id = auth.uid()), whatever the caller's role;
--     2. its link carries no token (see below) AND it sits on the caller's own personal
--        account (account_id = auth.uid());
--     3. its link carries no token AND the caller holds the owner role on the account the
--        row belongs to (see OWNER CLAUSE below), or holds notifications.view,
--        notifications.manage or notifications.dispatch on that account, through a system
--        role or an active tenant custom role.
--
--   (2) is the personal-account test written out (account_id = auth.uid()); (3) is the
--   platform's own public.has_permission(auth.uid(), account_id, permission), asked once
--   for each of the three permissions.
--
-- OWNER CLAUSE
--   The owner role holds the notifications triple in public.role_permissions only because
--   a domestic migration (dom061) inserted those pairs, and the domestic reverse
--   (REVERSE.sql) deletes exactly those pairs. A gate that asked for the permission alone
--   would stop showing an account's own owner its account-wide notices after a domestic
--   reverse. So the owner role on the account always reads (and dismisses) account-wide
--   rows, through the platform's public.has_role_on_account, whatever role_permissions holds.
--   The token rule still applies to the owner.
--
-- PLATFORM HELPERS ONLY, NOT THE DOMESTIC trz_* HELPERS
--   The two policies use public.has_permission, not public.trz_may_see or
--   public.trz_has_any_custom, for two reasons.
--     * REG-05 (sec_outside_party_seat) lists the 64 tables whose policies may call the
--       domestic helpers. notifications is a platform table and is not on that list, so
--       calling them here would fail REG-05 unless the table were added to it.
--     * The domestic reverse (REVERSE.sql) drops trz_may_see and trz_has_any with CASCADE.
--       A policy that called them would be dropped with them, and a domestic reverse would
--       quietly leave notifications without these gates. A policy written with platform
--       helpers survives it.
--   public.has_permission counts SYSTEM roles (public.role_permissions) and ACTIVE tenant
--   custom roles (public.account_custom_roles with public.account_role_permissions, through
--   public.has_custom_permission, dom180 and dom181), so a custom role that holds
--   notifications.view keeps its notifications, and a switched-off custom role grants
--   nothing. No new function is created.
--
-- ROWS THAT CARRY A TOKEN IN THEIR LINK ARE FOR THE ADDRESSEE ONLY
--   submit_rate_card_for_approval writes one row per approver whose link holds that
--   approver's approval token, format('/rate-cards/%s/approve?token=%s', ...). Holding the
--   token is enough to act on the approval, so such a row must be readable, and
--   updatable, only by the person it is addressed to. DEPENDENCY: the claim that only the
--   addressee holds the token is true only once #469 is also in. #469 removes the signed-in
--   column grant on rate_card_approvals.approval_token. On this change alone the token column
--   is still reachable through the existing rate_card_approvals policies, so this change and
--   #469 are to ship together (see the #468/#469 note). The check is
--   lower(coalesce(link, '')) NOT LIKE '%token%', which does not depend on the
--   '?token=' spelling: it also covers '&token=', upper-case TOKEN and an encoded 'token%3D'.
--   It is a deliberately wide net (any link mentioning "token" is addressee-only).
--   Shapes found in the migrations: that one format() string, in the versions
--   20250823011111, 20250826085846, 20251202084246, 20251202103546, 20251209113148 and
--   20260218134018. The two 20250729* versions put the token in a data column that
--   the table does not have, and the application inserts no link with a token. The
--   approval function and its grants are NOT changed here.
--
-- WHY THE NOTIFICATIONS TRIPLE
--   public.role_permissions, measured on a database built from every migration, gives
--   those three permissions to: owner, lsp_owner, lsp_account_manager,
--   lsp_operations_manager, lsp_management, lsp_accounts and lsp_billing_specialist.
--   No other role holds any of them. The domestic gates (dom064 notification_configs,
--   dom115, dom124 notification_dispatches) already treat the same triple as "may work
--   with notifications".
--
-- THE SAME GATE ON UPDATE
--   An UPDATE with no WHERE and no RETURNING needs no SELECT right, so PostgreSQL never
--   applies a select policy to it. A seat that cannot read the table could still run
--   `UPDATE public.notifications SET dismissed = true` and dismiss every account row it
--   can see through the permissive update policies. A second RESTRICTIVE policy,
--   notifications_update_gate, applies the same predicate (token rule included) to UPDATE
--   in USING and WITH CHECK. Dismissing a row addressed to yourself, dismissing account rows as one of
--   the seven roles, and the bell's dismiss-by-id all pass it unchanged.
--
-- INSERT FROM A USER SESSION IS CLOSED
--   notifications_insert was permissive WITH CHECK (true) for authenticated. It is inert
--   only while authenticated holds no INSERT grant, which is true for a build from the
--   migrations and UNVERIFIED for production. It is dropped and replaced by a restrictive
--   INSERT policy WITH CHECK (false) TO authenticated, which also holds against a
--   permissive policy created by hand. Service sessions and SECURITY DEFINER functions are
--   not subject to a policy written TO authenticated, so every writer the app uses keeps
--   working. The one writer that used a signed-in client, RateCardImpactService
--   (rate-card-impact.service.ts), is handed the admin client by its only caller,
--   saveTemplateWithVersionAction, after that action's permission and ownership checks; the
--   action's changeSummary, which lands in the notification body, is capped at 500 characters.
--
-- AN UNUSED FUNCTION IS CLOSED
--   get_unread_notifications_count(p_user_id) is SECURITY DEFINER, took any user id and
--   was executable by anon and authenticated, so any caller could ask for another user's
--   unread count. Nothing in the app or the database calls it (only the generated type
--   files mention it), so EXECUTE is revoked from public, anon and authenticated.
--   service_role keeps it.
--
-- A SECOND UNUSED COUNT FUNCTION IS CLOSED
--   get_pending_approvals_count(p_user_id) (20250628120000) has the same shape: SECURITY
--   DEFINER, any user id, no caller check, executable by authenticated and by default
--   privileges, and it returns the number of pending invoice approvals addressed to
--   another user's email address. Nothing in the application or the database calls it (the
--   generated type files and two handover documents mention it), so EXECUTE is revoked from
--   public, anon and authenticated. service_role keeps it.
--
-- WHAT IS NOT TOUCHED
--   * Other writes. Service sessions (service_role, the admin client the server actions use)
--     and SECURITY DEFINER functions are not subject to a policy written TO authenticated.
--   * The permissive policies. A restrictive policy is ANDed onto them, so nothing is
--     widened and nothing another migration wrote is dropped or reordered, apart from the
--     permissive notifications_insert named above.
--   * Notifications addressed to a user (user_id) stay readable by that user in any role:
--     the invoice-approval and rate-card-approval functions address their messages that
--     way, and so does the user dashboard.
--
-- EFFECT TO KNOW BEFORE DEPLOY
--   Roles that hold none of the three permissions (member, invoice_*, shipper_*,
--   customer, partner, subcontractor, lsp_viewer, lsp_driver, lsp_airport_staff,
--   lsp_delivery_staff) no longer see the team-account notification bell's account-level
--   rows. They still see rows addressed to them by user_id.
--   The shipper staff roles (invoice_*, shipper_* and member) keep today's behaviour through a
--   SEPARATE migration, 20261127110000_notifications_shipper_staff_read.sql, which widens
--   the two gates below for those roles on their own account (Sai's choice: all shipper
--   staff, as today). It changes no permission, only these two policies, and it is its own
--   file so it can be dropped without touching this one.
-- =====================================================

-- Cost note: auth.uid() is wrapped in (SELECT ...) so it is evaluated once per query. has_permission takes the row's
-- account_id, a per-row argument, so each call is a correlated subplan evaluated per row, not once per query.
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

DROP POLICY IF EXISTS "notifications_insert" ON public.notifications;
DROP POLICY IF EXISTS "notifications_insert_denied" ON public.notifications;

CREATE POLICY "notifications_insert_denied" ON public.notifications
  AS RESTRICTIVE
  FOR INSERT
  TO authenticated
  WITH CHECK (false);

COMMENT ON POLICY "notifications_insert_denied" ON public.notifications IS
'No signed-in session inserts notifications. Writers are service sessions and SECURITY DEFINER functions, which are not subject to a policy written TO authenticated.';

REVOKE EXECUTE ON FUNCTION public.get_unread_notifications_count(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_pending_approvals_count(uuid) FROM PUBLIC, anon, authenticated;
