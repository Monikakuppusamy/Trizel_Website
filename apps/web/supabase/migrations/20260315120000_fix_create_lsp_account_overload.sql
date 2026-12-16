-- Fix PostgREST PGRST203 ambiguous function error for create_lsp_account
-- Two overloads exist: (text) and (text, text DEFAULT NULL)
-- PostgREST cannot disambiguate when only account_name is passed.
-- Drop both and recreate as a single function with both params required.

DROP FUNCTION IF EXISTS public.create_lsp_account(text);
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

CREATE OR REPLACE FUNCTION public.create_lsp_account(
  account_name text,
  account_email text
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
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Check if user already has an LSP account
  IF EXISTS (
    SELECT 1 FROM public.accounts
    WHERE primary_owner_user_id = v_user_id
    AND account_type = 'lsp' AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'You already have an LSP account. Each user can only have one LSP account.';
  END IF;

  -- Check if LSP account with similar name already exists (case-insensitive)
  IF EXISTS (
    SELECT 1 FROM public.accounts
    WHERE lower(trim(name)) = lower(trim(account_name))
    AND account_type = 'lsp' AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'An LSP account with this name already exists. Please choose a different name.';
  END IF;

  SELECT public.get_upper_system_role() INTO owner_role;

  INSERT INTO public.accounts (
    name, email, account_type, is_personal_account, primary_owner_user_id, created_by
  ) VALUES (
    trim(account_name), NULL, 'lsp', false, v_user_id, v_user_id
  ) RETURNING * INTO new_account;

  INSERT INTO public.accounts_memberships (account_id, user_id, account_role)
  VALUES (new_account.id, v_user_id, coalesce(owner_role, 'owner'));

  RETURN new_account;
END;
$$;

COMMENT ON FUNCTION public.create_lsp_account(text, text) IS 'Creates an LSP account with owner membership for the authenticated user';
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated, service_role;
