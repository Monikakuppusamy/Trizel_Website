-- =====================================================
-- RESTRICT: who may read, change, insert and delete inbound mail
-- (the table rows here; the attachment FILES are gated by 20261127120000_gate_email_attachments_bucket.sql)
--
-- Covers public.incoming_emails (inbound mail: sender, recipient, subject, body,
-- headers), public.email_attachments (its attachments, through the parent) and the
-- read side of public.shipment_email_imports (the sender and outcome of each
-- inbound shipment mail).
--
-- BEFORE
--   20250710120000_create_email_ingestion_schema.sql gave each of the first two
--   tables one permissive FOR ALL policy keyed on public.has_role_on_account(),
--   which is true for ANY member of the account whatever the role. A seat that
--   holds no invoice permission at all (driver, airport, delivery, viewer, plain
--   member) could therefore read, edit and delete the account's inbound mail and
--   its attachment rows, and could insert a row that the import then picks up.
--   shipment_email_imports (20260714120000) had a SELECT policy keyed the same way.
--
-- WHO LEGITIMATELY TOUCHES THESE TABLES (surveyed in apps/web, packages and
-- supabase/functions)
--   Service role, no policy applies (BYPASSRLS):
--     * app/api/email/ingest (the webhook) inserts incoming_emails and
--       email_attachments with the admin client.
--     * supabase/functions/process-incoming-emails reads and updates both with the
--       service role.
--     * app/api/cron/process-shipment-emails and its processor service read
--       incoming_emails and email_attachments and write shipment_email_imports and
--       incoming_emails with the admin client.
--   Signed-in user session, the policies below apply:
--     * GET /api/incoming-emails and PUT /api/incoming-emails/[emailId]/status,
--       used only by the "Failed Invoices" tab of the invoice dashboard
--       (failed-invoices-list.tsx): list the account's failed mail, then Retry
--       (status failed -> processing) or Dismiss (status -> ignored). The status
--       column is the only column any signed-in code writes.
--     * triggerProcessIncomingEmailsAction (non-production only) asserts
--       invoices.process, then invokes the edge function; it touches no row itself.
--   No signed-in code inserts into any of the three tables, and none reads
--   shipment_email_imports.
--
-- NEW RULES (restrictive policies, TO authenticated, AND-ed with whatever permissive
-- policy exists, including any that production holds and this repository cannot see.
-- The restrictive pattern is the one the notification-dispatch gates in
-- 20260823200016_dom124 use. The permission test honours a tenant's CUSTOM roles
-- (account_role_permissions) as public.has_permission does, which dom061's
-- public.trz_may_see (system roles only) would not, so it is the set function
-- public.accounts_with_any_permission defined below.)
--   incoming_emails SELECT, by the row's entity_type:
--     'invoice'   invoices.process or invoices.admin on the account
--     'shipment'  shipments.manage on the account
--     any other value: nobody (the column's check constraint allows only these two)
--   email_attachments SELECT: the same test, applied to the parent mail's
--     account and entity_type, so an attachment follows its parent.
--   incoming_emails and email_attachments DELETE: refused to every signed-in user
--     (USING false). No signed-in code deletes these rows (surveyed above), and a delete
--     of a mail cascades to its attachment rows and leaves the files in the bucket orphaned.
--     The service role is unaffected.
--   incoming_emails and email_attachments INSERT: refused to every signed-in user
--     (WITH CHECK false). Rows are written by the webhook and read back by the
--     processors, which download the object named in email_attachments.storage_path
--     with the service role, so a row written from a user session must never be
--     possible.
--   email_attachments UPDATE: refused to every signed-in user (USING false).
--   incoming_emails UPDATE: the same gate as SELECT, and in addition a BEFORE UPDATE
--     trigger which, when the caller is the authenticated role (or a role that inherits it), refuses any change to
--     a column other than status (and updated_at), and refuses every status change
--     except ONE transition: failed -> processing on a mail whose entity_type is
--     'invoice' (the Failed Invoices tab's Retry). It is a trigger and not a column
--     privilege because the production table grants are not in this repository.
--     The service role, the table owner and any other role are not affected.
--     Retry is also limited: at most 3 signed-in Retries per mail and not within 60
--     seconds of the mail's last change. The count lives in the new column
--     incoming_emails.retry_count (default 0), which only the trigger writes (a
--     signed-in update that touches it is refused), SQLSTATE 54000 for the cap and
--     55000 for the cooldown, so the status route can answer 429 with a plain message.
--     Each re-run is an AI extraction call on the platform key and the processors take
--     every row with status 'processing', so an unlimited Retry would let one tenant
--     keep its old failed mail in the batches indefinitely.
--     Why so narrow: the processors pick up every row with status 'processing', so a
--     signed-in user who could set that status on old or shipment mail could fill the
--     processors' batches. The email_status enum is pending, processing, processed,
--     failed; the status route also accepts 'ignored' (Dismiss), which the enum does
--     not contain, so Dismiss fails at the cast today (a separate app defect, not
--     changed here). Mapping Dismiss to 'processed' would record a failed mail as a
--     success, so it is not allowed here either; the data model needs its own value
--     (a new enum value and one more allowed transition, in its own migration).
--   shipment_email_imports SELECT: shipments.manage on the account. It has no
--     permissive write policy for authenticated, so signed-in writes are already
--     refused and nothing is added for them.
--   A mail with no account_id is visible to no end user (as before: has_role_on_account
--   of NULL is false).
--   Roles holding invoices.process or invoices.admin, measured from
--   public.role_permissions on a clean build: owner, invoice_admin,
--   invoice_processor, lsp_owner, lsp_account_manager, lsp_accounts,
--   lsp_billing_specialist. Roles holding shipments.manage: owner, lsp_owner,
--   lsp_account_manager, lsp_operations_manager, shipper_account_manager,
--   shipper_operations_coordinator.
--   invoices.process is the permission the application already asserts for handling
--   inbound mail (trigger-process-emails-action.ts) and for creating the invoice the
--   mail becomes (the invoices_insert policy). email_settings.manage is not used: it
--   belongs to the mail-box settings screen and only owner and invoice_admin hold it.
--
-- WHY A SET FUNCTION. The gate depends on two columns of the row (account_id,
-- entity_type), so it cannot be a single call per query. public.has_permission is
-- row-dependent and volatile, so a policy written with it makes two or three plpgsql
-- calls per row. accounts_with_any_permission(perms) takes only constants and returns the
-- accounts in which the CALLER holds one of them, so `account_id IN (select ...)` is
-- an uncorrelated subquery the planner evaluates once per query and hashes. It
-- answers for the caller only (auth.uid()), never for a user id passed in, so it
-- adds no oracle. It reads accounts_memberships, role_permissions and
-- account_role_permissions (active custom roles only, as dom180 has_custom_permission counts), the same sources as has_permission and
-- has_custom_permission, and the suite compares it with has_permission seat by seat.
--
-- CONSEQUENCES
--   * Nobody signed in can delete a mail or an attachment row any more, whatever the role.
--   * Seats with no invoice permission (driver, airport, delivery, viewer, plain
--     member, and the read-only invoice roles invoice_viewer, invoice_approver,
--     customer, partner, vendor, shipper_auditor, lsp_management) no longer see the
--     "Failed Invoices" list: the query returns no rows and raises no error. The
--     status route now answers 404 when it updates no row.
--   * A permission holder can still Retry a failed invoice mail (status only). It can
--     no longer edit sender, subject, body, account, type or error text of a mail,
--     cannot set any other status, cannot change the status of shipment mail at all,
--     and can no longer insert, edit or re-parent any attachment row.
--
-- WHAT IS UNAFFECTED
--   Service role and the table owner bypass row level security (none of the three
--   tables is FORCE ROW LEVEL SECURITY), so the webhook, the edge function and the
--   shipment cron are not subject to anything here, and the trigger below returns
--   at once for them. The existing permissive policies are left as they are.
--   SECURITY DEFINER functions: none in any schema reads or writes these tables (the
--   test suite asserts it; a future definer writer would skip the trigger).
--
-- GRANTS
--   No grant is added. Read from the migrations alone, none exists for authenticated
--   on incoming_emails, email_attachments or shipment_email_imports: the clean-room
--   grant bridge (domestic/migrations/grants/GRANT-BRIDGE.sql) supplies CRUD for the
--   test build, and a Supabase project normally grants ALL on a new public table
--   through default privileges. The routes above run on the signed-in client, so
--   production most likely holds them (UNVERIFIED: its grants are not in this
--   repository). TRUNCATE is revoked from anon and authenticated on all three tables,
--   because row level security does not govern it and one TRUNCATE by any seat
--   would empty every tenant's inbound mail. Nothing in the application truncates
--   these tables. REVOKE is a no-op where the privilege is absent.
--
-- NOT DONE HERE
--   * The storage bucket 'email-attachments' (20251129015738) carries a FOR ALL
--     policy keyed on has_role_on_account() for the account-id folder. That is a
--     storage.objects change with its own precondition survey and lives in
--     20261127120000_gate_email_attachments_bucket.sql, which gates the files the same way.
--   * public.usage_email_log is an outbound usage-alert log, not inbound mail, and
--     who should read it is a product question. Not changed.
--
-- Rollback: docs/migrations-rollback/20261127115000_restrict_inbound_mail_access.down.sql.
-- Run it BEFORE any rollback that drops incoming_emails.entity_type (for example
-- supabase/rollbacks/20260630120000_shipment_email_ingestion.down.sql): the policies
-- below read that column, so the column drop is refused while they exist.
-- =====================================================

-- Re-runs.
DROP POLICY IF EXISTS "incoming_emails_gate_select" ON public.incoming_emails;
DROP POLICY IF EXISTS "incoming_emails_gate_insert" ON public.incoming_emails;
DROP POLICY IF EXISTS "incoming_emails_gate_update" ON public.incoming_emails;
DROP POLICY IF EXISTS "incoming_emails_gate_delete" ON public.incoming_emails;
DROP POLICY IF EXISTS "email_attachments_gate_select" ON public.email_attachments;
DROP POLICY IF EXISTS "email_attachments_gate_insert" ON public.email_attachments;
DROP POLICY IF EXISTS "email_attachments_gate_update" ON public.email_attachments;
DROP POLICY IF EXISTS "email_attachments_gate_delete" ON public.email_attachments;
DROP POLICY IF EXISTS "shipment_email_imports_gate_select" ON public.shipment_email_imports;
DROP TRIGGER IF EXISTS incoming_emails_guard_signed_in_update ON public.incoming_emails;

-- Counts the signed-in Retries of a mail; written only by the trigger below (a signed-in caller that
-- tries to set it is refused). The service role may reset it. Existing rows start at 0.
ALTER TABLE public.incoming_emails ADD COLUMN IF NOT EXISTS retry_count integer NOT NULL DEFAULT 0;
COMMENT ON COLUMN public.incoming_emails.retry_count IS
  'Number of times a signed-in user has retried this mail (failed to processing). Maintained by incoming_emails_guard_signed_in_update, capped at 3 per mail.';

-- The accounts in which the CALLER holds any of the given permissions, through a system role
-- (role_permissions) or a tenant's ACTIVE custom role (account_custom_roles.is_active, account_role_permissions). SECURITY DEFINER so it
-- reads the permission tables whatever the caller may read; it answers only for auth.uid().
CREATE OR REPLACE FUNCTION public.accounts_with_any_permission(p_permissions text[])
RETURNS SETOF uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  select m.account_id
    from public.accounts_memberships m
   where m.user_id = (select auth.uid())
     and (exists (select 1
                    from public.role_permissions rp
                   where rp.role = m.account_role
                     and rp.permission::text = any (p_permissions))
          or exists (select 1
                       from public.account_custom_roles acr
                       join public.account_role_permissions arp
                         on arp.account_id = acr.account_id
                        and arp.role_name = acr.role_name
                      where acr.account_id = m.account_id
                        and acr.role_name = m.account_role
                        and acr.is_active is true
                        and arp.permission::text = any (p_permissions)));
$$;
COMMENT ON FUNCTION public.accounts_with_any_permission(text[]) IS
  'Accounts in which the calling user holds any of the given permissions (system or custom role). Set form of has_permission for RLS: constant arguments, so it is evaluated once per query. Answers for auth.uid() only.';
REVOKE ALL ON FUNCTION public.accounts_with_any_permission(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accounts_with_any_permission(text[]) TO authenticated, service_role;

-- ── incoming_emails ──
CREATE POLICY "incoming_emails_gate_select" ON public.incoming_emails
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((entity_type = 'invoice' and account_id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
      or (entity_type = 'shipment' and account_id in (select public.accounts_with_any_permission(array['shipments.manage']))));

-- No signed-in INSERT, see NEW RULES.
CREATE POLICY "incoming_emails_gate_insert" ON public.incoming_emails
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (false);

CREATE POLICY "incoming_emails_gate_update" ON public.incoming_emails
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING ((entity_type = 'invoice' and account_id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
      or (entity_type = 'shipment' and account_id in (select public.accounts_with_any_permission(array['shipments.manage']))))
  WITH CHECK ((entity_type = 'invoice' and account_id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
      or (entity_type = 'shipment' and account_id in (select public.accounts_with_any_permission(array['shipments.manage']))));

-- No signed-in DELETE, see NEW RULES.
CREATE POLICY "incoming_emails_gate_delete" ON public.incoming_emails
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (false);

-- A signed-in session may Retry a failed invoice mail (failed -> processing) and change nothing else.
-- SECURITY INVOKER with the search path pinned. "Signed in" means the statement runs as authenticated
-- or as a role that inherits it (pg_has_role usage, so a role granted authenticated is not a way
-- round the trigger), unless that role bypasses row level security (superuser or BYPASSRLS: the
-- service role, the table owner, a migration): those, and any definer function owned by one, return
-- at once. updated_at is allowed because set_incoming_emails_updated_at writes it on every update.
CREATE OR REPLACE FUNCTION public.incoming_emails_guard_signed_in_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF current_user = 'authenticated'
     OR (pg_has_role(current_user, 'authenticated', 'usage')
         AND NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r
                          WHERE r.rolname = current_user AND (r.rolsuper OR r.rolbypassrls))) THEN
    -- Only status (and updated_at, written by set_incoming_emails_updated_at) may differ, plus
    -- retry_count, which is checked on its own just below.
    IF (to_jsonb(NEW) - 'status' - 'updated_at' - 'retry_count')
         IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at' - 'retry_count') THEN
      RAISE EXCEPTION 'only the status of an inbound mail can be changed from a user session'
        USING ERRCODE = '42501';
    END IF;
    -- The caller never sets the counter: this trigger does, and only on a Retry.
    IF NEW.retry_count IS DISTINCT FROM OLD.retry_count THEN
      RAISE EXCEPTION 'retry_count cannot be changed from a user session'
        USING ERRCODE = '42501';
    END IF;
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      IF NOT (OLD.entity_type = 'invoice' AND OLD.status = 'failed' AND NEW.status = 'processing') THEN
        RAISE EXCEPTION 'from a user session the only status change allowed is failed to processing on an invoice mail'
          USING ERRCODE = '42501';
      END IF;
      -- At most 3 signed-in Retries per mail (each re-run is an AI extraction call).
      IF OLD.retry_count >= 3 THEN
        RAISE EXCEPTION 'retry limit reached: this email has already been retried 3 times'
          USING ERRCODE = '54000';
      END IF;
      -- And not within 60 seconds of the mail's last change.
      IF now() - OLD.updated_at < interval '60 seconds' THEN
        RAISE EXCEPTION 'retry too soon: wait a minute after the last change before retrying this email'
          USING ERRCODE = '55000';
      END IF;
      NEW.retry_count := OLD.retry_count + 1;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.incoming_emails_guard_signed_in_update() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER incoming_emails_guard_signed_in_update
  BEFORE UPDATE ON public.incoming_emails
  FOR EACH ROW
  EXECUTE FUNCTION public.incoming_emails_guard_signed_in_update();

-- ── email_attachments: read follows the parent mail; no signed-in write or delete ──
CREATE POLICY "email_attachments_gate_select" ON public.email_attachments
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (exists (
    select 1 from public.incoming_emails e
     where e.id = email_attachments.incoming_email_id
       and ((e.entity_type = 'invoice' and e.account_id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
         or (e.entity_type = 'shipment' and e.account_id in (select public.accounts_with_any_permission(array['shipments.manage']))))));

CREATE POLICY "email_attachments_gate_insert" ON public.email_attachments
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (false);

CREATE POLICY "email_attachments_gate_update" ON public.email_attachments
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (false)
  WITH CHECK (false);

CREATE POLICY "email_attachments_gate_delete" ON public.email_attachments
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (false);

-- ── shipment_email_imports: the read side (it has no permissive write policy for authenticated) ──
CREATE POLICY "shipment_email_imports_gate_select" ON public.shipment_email_imports
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (account_id in (select public.accounts_with_any_permission(array['shipments.manage'])));

-- TRUNCATE is a table privilege that row level security does not govern. See GRANTS above.
REVOKE TRUNCATE ON public.incoming_emails FROM anon, authenticated;
REVOKE TRUNCATE ON public.email_attachments FROM anon, authenticated;
REVOKE TRUNCATE ON public.shipment_email_imports FROM anon, authenticated;

COMMENT ON TABLE public.incoming_emails IS
  'Raw inbound mail before processing. Restrictive policies limit SELECT and UPDATE to invoices.process or invoices.admin (shipments.manage for entity_type shipment) on the account, refuse every signed-in INSERT and DELETE, and a trigger limits a signed-in UPDATE to failed -> processing on an invoice mail; service role is unaffected. See 20261127115000_restrict_inbound_mail_access.sql.';
