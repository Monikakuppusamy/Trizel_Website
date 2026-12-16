-- Create storage bucket for account documents
INSERT INTO storage.buckets (id, name, public)
VALUES ('account-documents', 'account-documents', false)
ON CONFLICT (id) DO NOTHING;

-- RLS policies for account documents bucket
CREATE POLICY "Users can upload their own application documents" ON storage.objects
FOR INSERT WITH CHECK (
  bucket_id = 'account-documents' AND
  auth.uid() IN (
    -- Check if user owns the shipper application
    SELECT user_id FROM public.shipper_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
    
    UNION
    
    -- Check if user owns the LSP application (uses applicant_user_id)
    SELECT applicant_user_id FROM public.lsp_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
  )
);

CREATE POLICY "Users can view their own documents" ON storage.objects
FOR SELECT USING (
  bucket_id = 'account-documents' AND
  auth.uid() IN (
    -- Check if user owns the shipper application
    SELECT user_id FROM public.shipper_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
    
    UNION
    
    -- Check if user owns the LSP application (uses applicant_user_id)
    SELECT applicant_user_id FROM public.lsp_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
  )
);

CREATE POLICY "Users can update their own documents" ON storage.objects
FOR UPDATE WITH CHECK (
  bucket_id = 'account-documents' AND
  auth.uid() IN (
    -- Check if user owns the shipper application
    SELECT user_id FROM public.shipper_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
    
    UNION
    
    -- Check if user owns the LSP application (uses applicant_user_id)
    SELECT applicant_user_id FROM public.lsp_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
  )
);

CREATE POLICY "Users can delete their own documents" ON storage.objects
FOR DELETE USING (
  bucket_id = 'account-documents' AND
  auth.uid() IN (
    -- Check if user owns the shipper application
    SELECT user_id FROM public.shipper_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
    
    UNION
    
    -- Check if user owns the LSP application (uses applicant_user_id)
    SELECT applicant_user_id FROM public.lsp_account_applications
    WHERE id = (storage.foldername(name))[2]::uuid
  )
);

-- Super admins can do everything
CREATE POLICY "Super admins can manage all documents" ON storage.objects
FOR ALL USING (
  bucket_id = 'account-documents' AND
  public.is_super_admin()
);