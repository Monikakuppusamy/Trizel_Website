-- =====================================================
-- RESTRICT: signed-in writes to public.rate_card_approvals, and signed-in reads of its token
--
-- WHAT THIS CHANGES
--   1. A signed-in user (the authenticated role) can no longer INSERT, UPDATE or DELETE a row of
--      public.rate_card_approvals through the table. Three RESTRICTIVE policies are added, TO
--      PUBLIC (every role, so a permissive policy added later for anon or any other role cannot
--      open a write either), AND-ed with every permissive policy on the table:
--        rate_card_approvals_gate_insert  FOR INSERT  WITH CHECK (false)
--        rate_card_approvals_gate_update  FOR UPDATE  USING (false) WITH CHECK (false)
--        rate_card_approvals_gate_delete  FOR DELETE  USING (false)
--      The service role and the table owner (which bypass row level security) are not affected,
--      so nothing that runs as them (the definer functions, the expiry cron) is touched by PUBLIC.
--   2. The approval_token column can no longer be read with a signed-in session. Table-level
--      SELECT on the table is revoked from PUBLIC, anon and authenticated, and authenticated is
--      granted SELECT on every column EXCEPT approval_token. Rows stay visible exactly as the
--      existing SELECT policies decide; only that one column is withheld.
--   3. The view public.pending_rate_card_approvals is re-created without its approval_token
--      column (same definition otherwise, still security_invoker, same grant to authenticated),
--      and with token_expires_at added (not a secret) so the pending list can hide expired links.
--      It reads the table with the caller's rights, so with the column withheld it could not
--      keep exposing it, and a view that names an ungranted column fails for every query.
--
-- BEFORE (newest definition of each policy on the chain)
--   20250715000000_consolidated_rate_card_submission_fixes.sql
--     rate_card_approvals_insert   FOR INSERT TO authenticated WITH CHECK (true)
--     rate_card_approvals_update   FOR UPDATE TO authenticated
--                                  USING (approver_user_id = auth.uid() OR has_permission(..., 'rate_cards.manage'))
--   20250708130001_link_rate_cards_to_vendors.sql
--     rate_card_approvals_shipper_all  FOR ALL (no TO clause) USING and WITH CHECK
--                                  account_id IN (the caller's memberships)
--   so any signed-in user could insert an approval row for any rate card, any member of the
--   rate card's account could insert, change and delete that account's approval rows, and the
--   named approver could change their own row, including approval_status, approval_token,
--   token_expires_at, approval_sequence, approver_user_id and approver_email. Those writes
--   reach the same columns that public.process_rate_card_approval decides on, without going
--   through it, and a delete of an earlier approver's row removes it from the sequence check in
--   20261127130000_harden_rate_card_approval_function.sql.
--   The token: the SELECT policies (rate_card_approvals_select, _approver_view, _vendor_view and
--   _shipper_all) let any member of the rate card's account, the owner, the vendor account that
--   submitted the card and the named approver read every column of the rows they see, including
--   approval_token. processRateCardApprovalAction decides on that token alone, so reading it
--   was enough to decide the approval.
--
-- WHO LEGITIMATELY WRITES THIS TABLE (surveyed in apps/web, packages, supabase and the
-- migrations; every writer below runs as the table owner or the service role, so none is
-- subject to a policy for authenticated)
--   * public.submit_rate_card_for_approval and public.update_rate_card_approvers: SECURITY
--     DEFINER, owned by the table's owner, delete and insert the approval rows. The application calls them
--     as the signed-in user; the DELETE and INSERT happen inside the definer function.
--   * public.process_rate_card_approval: SECURITY DEFINER, updates status. The application
--     calls it through the admin (service role) client in processRateCardApprovalAction and
--     processRateCardApprovalByIdAction.
--   * app/api/cron/auto-reject-expired-rate-cards: rejects the card with the admin (service role)
--     client, then updates the card's pending approval rows to rejected. With the round-closing
--     trigger of 20261127130000_harden_rate_card_approval_function.sql the card's pending approvals
--     are already marked expired in the first request's transaction, so that second update matches
--     no row and the history says expired, not rejected. The job keeps the second update as a belt
--     for the window in which the app is deployed before that migration.
--   * Foreign key actions (ON DELETE CASCADE from rate_cards, accounts; ON DELETE SET NULL from
--     auth.users) run as the table owner.
--   No application code inserts into, updates or deletes from this table with the signed-in
--   user's client.
--
-- WHO READS THE TOKEN, AND HOW EACH ONE IS KEPT WORKING (the application change that ships
-- with this file; it must be deployed BEFORE or together with this migration, never after, or
-- the screens below fail until it is)
--   * rate-card-vendor-actions.ts, submit and update-approvers actions: read the token to email
--     the approver a link. Now read with the admin client, after the definer function (which
--     checks the caller may do it) has succeeded.
--   * rate card detail page (getRateCardById in rate-card-actions.ts): embedded the token for
--     RateCardApprovalActions. The embed no longer selects it; the component now calls
--     processRateCardApprovalByIdAction with the approval id.
--   * getPendingApprovals (the pending list, the badge, the vendor page list): read the token
--     through the view. The view no longer has it; PendingApprovalsList calls the by-id action,
--     and the vendor page link carries the approval id (the approve page accepts ?approval=).
--   * processRateCardApprovalByIdAction (new): reads the token with the admin client and ONLY
--     for the approver the row names: the row's approver_user_id is the caller's user id or, for
--     a row addressed by email only, the caller's verified email is the row's approver_email.
--     There is no manager override: holding rate_cards.approve on the account does not let a
--     user decide another approver's row (the pending list and the detail screen show the
--     buttons to the named approver only). The caller must also still be a member of the rate card's
--     account (checked in the action with two reads, the card and the membership), so a person
--     removed from the account after being named cannot decide in the app; the emailed link is a
--     separate decision. Every refusal, unknown id, decided row, caller who is not the named
--     approver or caller who has left the account, returns one error, so an id cannot be probed.
--     It then runs the same decision as the emailed link.
--   * ROWS WITH NO approver_user_id CANNOT BE DECIDED IN THE APP TODAY. The by-id action matches an
--     approver who had no account when the card was submitted by verified email, and the session
--     claims the server action sees carry no email_confirmed_at, so that branch fails closed for
--     everyone. The emailed link still works for them. Fixing it needs the project's email
--     confirmation settings (enable_confirmations, autoconfirm) checked in production first; the
--     test must not be loosened to the email alone.
--   * LIVE APPROVAL ROWS. The sibling migration 20261127130000 keeps decided approval rows (a
--     resubmitted card holds an earlier round's approved and rejected rows beside the new pending
--     ones, and the same email can appear twice). The app therefore picks the live row: status
--     pending, not expired, newest sequence (the token reads that email approvers, the detail
--     screen's own-row lookup, the signed-in approve page, getPendingApprovals), and treats an
--     approved, rejected or expired earlier row as not blocking, as the database function does (only a
--     pending earlier row blocks; a rejection expires the round's other pending rows).
--   * The signed-in approve page (/home/[account]/rate-cards/[id]/approve) reads the approval
--     with the admin client and selects NAMED columns, never the token, so its client form holds
--     no bearer; the form decides through the by-id action.
--   * The public emailed-link pages (/approve/rate-card and /approve/rate-card/[id], for
--     approvers without an account) keep the token path, which is their design: the link holder
--     already has the token. Their client form receives only the approval id, token, status,
--     approver name and role, sequence, final flag and the rate card's display fields (no
--     account ids or slugs), and the page no longer logs the row.
--   Anything else that selects the table with a signed-in client must name its columns: a
--   SELECT * (or an unqualified select in PostgREST) now fails with permission denied, because
--   one column of the table is not granted.
--
-- DEPLOY ORDER AND DEPENDENCIES
--   * App before, or with, this migration (see above). Never the migration alone first.
--   * Apply 20261127130000_harden_rate_card_approval_function.sql no later than this file: this
--     file closes the table-level routes around that function and does not redefine it.
--   * Deploy the notifications change (20261126100000_restrict_notifications_read.sql, branch
--     TS-001) together with this one. submit_rate_card_for_approval writes one notification per
--     team-member approver whose link carries that approver's approval token
--     (/rate-cards/<id>/approve?token=<token>). Removing the token column from the table does
--     not remove it from those rows. That migration's rule (lower(link) NOT LIKE '%token%' is
--     visible only to user_id = the caller, in both the read and the update gate, and the open
--     insert policy is shut) makes such rows addressee-only. Read in the TS-001 branch on 9 Nov
--     2026; this file does not enforce it, so the token is closed only when both are live.
--
-- GRANTS (production grants are not in this repository: UNVERIFIED)
--   The migration is written to be correct whether production holds table-level grants (Supabase
--   default privileges give ALL to anon and authenticated on a new public table) or column
--   grants. A column-level REVOKE does nothing while a table-level SELECT grant exists, so the
--   table-level SELECT is revoked first (which also removes any column-level SELECT held by those
--   roles), then SELECT is granted on each column except approval_token, listed from the catalogue
--   when the migration runs (no column list is hard-coded here). A second REVOKE names the token
--   column explicitly. Every statement is idempotent.
--   COLUMNS ADDED LATER are not granted: a new column is invisible to signed-in reads (and a
--   SELECT * fails) until someone runs GRANT SELECT (new_column) ON public.rate_card_approvals TO
--   authenticated in the migration that adds it.
--   INSERT, UPDATE and DELETE table privileges for authenticated are NOT touched: the policies
--   above refuse those rows. service_role is granted SELECT, INSERT, UPDATE and DELETE on the
--   table explicitly (it already holds them through default privileges; the grant makes this file
--   independent of that, and of the clean-room grant bridge, which skips tables whose authenticated
--   SELECT is granted column by column). TRUNCATE is revoked from anon and authenticated, because
--   row level security does not govern it. REVOKE is a no-op where the privilege is absent.
--   BEFORE DEPLOY, check in production, for both authenticated and anon:
--     select r, has_table_privilege(r, 'public.rate_card_approvals', 'SELECT'),
--               has_column_privilege(r, 'public.rate_card_approvals', 'approval_token', 'SELECT')
--       from unnest(array['authenticated', 'anon']) r;
--   and after deploy the table privilege must be false for both, the column privilege false for
--   both, and has_column_privilege('authenticated', ..., 'id', 'SELECT') true.
--
-- WHAT IS UNAFFECTED
--   * Which rows a signed-in user sees: the four permissive SELECT policies are left as they are.
--   * public.process_rate_card_approval: untouched. This file does not redefine it, so it does
--     not undo the hardening in 20261127130000_harden_rate_card_approval_function.sql, and that
--     file does not undo this one.
--   * The triggers on the table (dismiss_approval_notifications_trigger) are untouched.
--   * public.customer_rate_cards_with_vendor reads no token column (it aggregates id, status, email,
--     sequence and final flag) and is not changed.
--
-- Rollback: docs/migrations-rollback/20261127140000_restrict_rate_card_approvals_writes.down.sql.
--   READ ITS WARNING BEFORE USING IT: after a rollback the view carries the token again, and
--   getPendingApprovals spreads select * rows from it into client props, so EVERY pending
--   approval's token reaches the browser of anyone who can open the pending list.
-- =====================================================

