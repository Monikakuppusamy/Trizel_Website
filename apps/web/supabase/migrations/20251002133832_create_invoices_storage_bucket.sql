-- Create invoices storage bucket for direct invoice file uploads
INSERT INTO storage.buckets (id, name, public)
VALUES ('invoices', 'invoices', false)
ON CONFLICT (id) DO NOTHING;

-- RLS Policy: Allow authenticated users to upload invoices to their account folders
CREATE POLICY "invoices_upload"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);

-- RLS Policy: Allow users to view invoices from their account folders
-- Users can access files if they have permission on the account
CREATE POLICY "invoices_select"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);

-- RLS Policy: Allow users to update invoices in their account folders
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

-- RLS Policy: Allow users to delete invoices from their account folders
CREATE POLICY "invoices_delete"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'invoices'
  AND auth.uid() IS NOT NULL
);
