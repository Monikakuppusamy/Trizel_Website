-- Fix vendor relationships that point to personal accounts instead of LSP team accounts
-- This happens when LSP users' personal accounts are used instead of their team accounts

-- Update vendor relationships to point to the correct LSP team accounts
UPDATE public.vendor_relationships
SET 
  vendor_account_id = lsp_team.team_account_id,
  updated_at = NOW()
FROM (
  -- Find personal accounts that have corresponding LSP team accounts
  SELECT DISTINCT
    personal.id as personal_account_id,
    team.id as team_account_id,
    personal.primary_owner_user_id as owner_user_id
  FROM public.accounts personal
  JOIN public.accounts team ON team.primary_owner_user_id = personal.primary_owner_user_id
  WHERE personal.is_personal_account = true
    AND team.is_personal_account = false
    AND team.account_type = 'lsp'
    AND personal.id != team.id -- Different accounts
) AS lsp_team
WHERE vendor_relationships.vendor_account_id = lsp_team.personal_account_id;

-- Add a comment explaining what we fixed
COMMENT ON TABLE public.vendor_relationships IS 'Vendor relationships linking shippers to their vendors. Updated to ensure vendor_account_id points to LSP team accounts, not personal accounts.';

-- Create a function to validate vendor relationships on insert/update
CREATE OR REPLACE FUNCTION public.validate_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_vendor_account record;
BEGIN
  -- Get vendor account details
  SELECT account_type, is_personal_account
  INTO v_vendor_account
  FROM public.accounts
  WHERE id = NEW.vendor_account_id;

  -- If vendor account is a personal account but there's an LSP team account for the same user
  IF v_vendor_account.is_personal_account = true THEN
    -- Try to find the corresponding LSP team account
    SELECT id INTO NEW.vendor_account_id
    FROM public.accounts team
    WHERE team.primary_owner_user_id = (
      SELECT primary_owner_user_id 
      FROM public.accounts 
      WHERE id = NEW.vendor_account_id
    )
    AND team.is_personal_account = false
    AND team.account_type = 'lsp'
    AND team.id != NEW.vendor_account_id;

    -- If we found a team account, use it instead
    IF FOUND THEN
      RAISE NOTICE 'Automatically corrected vendor_account_id from personal account to LSP team account';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Create trigger to automatically fix vendor relationships on insert/update
DROP TRIGGER IF EXISTS validate_vendor_relationship_trigger ON public.vendor_relationships;
CREATE TRIGGER validate_vendor_relationship_trigger
  BEFORE INSERT OR UPDATE ON public.vendor_relationships
  FOR EACH ROW
  EXECUTE FUNCTION validate_vendor_relationship();

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.validate_vendor_relationship() TO authenticated;

-- Verify the fix worked - this should return the corrected data
-- SELECT 
--   vr.id,
--   vr.shipper_account_id,
--   vr.vendor_account_id,
--   va.name as vendor_name,
--   va.account_type,
--   va.is_personal_account
-- FROM public.vendor_relationships vr
-- JOIN public.accounts va ON va.id = vr.vendor_account_id
-- WHERE vr.shipper_account_id = '549ac0dc-3f78-4b7f-aa6b-2b3a8740c4c9';