-- Re-runs.
DROP POLICY IF EXISTS "rate_card_approvals_gate_insert" ON public.rate_card_approvals;
DROP POLICY IF EXISTS "rate_card_approvals_gate_update" ON public.rate_card_approvals;
DROP POLICY IF EXISTS "rate_card_approvals_gate_delete" ON public.rate_card_approvals;

-- No signed-in INSERT: rows are created inside submit_rate_card_for_approval and
-- update_rate_card_approvers (definer functions), never from a user session.
CREATE POLICY "rate_card_approvals_gate_insert" ON public.rate_card_approvals
  AS RESTRICTIVE FOR INSERT TO PUBLIC
  WITH CHECK (false);

-- No signed-in UPDATE: the decision goes through process_rate_card_approval and the expiry
-- sweep runs as the service role, so no signed-in code has a reason to change a row.
CREATE POLICY "rate_card_approvals_gate_update" ON public.rate_card_approvals
  AS RESTRICTIVE FOR UPDATE TO PUBLIC
  USING (false)
  WITH CHECK (false);

-- No signed-in DELETE: resubmission replaces the rows inside the definer functions, and a row
-- removed from a user session would drop out of the approval sequence.
CREATE POLICY "rate_card_approvals_gate_delete" ON public.rate_card_approvals
  AS RESTRICTIVE FOR DELETE TO PUBLIC
  USING (false);

