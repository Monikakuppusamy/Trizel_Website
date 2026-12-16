-- Update the auto_link_lsp_to_vendor_relationship function to set onboarding_completed to true for LSPs
CREATE OR REPLACE FUNCTION public.auto_link_lsp_to_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lsp_account_id UUID;
  v_user_id UUID;
  v_has_lsp_profile BOOLEAN;
BEGIN
  -- Get the user ID from the vendor account
  SELECT primary_owner_user_id INTO v_user_id
  FROM public.accounts
  WHERE id = NEW.vendor_account_id;
  
  -- Detect if this user has an LSP account
  v_lsp_account_id := public.detect_lsp_account_for_user(v_user_id);
  
  -- If LSP account found, link it
  IF v_lsp_account_id IS NOT NULL THEN
    NEW.linked_lsp_account_id := v_lsp_account_id;
    
    -- Check if LSP has a profile
    SELECT EXISTS(
      SELECT 1 FROM public.lsp_profiles 
      WHERE account_id = v_lsp_account_id
    ) INTO v_has_lsp_profile;
    
    -- Also populate vendor_data with LSP info
    NEW.vendor_data := COALESCE(NEW.vendor_data, '{}'::jsonb) || jsonb_build_object(
      'is_lsp', true,
      'lsp_account_id', v_lsp_account_id,
      'lsp_profile_linked', true,
      'onboarding_completed', v_has_lsp_profile  -- Set to true if LSP has profile
    );
    
    -- Log the linking
    RAISE NOTICE 'Linked vendor relationship % to LSP account % (has profile: %)', 
      NEW.id, v_lsp_account_id, v_has_lsp_profile;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Update existing vendor relationships where LSP is linked but onboarding_completed is false
UPDATE vendor_relationships vr
SET vendor_data = vendor_data || jsonb_build_object('onboarding_completed', true)
WHERE linked_lsp_account_id IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM lsp_profiles 
    WHERE account_id = vr.linked_lsp_account_id
  )
  AND (vendor_data->>'onboarding_completed')::boolean = false;

-- Verify the update
SELECT 
  vr.id,
  va.name as vendor_name,
  vr.linked_lsp_account_id,
  la.name as lsp_name,
  vr.vendor_data->>'onboarding_completed' as onboarding_completed,
  EXISTS(SELECT 1 FROM lsp_profiles WHERE account_id = vr.linked_lsp_account_id) as has_lsp_profile
FROM vendor_relationships vr
JOIN accounts va ON va.id = vr.vendor_account_id
LEFT JOIN accounts la ON la.id = vr.linked_lsp_account_id
WHERE vr.linked_lsp_account_id IS NOT NULL;