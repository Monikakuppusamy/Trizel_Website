-- =====================================================
-- Update Vendor Relationships When LSP Account Created
-- Date: July 14, 2025
-- 
-- This migration updates vendor relationships to point to the new LSP account
-- when a vendor converts to an LSP
-- =====================================================

-- Create a function to update vendor relationships when LSP account is created
CREATE OR REPLACE FUNCTION public.update_vendor_relationships_to_lsp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_vendor_account_id uuid;
  v_update_count integer;
BEGIN
  -- Only process LSP accounts
  IF NEW.account_type != 'lsp' OR NEW.is_personal_account = true THEN
    RETURN NEW;
  END IF;
  
  -- Get the user ID who created this LSP account
  v_user_id := NEW.primary_owner_user_id;
  
  -- Find their personal vendor account
  SELECT id INTO v_vendor_account_id
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  -- If they have a vendor account, update all vendor relationships
  IF v_vendor_account_id IS NOT NULL THEN
    UPDATE public.vendor_relationships
    SET 
      vendor_account_id = NEW.id,
      updated_at = now(),
      updated_by = v_user_id
    WHERE vendor_account_id = v_vendor_account_id
    RETURNING count(*) INTO v_update_count;
    
    IF v_update_count > 0 THEN
      RAISE NOTICE 'Updated % vendor relationships from vendor account % to LSP account %', 
        v_update_count, v_vendor_account_id, NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger to update vendor relationships when LSP account is created
DROP TRIGGER IF EXISTS update_vendor_relationships_to_lsp_trigger ON public.accounts;
CREATE TRIGGER update_vendor_relationships_to_lsp_trigger
  AFTER INSERT ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION public.update_vendor_relationships_to_lsp();

-- Also create a manual function to fix existing LSP accounts
CREATE OR REPLACE FUNCTION public.fix_vendor_relationships_for_existing_lsp()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lsp_accounts CURSOR FOR
    SELECT id, primary_owner_user_id
    FROM public.accounts
    WHERE account_type = 'lsp'
    AND is_personal_account = false;
  
  v_lsp_record RECORD;
  v_vendor_account_id uuid;
  v_update_count integer;
  v_total_updated integer := 0;
  v_results jsonb := '[]'::jsonb;
BEGIN
  -- Check if user is super admin
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only super admins can run this function';
  END IF;
  
  -- Process each LSP account
  FOR v_lsp_record IN v_lsp_accounts LOOP
    -- Find vendor account for this user
    SELECT id INTO v_vendor_account_id
    FROM public.accounts
    WHERE primary_owner_user_id = v_lsp_record.primary_owner_user_id
    AND is_personal_account = true
    LIMIT 1;
    
    IF v_vendor_account_id IS NOT NULL THEN
      -- Update vendor relationships
      UPDATE public.vendor_relationships
      SET 
        vendor_account_id = v_lsp_record.id,
        updated_at = now()
      WHERE vendor_account_id = v_vendor_account_id;
      
      GET DIAGNOSTICS v_update_count = ROW_COUNT;
      
      IF v_update_count > 0 THEN
        v_total_updated := v_total_updated + v_update_count;
        v_results := v_results || jsonb_build_object(
          'lsp_account_id', v_lsp_record.id,
          'vendor_account_id', v_vendor_account_id,
          'relationships_updated', v_update_count
        );
      END IF;
    END IF;
  END LOOP;
  
  RETURN jsonb_build_object(
    'success', true,
    'total_relationships_updated', v_total_updated,
    'details', v_results
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.fix_vendor_relationships_for_existing_lsp() TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.update_vendor_relationships_to_lsp IS 
'Automatically updates vendor relationships to point to new LSP account when vendor converts to LSP';

COMMENT ON FUNCTION public.fix_vendor_relationships_for_existing_lsp IS 
'Manually fix vendor relationships for existing LSP accounts that were created before automatic update';