-- TRUNCATE is a table privilege that row level security does not govern. See GRANTS above.
REVOKE TRUNCATE ON public.rate_card_approvals FROM anon, authenticated;

-- ── pending_rate_card_approvals without the token ──
-- Same definition as the one in force (20250827003908, security_invoker set by 20260101011854)
-- minus rca.approval_token. A view cannot lose a column through CREATE OR REPLACE, so it is
-- dropped (no CASCADE: nothing may depend on it) and created again.
DROP VIEW IF EXISTS public.pending_rate_card_approvals;

CREATE VIEW public.pending_rate_card_approvals
WITH (security_invoker = true) AS
SELECT
    rca.id,
    rca.rate_card_id,
    rc.rate_card_name,
    rc.account_id,
    -- Properly resolve vendor/partner name
    CASE
        -- Partner rate cards - get partner account name
        WHEN rc.partner_relationship_id IS NOT NULL THEN
            COALESCE(
                (SELECT name FROM public.accounts
                 WHERE primary_owner_user_id = pr.partner_user_id
                 AND is_personal_account = true),
                pr.partner_code,
                'Partner'
            )
        -- Vendor relationship rate cards
        WHEN rc.vendor_relationship_id IS NOT NULL THEN
            COALESCE(vr.vendor_name, rc.vendor_name)
        -- LSP template rate cards
        WHEN rc.vendor_account_id IS NOT NULL THEN
            (SELECT name FROM public.accounts WHERE id = rc.vendor_account_id)
        -- Fallback
        ELSE
            COALESCE(rc.vendor_name, 'Unknown')
    END as vendor_name,
    rca.approver_email,
    rca.approver_name,
    rca.approval_role,
    rca.approval_sequence,
    rca.is_final_approver,
    rca.created_at,
    rca.token_expires_at,
    -- Additional fields for UI
    rc.effective_from,
    rc.effective_to,
    rc.base_currency,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    rc.partner_relationship_id,
    -- Account info for URL generation
    sa.slug AS account_slug,
    -- Include relationship type for frontend
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN 'partner'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'vendor'
        WHEN rc.vendor_account_id IS NOT NULL THEN 'lsp'
        ELSE 'unknown'
    END as rate_card_type,
    -- Include partner/vendor account details for display
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type
                FROM public.accounts
                WHERE primary_owner_user_id = pr.partner_user_id
                AND is_personal_account = true
            ) acc)
        WHEN rc.vendor_relationship_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type
                FROM public.accounts
                WHERE id = vr.vendor_account_id
            ) acc)
        WHEN rc.vendor_account_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type
                FROM public.accounts
                WHERE id = rc.vendor_account_id
            ) acc)
        ELSE NULL
    END as vendor_account_details
