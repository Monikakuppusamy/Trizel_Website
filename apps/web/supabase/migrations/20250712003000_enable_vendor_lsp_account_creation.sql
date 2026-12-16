-- =====================================================
-- ENABLE VENDOR USERS TO CREATE LSP ACCOUNTS
-- Allows vendor users to create their own LSP accounts
-- =====================================================

-- The issue is that the create_team_account function requires the 'enable_team_accounts' config
-- to be set, and we need to grant vendor users permission to create LSP accounts

-- 1. Create a specific function for creating LSP accounts that vendor users can use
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
    -- Get the first vendor relationship data
    SELECT 
      jsonb_build_object(
        'company_info', a.public_data->'company_info',
        'contact_info', a.public_data->'contact_info',
        'address', a.public_data->'address',
        'services', a.public_data->'services',
        'vendor_name', a.name,
        'vendor_email', a.email,
        'picture_url', a.picture_url
      ) INTO v_vendor_data
    FROM public.accounts a
    WHERE a.id = v_existing_vendor_account;
  END IF;
  
  -- Create the LSP account with vendor data if available
  INSERT INTO public.accounts(
    name,
    slug,
    is_personal_account,
    account_type,
    primary_owner_user_id,
    email,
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
    COALESCE((v_vendor_data->>'vendor_email')::varchar(320), (SELECT email FROM auth.users WHERE id = v_user_id)),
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

-- 2. Update the RLS policy to allow creation of LSP accounts
CREATE POLICY create_lsp_account_policy ON public.accounts 
FOR INSERT TO authenticated
WITH CHECK (
  -- Allow users to create LSP accounts where they are the primary owner
  account_type = 'lsp' 
  AND primary_owner_user_id = auth.uid()
  AND is_personal_account = false
);


-- 3. Add comment
COMMENT ON FUNCTION public.create_lsp_account IS 'Creates an LSP account for authenticated users, including vendor users';