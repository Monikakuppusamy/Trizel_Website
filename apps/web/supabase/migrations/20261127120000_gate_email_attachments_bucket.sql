-- =====================================================
-- RESTRICT: who may list, read, write and delete the attachment FILES of inbound mail
--
-- Companion to 20261127115000_restrict_inbound_mail_access.sql, which gates the
-- ROWS (public.incoming_emails, public.email_attachments). The files themselves live
-- in the private storage bucket 'email-attachments', one object per attachment, named
-- <account_id>/<incoming_email_id>/<file name> (written by app/api/email/ingest).
--
-- BEFORE
--   20251129015738_create_email_attachments_bucket.sql gave storage.objects ONE policy,
--   "email_attachments_policy", FOR ALL, with USING (bucket 'email-attachments' AND
--   (service role OR public.has_role_on_account(first path folder))) and a WITH CHECK
--   that admits the service role only. So ANY member of an account, whatever the role
--   (driver, viewer, plain member), could list, download and DELETE that account's
--   attachment files, even though the rows that describe them are now gated by
--   permission. (INSERT and UPDATE by a signed-in user were already refused by the
--   WITH CHECK.)
--
-- WHO LEGITIMATELY TOUCHES THE BUCKET (surveyed in apps/web, packages and supabase/functions;
-- every reference to 'email-attachments' is listed)
--   Service role, no policy applies (BYPASSRLS):
--     * app/api/email/ingest/route.ts uploads each attachment with the admin client.
--     * supabase/functions/process-incoming-emails downloads with the service role.
--     * the shipment processor (shipments/_lib/server/shipment-email-processor.service.ts)
--       downloads with the admin client.
--   Signed-in user session: NONE. No page, route or action lists, reads, signs a URL for,
--   uploads to, or deletes an object of this bucket. public.calculate_storage_usage reads
--   storage.objects as a SECURITY DEFINER function and is not affected by these policies.
--
-- NEW RULES
--   The old policy is dropped and replaced by:
--     * one PERMISSIVE SELECT policy for authenticated: an object is readable when
--       public.email_attachment_object_readable(name) is true. That SECURITY DEFINER
--       helper answers for the CALLER (auth.uid()) only, with the same permission rule as
--       the rows (invoices.process or invoices.admin for invoice mail, shipments.manage
--       for shipment mail, custom roles included, through accounts_with_any_permission):
--       the attachment row that names the object (email_attachments.storage_path = object
--       name) must belong to a mail of that account, and the mail's account must be the
--       object's own first path folder. An object no attachment row names is readable by
--       nobody. Because the helper is a definer, the caller needs no table privilege on
--       email_attachments or incoming_emails for a storage read to work, and the helper
--       is called ONLY for this bucket (the policies test bucket_id first, and the
--       restrictive one is written so that other buckets never reach the call's tables).
--     * RESTRICTIVE policies for authenticated on every command, scoped to this bucket
--       only (every other bucket passes through): SELECT must pass the same test, and
--       INSERT, UPDATE and DELETE are refused outright. They are AND-ed with whatever
--       permissive policy exists, including any that production holds and this
--       repository cannot see.
--   No policy is added for anon, so anon has no access.
--
-- CONSEQUENCES
--   * Seats without the permission can no longer list or download the files, and no
--     signed-in user can delete or overwrite one.
--   * Permission holders can still read the files of the mail they may read (nothing in
--     the application does so today).
--   * Index idx_email_attachments_storage_path makes the per-object lookup a point read.
--   * New function public.email_attachment_object_readable(text), executable by authenticated only.
--
-- NO PRECONDITION ON TABLE GRANTS. The restrictive SELECT policy is evaluated for a signed-in
-- read of EVERY bucket, and Postgres checks the table privileges of any table a policy reads
-- before it runs the query. A policy that read public.email_attachments directly would
-- therefore break every storage read in every bucket wherever authenticated lacks SELECT on
-- it (its grants are not in this repository). The policies call a SECURITY DEFINER function
-- instead: the only privilege the caller needs is EXECUTE on that function, which this
-- migration grants to authenticated. The pgTAP suite revokes SELECT on both tables from
-- authenticated and shows that a read in another bucket still works.
--
-- Rollback: docs/migrations-rollback/20261127120000_gate_email_attachments_bucket.down.sql
-- (restores the original policy, and with it the old access).
-- =====================================================

-- Re-runs.
DROP POLICY IF EXISTS "email_attachments_policy" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_select" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_select" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_insert" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_update" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_delete" ON storage.objects;

-- The lookup the helper makes for each object.
CREATE INDEX IF NOT EXISTS idx_email_attachments_storage_path
  ON public.email_attachments (storage_path);

-- Whether the CALLER may read the attachment file with this object name. SECURITY DEFINER so it reads
-- the two tables whatever the caller may read; it answers only for auth.uid(). search_path is empty, so
-- every name is qualified.
CREATE OR REPLACE FUNCTION public.email_attachment_object_readable(p_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  select (select auth.uid()) is not null
     and exists (
       select 1
         from public.email_attachments a
         join public.incoming_emails e on e.id = a.incoming_email_id
        where a.storage_path = p_name
          and e.account_id::text = (storage.foldername(p_name))[1]
          and ((e.entity_type = 'invoice'
                and e.account_id in (select public.accounts_with_any_permission(array['invoices.process','invoices.admin'])))
            or (e.entity_type = 'shipment'
                and e.account_id in (select public.accounts_with_any_permission(array['shipments.manage']))))
     );
$$;
COMMENT ON FUNCTION public.email_attachment_object_readable(text) IS
  'Whether the calling user (auth.uid()) may read the email-attachments object with this name: the attachment row naming it belongs to a mail of the object''s own account folder that the caller may read (invoices.process or invoices.admin for invoice mail, shipments.manage for shipment mail). Used only by the storage.objects policies for that bucket.';
REVOKE ALL ON FUNCTION public.email_attachment_object_readable(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.email_attachment_object_readable(text) TO authenticated;

CREATE POLICY "email_attachments_objects_select" ON storage.objects
  AS PERMISSIVE FOR SELECT TO authenticated
  USING (
    bucket_id = 'email-attachments'
    AND public.email_attachment_object_readable(name)
  );

CREATE POLICY "email_attachments_objects_gate_select" ON storage.objects
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id IS DISTINCT FROM 'email-attachments'
    OR public.email_attachment_object_readable(name)
  );

CREATE POLICY "email_attachments_objects_gate_insert" ON storage.objects
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (bucket_id IS DISTINCT FROM 'email-attachments');

CREATE POLICY "email_attachments_objects_gate_update" ON storage.objects
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (bucket_id IS DISTINCT FROM 'email-attachments')
  WITH CHECK (bucket_id IS DISTINCT FROM 'email-attachments');

CREATE POLICY "email_attachments_objects_gate_delete" ON storage.objects
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (bucket_id IS DISTINCT FROM 'email-attachments');
