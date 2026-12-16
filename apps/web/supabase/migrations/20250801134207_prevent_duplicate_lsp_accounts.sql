-- Add check to prevent duplicate LSP accounts for the same user
CREATE OR REPLACE FUNCTION public.create_lsp_account(
  account_name text,
  account_email text DEFAULT NULL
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
  -- For team accounts (LSP), we set email to NULL since the user's email is already in auth.users
  -- This avoids conflicts with the unique constraint on accounts.email
  INSERT INTO public.accounts (
    name,
    email,
    account_type,
    is_personal_account,
    primary_owner_user_id,
    created_by
  ) VALUES (
    trim(account_name),
    NULL, -- Team accounts don't need email in accounts table
    'lsp',
    false,
    v_user_id,
    v_user_id
  ) RETURNING * INTO new_account;
  
  RETURN new_account;
END;
$$;

-- Add a partial unique index to prevent duplicate LSP names (case-insensitive)
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_lsp_account_name 
ON public.accounts(lower(trim(name))) 
WHERE account_type = 'lsp' AND is_personal_account = false;

-- Add a partial unique index to prevent multiple LSP accounts per user
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_lsp_per_user 
ON public.accounts(primary_owner_user_id) 
WHERE account_type = 'lsp' AND is_personal_account = false;

-- Add comment
COMMENT ON FUNCTION public.create_lsp_account(text, text) IS 'Creates an LSP account for the authenticated user with duplicate prevention';