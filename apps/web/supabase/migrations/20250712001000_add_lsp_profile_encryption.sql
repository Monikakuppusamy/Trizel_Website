-- =====================================================
-- ADD ENCRYPTION SUPPORT FOR LSP BANKING DETAILS
-- Using Supabase Vault for secure storage
-- =====================================================

-- Enable pgsodium extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pgsodium;

-- Create a secure view for decrypted banking details
-- This view will only be accessible to authenticated users with proper permissions
CREATE OR REPLACE VIEW public.lsp_profiles_decrypted AS
SELECT 
  p.*,
  -- Decrypt banking details if they exist
  CASE 
    WHEN p.banking_details IS NOT NULL AND p.banking_details != '{}'::jsonb THEN
      pgsodium.crypto_aead_det_decrypt(
        decode(p.banking_details->>'encrypted_data', 'base64'),
        decode(p.banking_details->>'nonce', 'base64'),
        p.account_id::uuid::text::bytea,
        (SELECT current_setting('vault.app_key')::text)::bytea
      )::text::jsonb
    ELSE 
      NULL
  END as banking_details_decrypted
FROM public.lsp_profiles p;

-- Create function to encrypt banking details
CREATE OR REPLACE FUNCTION public.encrypt_banking_details(
  p_data jsonb,
  p_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_key bytea;
  v_nonce bytea;
  v_encrypted bytea;
BEGIN
  -- Get the application key from vault
  v_key := (SELECT current_setting('vault.app_key')::text)::bytea;
  
  -- Generate a random nonce
  v_nonce := pgsodium.crypto_aead_det_noncegen();
  
  -- Encrypt the data
  v_encrypted := pgsodium.crypto_aead_det_encrypt(
    p_data::text::bytea,
    p_account_id::text::bytea,
    v_nonce,
    v_key
  );
  
  -- Return the encrypted data with nonce
  RETURN jsonb_build_object(
    'encrypted_data', encode(v_encrypted, 'base64'),
    'nonce', encode(v_nonce, 'base64')
  );
END;
$$;

-- Create function to update LSP profile with encrypted banking details
CREATE OR REPLACE FUNCTION public.update_lsp_banking_details(
  p_account_id uuid,
  p_banking_details jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Check if user has permission
  IF NOT public.has_permission(auth.uid(), p_account_id, 'settings.manage'::app_permissions) THEN
    RAISE EXCEPTION 'Unauthorized: You do not have permission to update banking details';
  END IF;
  
  -- Update with encrypted data
  UPDATE public.lsp_profiles
  SET 
    banking_details = public.encrypt_banking_details(p_banking_details, p_account_id),
    last_modified = now(),
    updated_by = auth.uid()
  WHERE account_id = p_account_id;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.encrypt_banking_details(jsonb, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.update_lsp_banking_details(uuid, jsonb) TO authenticated;

-- RLS for the decrypted view
-- Only users with proper permissions can see decrypted banking details
CREATE POLICY "lsp_profiles_decrypted_select" ON public.lsp_profiles
  FOR SELECT
  USING (
    -- User must have settings.manage permission or be in billing role
    public.has_permission(auth.uid(), account_id, 'settings.manage'::app_permissions)
    OR 
    public.has_permission(auth.uid(), account_id, 'billing.manage'::app_permissions)
  );

-- Add comment
COMMENT ON VIEW public.lsp_profiles_decrypted IS 'View that provides decrypted banking details for authorized users only';
COMMENT ON FUNCTION public.encrypt_banking_details IS 'Encrypts banking details using Supabase Vault with account-specific additional data';
COMMENT ON FUNCTION public.update_lsp_banking_details IS 'Securely updates LSP banking details with encryption';