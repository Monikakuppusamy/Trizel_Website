 -- Create the email-attachments storage bucket
  INSERT INTO storage.buckets (id, name, public)
  VALUES ('email-attachments', 'email-attachments', false)
  ON CONFLICT (id) DO NOTHING;

  -- RLS policy for email attachments bucket
  CREATE POLICY "email_attachments_policy" ON storage.objects
  FOR ALL USING (
    bucket_id = 'email-attachments'
    AND (
      -- Service role can do anything
      auth.role() = 'service_role'
      OR
      -- Account members can access their attachments
      public.has_role_on_account((storage.foldername(name))[1]::uuid)
    )
  )
  WITH CHECK (
    bucket_id = 'email-attachments'
    AND auth.role() = 'service_role'
  );