FROM public.rate_card_approvals rca
JOIN public.rate_cards rc ON rca.rate_card_id = rc.id
LEFT JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
LEFT JOIN public.partner_relationships pr ON rc.partner_relationship_id = pr.id
JOIN public.accounts sa ON rc.account_id = sa.id
WHERE rca.approval_status = 'pending'
ORDER BY rca.created_at DESC;

-- A new view starts with the owner's default privileges. Read access is for signed-in users and the
-- service role only (the view has no anon use: security_invoker applies the table policies).
REVOKE ALL ON public.pending_rate_card_approvals FROM PUBLIC, anon;
GRANT SELECT ON public.pending_rate_card_approvals TO authenticated, service_role;

COMMENT ON VIEW public.pending_rate_card_approvals IS
  'Pending rate card approvals with security_invoker to respect RLS policies and vendor/partner name resolution. Carries no approval_token: the token is not readable with a signed-in session. See 20261127140000_restrict_rate_card_approvals_writes.sql.';

-- ── the token column ──
DO $do$
DECLARE
  v_cols text;
BEGIN
  -- Table-level SELECT first (it also removes any column-level SELECT these roles hold), then the
  -- token column by name for the case where a role holds it column by column only.
  REVOKE SELECT ON TABLE public.rate_card_approvals FROM PUBLIC, anon, authenticated;
  REVOKE SELECT (approval_token) ON TABLE public.rate_card_approvals FROM PUBLIC, anon, authenticated;

  -- Every column but the token, from the catalogue as it stands when this runs.
  SELECT string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum)
    INTO v_cols
    FROM pg_attribute a
   WHERE a.attrelid = 'public.rate_card_approvals'::regclass
     AND a.attnum > 0
     AND NOT a.attisdropped
     AND a.attname <> 'approval_token';

  IF v_cols IS NULL THEN
    RAISE EXCEPTION 'rate_card_approvals has no columns other than approval_token';
  END IF;

  EXECUTE format('GRANT SELECT (%s) ON TABLE public.rate_card_approvals TO authenticated', v_cols);

  -- The service role keeps the whole table (no policy applies to it, but a table privilege does).
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.rate_card_approvals TO service_role;

  -- The migration checks its own result. If either role can still read the token, a privilege reaches
  -- it by a path the REVOKEs above do not remove (for example membership of another role that holds
  -- the grant, or a grant made WITH GRANT OPTION by a role that is not the table owner). This aborts
  -- and rolls the whole migration back: find the path in information_schema.column_privileges and
  -- pg_auth_members for that role, remove it, and re-run.
  IF has_column_privilege('authenticated', 'public.rate_card_approvals', 'approval_token', 'SELECT')
     OR has_column_privilege('anon', 'public.rate_card_approvals', 'approval_token', 'SELECT') THEN
    RAISE EXCEPTION 'approval_token is still readable by authenticated or anon after the revokes: a grant reaches it by another path (inherited role membership?); migration aborted';
  END IF;
END
$do$;

COMMENT ON TABLE public.rate_card_approvals IS
  'Rate card approval rows (approver, status, token, expiry, sequence). Restrictive policies refuse every signed-in INSERT, UPDATE and DELETE; approval_token is not readable with a signed-in session (column grants). Rows are written by submit_rate_card_for_approval, update_rate_card_approvers, process_rate_card_approval and the expiry cron (service role). See 20261127140000_restrict_rate_card_approvals_writes.sql.';
