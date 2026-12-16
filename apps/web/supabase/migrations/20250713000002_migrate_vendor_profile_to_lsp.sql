-- =====================================================
-- Migrate Vendor Profile Data to LSP Account
-- Date: July 13, 2025
-- 
-- This migration enhances the create_lsp_account function to properly
-- migrate vendor profile data when converting to an LSP account
-- =====================================================

-- Drop the existing function to recreate with enhanced data migration
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

CREATE OR REPLACE FUNCTION public.create_lsp_account(
  p_account_name text,
  p_account_slug text DEFAULT NULL
) 
RETURNS public.accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_account public.accounts;
  v_user_id uuid;
  v_existing_vendor_account uuid;
  v_vendor_data jsonb;
  v_user_email text;
  v_vendor_relationships jsonb;
BEGIN
  -- Get current user
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User must be authenticated to create LSP account';
  END IF;
  
  -- Get user email for reference
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;
  
  -- Check if user already has a vendor account (personal account)
  SELECT id INTO v_existing_vendor_account
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  -- Check if user already has an LSP account
  IF EXISTS (
    SELECT 1 
    FROM public.accounts 
    WHERE primary_owner_user_id = v_user_id 
    AND account_type = 'lsp'
    AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'User already has an LSP account';
  END IF;
  
  -- Get comprehensive vendor data if exists
  IF v_existing_vendor_account IS NOT NULL THEN
    -- Get the vendor profile data including all filled information
    SELECT 
      jsonb_build_object(
        'company_info', COALESCE(a.public_data->'company_info', '{}'::jsonb),
        'contact_info', COALESCE(a.public_data->'contact_info', '{}'::jsonb),
        'address', COALESCE(a.public_data->'address', '{}'::jsonb),
        'services', COALESCE(a.public_data->'services', '{}'::jsonb),
        'freight_modes', COALESCE(a.public_data->'freight_modes', '[]'::jsonb),
        'service_types', COALESCE(a.public_data->'service_types', '[]'::jsonb),
        'special_capabilities', COALESCE(a.public_data->'special_capabilities', '[]'::jsonb),
        'regions_covered', COALESCE(a.public_data->'regions_covered', '[]'::jsonb),
        'certifications', COALESCE(a.public_data->'certifications', '[]'::jsonb),
        'insurance_coverage', COALESCE(a.public_data->'insurance_coverage', '{}'::jsonb),
        'banking_details', COALESCE(a.public_data->'banking_details', '{}'::jsonb),
        'tax_id', COALESCE(a.public_data->>'tax_id', ''),
        'website_url', COALESCE(a.public_data->>'website_url', ''),
        'company_size', COALESCE(a.public_data->>'company_size', ''),
        'vendor_name', a.name,
        'picture_url', a.picture_url,
        'original_vendor_email', v_user_email
      ) INTO v_vendor_data
    FROM public.accounts a
    WHERE a.id = v_existing_vendor_account;
    
    -- Get vendor relationships to preserve
    SELECT jsonb_agg(
      jsonb_build_object(
        'shipper_account_id', vr.shipper_account_id,
        'vendor_status', vr.vendor_status,
        'vendor_category', vr.vendor_category
      )
    ) INTO v_vendor_relationships
    FROM public.vendor_relationships vr
    WHERE vr.vendor_account_id = v_existing_vendor_account;
  ELSE
    -- If no vendor account, initialize empty data
    v_vendor_data := jsonb_build_object('original_vendor_email', v_user_email);
  END IF;
  
  -- Create the LSP account without email to avoid unique constraint violation
  INSERT INTO public.accounts(
    name,
    slug,
    is_personal_account,
    account_type,
    primary_owner_user_id,
    email, -- This MUST be NULL for team accounts
    picture_url,
    public_data,
    created_at,
    created_by
  )
  VALUES (
    p_account_name,
    COALESCE(p_account_slug, kit.slugify(p_account_name)),
    false, -- LSP accounts are team accounts
    'lsp',
    v_user_id,
    NULL, -- NULL email for team accounts
    (v_vendor_data->>'picture_url')::varchar(1000),
    v_vendor_data - 'vendor_name' - 'picture_url',
    now(),
    v_user_id
  )
  RETURNING * INTO v_new_account;
  
  -- The trigger kit.add_current_user_to_new_account will automatically add membership
  -- The trigger kit.create_lsp_profile_on_account_creation will create LSP profile
  
  -- Now update the LSP profile with vendor data if it exists
  IF v_existing_vendor_account IS NOT NULL AND v_vendor_data IS NOT NULL THEN
    UPDATE public.lsp_profiles
    SET 
      legal_name = COALESCE(v_vendor_data->'company_info'->>'legal_name', v_new_account.name),
      trading_name = v_vendor_data->'company_info'->>'trading_name',
      tax_id = COALESCE(v_vendor_data->>'tax_id', ''),
      website_url = v_vendor_data->>'website_url',
      company_size = CASE 
        WHEN v_vendor_data->>'company_size' IN ('small', 'medium', 'large', 'enterprise') 
        THEN v_vendor_data->>'company_size'
        ELSE NULL
      END,
      
      -- Services data
      freight_modes = CASE 
        WHEN jsonb_typeof(v_vendor_data->'freight_modes') = 'array' 
        THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'freight_modes'))
        ELSE '{}'::text[]
      END,
      service_types = CASE 
        WHEN jsonb_typeof(v_vendor_data->'service_types') = 'array' 
        THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'service_types'))
        ELSE '{}'::text[]
      END,
      special_capabilities = CASE 
        WHEN jsonb_typeof(v_vendor_data->'special_capabilities') = 'array' 
        THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'special_capabilities'))
        ELSE '{}'::text[]
      END,
      
      -- Geographic coverage
      regions_covered = COALESCE(v_vendor_data->'regions_covered', '[]'::jsonb),
      
      -- Certifications and insurance
      certifications = COALESCE(v_vendor_data->'certifications', '[]'::jsonb),
      insurance_coverage = COALESCE(v_vendor_data->'insurance_coverage', '{}'::jsonb),
      
      -- Banking details (will be encrypted by the table's encryption trigger if exists)
      banking_details = COALESCE(v_vendor_data->'banking_details', '{}'::jsonb),
      
      -- Update timestamps
      last_modified = now(),
      updated_by = v_user_id
    WHERE account_id = v_new_account.id;
    
    -- Store vendor relationships info in LSP account's public_data for future reference
    IF v_vendor_relationships IS NOT NULL THEN
      UPDATE public.accounts
      SET public_data = public_data || jsonb_build_object('vendor_relationships', v_vendor_relationships)
      WHERE id = v_new_account.id;
    END IF;
    
    RAISE NOTICE 'Migrated vendor profile data from account % to LSP account %', 
      v_existing_vendor_account, v_new_account.id;
  END IF;
  
  RETURN v_new_account;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;

-- Update comment
COMMENT ON FUNCTION public.create_lsp_account IS 'Creates an LSP account for authenticated users, including vendor users. Migrates vendor profile data if exists. Email is always NULL for team accounts to avoid unique constraint violations.';

-- Create a helper function to manually migrate vendor data to existing LSP accounts
-- This can be used for LSP accounts created before this migration
CREATE OR REPLACE FUNCTION public.migrate_vendor_data_to_lsp(
  p_lsp_account_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_vendor_account_id uuid;
  v_vendor_data jsonb;
BEGIN
  -- Get the user ID from the LSP account
  SELECT primary_owner_user_id INTO v_user_id
  FROM public.accounts
  WHERE id = p_lsp_account_id
  AND account_type = 'lsp'
  AND is_personal_account = false;
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'LSP account not found';
  END IF;
  
  -- Check permission
  IF auth.uid() != v_user_id AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Permission denied';
  END IF;
  
  -- Find vendor account
  SELECT id INTO v_vendor_account_id
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  IF v_vendor_account_id IS NULL THEN
    RETURN false; -- No vendor account to migrate from
  END IF;
  
  -- Get vendor data
  SELECT 
    jsonb_build_object(
      'company_info', COALESCE(a.public_data->'company_info', '{}'::jsonb),
      'contact_info', COALESCE(a.public_data->'contact_info', '{}'::jsonb),
      'address', COALESCE(a.public_data->'address', '{}'::jsonb),
      'services', COALESCE(a.public_data->'services', '{}'::jsonb),
      'freight_modes', COALESCE(a.public_data->'freight_modes', '[]'::jsonb),
      'service_types', COALESCE(a.public_data->'service_types', '[]'::jsonb),
      'special_capabilities', COALESCE(a.public_data->'special_capabilities', '[]'::jsonb),
      'regions_covered', COALESCE(a.public_data->'regions_covered', '[]'::jsonb),
      'certifications', COALESCE(a.public_data->'certifications', '[]'::jsonb),
      'insurance_coverage', COALESCE(a.public_data->'insurance_coverage', '{}'::jsonb),
      'banking_details', COALESCE(a.public_data->'banking_details', '{}'::jsonb),
      'tax_id', COALESCE(a.public_data->>'tax_id', ''),
      'website_url', COALESCE(a.public_data->>'website_url', ''),
      'company_size', COALESCE(a.public_data->>'company_size', '')
    ) INTO v_vendor_data
  FROM public.accounts a
  WHERE a.id = v_vendor_account_id;
  
  -- Update LSP profile
  UPDATE public.lsp_profiles
  SET 
    legal_name = COALESCE(v_vendor_data->'company_info'->>'legal_name', legal_name),
    trading_name = COALESCE(v_vendor_data->'company_info'->>'trading_name', trading_name),
    tax_id = COALESCE(NULLIF(v_vendor_data->>'tax_id', ''), tax_id),
    website_url = COALESCE(v_vendor_data->>'website_url', website_url),
    company_size = CASE 
      WHEN v_vendor_data->>'company_size' IN ('small', 'medium', 'large', 'enterprise') 
      THEN v_vendor_data->>'company_size'
      ELSE company_size
    END,
    
    -- Services data
    freight_modes = CASE 
      WHEN jsonb_typeof(v_vendor_data->'freight_modes') = 'array' AND jsonb_array_length(v_vendor_data->'freight_modes') > 0
      THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'freight_modes'))
      ELSE freight_modes
    END,
    service_types = CASE 
      WHEN jsonb_typeof(v_vendor_data->'service_types') = 'array' AND jsonb_array_length(v_vendor_data->'service_types') > 0
      THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'service_types'))
      ELSE service_types
    END,
    special_capabilities = CASE 
      WHEN jsonb_typeof(v_vendor_data->'special_capabilities') = 'array' AND jsonb_array_length(v_vendor_data->'special_capabilities') > 0
      THEN ARRAY(SELECT jsonb_array_elements_text(v_vendor_data->'special_capabilities'))
      ELSE special_capabilities
    END,
    
    -- Geographic coverage
    regions_covered = CASE
      WHEN v_vendor_data->'regions_covered' != '[]'::jsonb
      THEN v_vendor_data->'regions_covered'
      ELSE regions_covered
    END,
    
    -- Certifications and insurance
    certifications = CASE
      WHEN v_vendor_data->'certifications' != '[]'::jsonb
      THEN v_vendor_data->'certifications'
      ELSE certifications
    END,
    insurance_coverage = CASE
      WHEN v_vendor_data->'insurance_coverage' != '{}'::jsonb
      THEN v_vendor_data->'insurance_coverage'
      ELSE insurance_coverage
    END,
    
    -- Banking details
    banking_details = CASE
      WHEN v_vendor_data->'banking_details' != '{}'::jsonb
      THEN v_vendor_data->'banking_details'
      ELSE banking_details
    END,
    
    -- Update timestamps
    last_modified = now(),
    updated_by = auth.uid()
  WHERE account_id = p_lsp_account_id;
  
  RETURN true;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.migrate_vendor_data_to_lsp(uuid) TO authenticated;

COMMENT ON FUNCTION public.migrate_vendor_data_to_lsp IS 'Manually migrate vendor profile data to an existing LSP account. Useful for LSP accounts created before automatic migration was implemented.';