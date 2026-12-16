-- =====================================================
-- FIX LSP ACCOUNT CREATION EMAIL CONSTRAINT
-- Remove email from LSP account creation as team accounts shouldn't have emails
-- =====================================================

-- Drop the existing function
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

-- Recreate with fixed email handling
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
BEGIN
  -- Get current user
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User must be authenticated to create LSP account';
  END IF;
  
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
  ) THEN
    RAISE EXCEPTION 'User already has an LSP account';
  END IF;
  
  -- Get vendor data if exists
  IF v_existing_vendor_account IS NOT NULL THEN
    -- Get the vendor profile data
    SELECT 
      jsonb_build_object(
        'company_info', a.public_data->'company_info',
        'contact_info', a.public_data->'contact_info',
        'address', a.public_data->'address',
        'services', a.public_data->'services',
        'vendor_name', a.name,
        'picture_url', a.picture_url
      ) INTO v_vendor_data
    FROM public.accounts a
    WHERE a.id = v_existing_vendor_account;
  END IF;
  
  -- Create the LSP account with vendor data if available
  -- Note: email is NULL for team accounts as per the constraint
  INSERT INTO public.accounts(
    name,
    slug,
    is_personal_account,
    account_type,
    primary_owner_user_id,
    email, -- This will be NULL for team accounts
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
    NULL, -- Team accounts don't have email - the constraint requires email to be null for non-personal accounts
    (v_vendor_data->>'picture_url')::varchar(1000),
    COALESCE(v_vendor_data - 'vendor_name' - 'vendor_email' - 'picture_url', '{}'::jsonb),
    now(),
    v_user_id
  )
  RETURNING * INTO v_new_account;
  
  -- The trigger kit.add_current_user_to_new_account will automatically add membership
  
  -- If user has a vendor account with rate cards, log this for potential merge
  IF v_existing_vendor_account IS NOT NULL THEN
    RAISE NOTICE 'User has existing vendor account %. Consider merging rate cards to LSP account %', 
      v_existing_vendor_account, v_new_account.id;
  END IF;
  
  RETURN v_new_account;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.create_lsp_account IS 'Creates an LSP account for authenticated users, including vendor users. Email is null for team accounts per database constraints.';