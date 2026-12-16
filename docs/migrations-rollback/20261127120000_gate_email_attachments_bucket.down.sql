/*
 * Rollback for 20261127120000_gate_email_attachments_bucket.sql
 *
 * WARNING: this restores the previous access. After it runs, any member of an
 * account, whatever the role, can list, download and delete that account's
 * inbound mail attachment FILES (bucket 'email-attachments') again. Use it only to
 * back out a deploy that broke a signed-in flow (none is known: the application
 * reads this bucket with the service role only), and re-apply the migration, or an
 * equivalent, afterwards.
 *
 * The helper function email_attachment_object_readable is dropped too. The index idx_email_attachments_storage_path is harmless and is left in place.
 */
DROP POLICY IF EXISTS "email_attachments_objects_select" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_select" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_insert" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_update" ON storage.objects;
DROP POLICY IF EXISTS "email_attachments_objects_gate_delete" ON storage.objects;
DROP FUNCTION IF EXISTS public.email_attachment_object_readable(text);

-- The policy exactly as 20251129015738_create_email_attachments_bucket.sql created it.
CREATE POLICY "email_attachments_policy" ON storage.objects
FOR ALL USING (
  bucket_id = 'email-attachments'
  AND (
    auth.role() = 'service_role'
    OR
    public.has_role_on_account((storage.foldername(name))[1]::uuid)
  )
)
WITH CHECK (
  bucket_id = 'email-attachments'
  AND auth.role() = 'service_role'
);
