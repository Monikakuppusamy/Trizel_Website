-- Fix create_lsp_account function to also create an accounts_memberships row
-- Previously the function created the account but not the membership,
-- leaving the owner unable to access their own LSP account.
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
  owner_role varchar(50);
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

  -- Get the highest system role for the owner
  SELECT public.get_upper_system_role() INTO owner_role;

  -- Create the new LSP account
  INSERT INTO public.accounts (
    name,
    email,
    account_type,
    is_personal_account,
    primary_owner_user_id,
    created_by
  ) VALUES (
    trim(account_name),
    NULL,
    'lsp',
    false,
    v_user_id,
    v_user_id
  ) RETURNING * INTO new_account;

  -- Create membership for the owner (same pattern as create_team_account)
  INSERT INTO public.accounts_memberships (
    account_id,
    user_id,
    account_role
  ) VALUES (
    new_account.id,
    v_user_id,
    coalesce(owner_role, 'owner')
  );

  RETURN new_account;
END;
$$;

COMMENT ON FUNCTION public.create_lsp_account(text, text) IS 'Creates an LSP account with owner membership for the authenticated user';
