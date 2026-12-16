-- =====================================================
-- GET VENDOR PROFILE DATA
-- Function to retrieve vendor profile information
-- =====================================================

-- Function to get vendor profile data for creating LSP account
CREATE OR REPLACE FUNCTION public.get_vendor_profile_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_vendor_account uuid;
  v_profile_data jsonb;
BEGIN
  -- Get current user
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RETURN NULL;
  END IF;
  
  -- Get user's personal vendor account
  SELECT id INTO v_vendor_account
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  IF v_vendor_account IS NULL THEN
    RETURN NULL;
  END IF;
  
  -- Get vendor relationship data
  SELECT jsonb_build_object(
    'vendor_account_id', a.id,
    'company_name', COALESCE(vr.vendor_name, a.name),
    'email', COALESCE(vr.primary_contact_email, a.email),
    'phone', vr.primary_contact_phone,
    'contact_name', vr.primary_contact_name,
    'company_info', a.public_data->'company_info',
    'contact_info', a.public_data->'contact_info',
    'address', a.public_data->'address',
    'services', a.public_data->'services',
    'vendor_data', vr.vendor_data,
    'vendor_code', vr.vendor_code,
    'vendor_category', vr.vendor_category,
    'tags', vr.tags,
    'notes', vr.notes
  ) INTO v_profile_data
  FROM public.accounts a
  LEFT JOIN public.vendor_relationships vr ON vr.vendor_account_id = a.id
  WHERE a.id = v_vendor_account
  LIMIT 1;
  
  RETURN v_profile_data;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_vendor_profile_data() TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.get_vendor_profile_data IS 'Retrieves vendor profile data for the current user to pre-populate LSP account creation';