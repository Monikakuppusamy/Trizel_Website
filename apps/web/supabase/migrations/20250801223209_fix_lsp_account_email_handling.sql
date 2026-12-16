-- Update the create_lsp_account function to not use email parameter
-- This fixes the duplicate email constraint issue for vendors creating LSP accounts
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

CREATE OR REPLACE FUNCTION public.create_lsp_account(
  account_name text
)
RETURNS public.accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  new_account public.accounts;
  v_user_id uuid;
BEGIN
  -- Get the current user ID
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  
  -- Check if user already has an LSP account
  IF EXISTS (
    SELECT 1 
    FROM public.accounts 
    WHERE primary_owner_user_id = v_user_id 
    AND account_type = 'lsp'
    AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'You already have an LSP account. Each user can only have one LSP account.';
  END IF;
  
  -- Check if LSP account with similar name already exists (case-insensitive)
  IF EXISTS (
    SELECT 1 
    FROM public.accounts 
    WHERE lower(trim(name)) = lower(trim(account_name))
    AND account_type = 'lsp'
    AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'An LSP account with this name already exists. Please choose a different name.';
  END IF;
  
  -- Create the new LSP account
  -- Team accounts don't need email in accounts table since user email is in auth.users
  INSERT INTO public.accounts (
    name,
    email,
    account_type,
    is_personal_account,
    primary_owner_user_id,
    created_by
  ) VALUES (
    trim(account_name),
    NULL, -- Always NULL for team accounts to avoid email conflicts
    'lsp',
    false,
    v_user_id,
    v_user_id
  ) RETURNING * INTO new_account;
  
  RETURN new_account;
END;
$$;

-- Update comment
COMMENT ON FUNCTION public.create_lsp_account(text) IS 'Creates an LSP account for the authenticated user. Email is not required as it is stored in auth.users. Prevents duplicate LSP accounts per user and duplicate LSP names.';