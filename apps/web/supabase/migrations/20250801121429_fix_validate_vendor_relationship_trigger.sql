-- Fix the validate_vendor_relationship trigger to handle vendors with personal accounts
-- The current trigger incorrectly sets vendor_account_id to NULL when it can't find an LSP team account

CREATE OR REPLACE FUNCTION public.validate_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_vendor_account record;
  v_lsp_account_id uuid;
BEGIN
  -- Get vendor account details
  SELECT account_type, is_personal_account, primary_owner_user_id
  INTO v_vendor_account
  FROM public.accounts
  WHERE id = NEW.vendor_account_id;

  -- If vendor account doesn't exist, reject
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vendor account % does not exist', NEW.vendor_account_id;
  END IF;

  -- If vendor account is a personal account, try to find corresponding LSP team account
  IF v_vendor_account.is_personal_account = true THEN
    -- Try to find the corresponding LSP team account
    SELECT id INTO v_lsp_account_id
    FROM public.accounts team
    WHERE team.primary_owner_user_id = v_vendor_account.primary_owner_user_id
    AND team.is_personal_account = false
    AND team.account_type = 'lsp'
    AND team.id != NEW.vendor_account_id;

    -- If we found an LSP team account, use it instead
    IF FOUND THEN
      NEW.vendor_account_id := v_lsp_account_id;
      RAISE NOTICE 'Automatically corrected vendor_account_id from personal account to LSP team account';
    ELSE
      -- If no LSP account found, that's OK - vendor might just be using their personal account
      -- This is valid for vendors who are individuals or haven't created an LSP account yet
      RAISE NOTICE 'Vendor using personal account % (type: %)', NEW.vendor_account_id, v_vendor_account.account_type;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.validate_vendor_relationship() IS 
'Validates vendor relationships and automatically upgrades personal accounts to LSP team accounts if available. 
If no LSP account exists, allows the use of personal accounts for vendors.';