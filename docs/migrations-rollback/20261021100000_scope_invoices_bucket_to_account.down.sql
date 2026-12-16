/*
 * ROLLBACK for 20261021100000_scope_invoices_bucket_to_account.sql
 * Restores the four original `invoices` bucket policies from
 * 20251002133832_create_invoices_storage_bucket.sql.
 *
 * WARNING: the restored policies grant every signed-in user of every tenant
 * read, overwrite and delete on every tenant's invoice files. Roll back only
 * to recover from a confirmed outage of legitimate uploads, and re-apply the
 * forward migration (or a corrected one) as soon as the cause is fixed.
 */
drop policy if exists "invoices_upload" on storage.objects;
drop policy if exists "invoices_select" on storage.objects;
drop policy if exists "invoices_update" on storage.objects;
drop policy if exists "invoices_delete" on storage.objects;

CREATE POLICY "invoices_upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);

CREATE POLICY "invoices_select"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);

CREATE POLICY "invoices_update"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
)
WITH CHECK (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);

CREATE POLICY "invoices_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);
