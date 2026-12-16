/*
 * Rollback for 20261127115000_restrict_inbound_mail_access.sql
 *
 * WARNING: this restores the previous access. After it runs, any member of an
 * account, whatever the role, can read, edit, insert and delete that account's
 * inbound mail (public.incoming_emails) and attachment rows
 * (public.email_attachments), and read its shipment import rows
 * (public.shipment_email_imports), through the original has_role_on_account()
 * policies; the trigger that limits a signed-in update of a mail to its status
 * column is dropped too, and so is the retry_count column (its values are lost). Use it only to back out a deploy that broke a signed-in flow (the
 * "Failed Invoices" tab of the invoice dashboard is the only one that reads or
 * writes these tables with a user session), and re-apply the migration, or an
 * equivalent, afterwards.
 *
 * Run it BEFORE supabase/rollbacks/20260630120000_shipment_email_ingestion.down.sql
 * (or any other rollback that drops incoming_emails.entity_type): the policies
 * dropped here read that column, so the column drop is refused while they exist.
 *
 * The original permissive policies were never touched by the migration and are
 * left as they are. The migration also ran REVOKE TRUNCATE on the three tables
 * from anon and authenticated. That is NOT undone here: nothing in the
 * application truncates them, and re-granting TRUNCATE (which row level security
 * does not govern) would only widen exposure.
 */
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
DROP FUNCTION IF EXISTS public.incoming_emails_guard_signed_in_update();
DROP FUNCTION IF EXISTS public.accounts_with_any_permission(text[]);
ALTER TABLE public.incoming_emails DROP COLUMN IF EXISTS retry_count;

COMMENT ON TABLE public.incoming_emails IS 'Stores raw incoming emails from various sources before they are processed.';
