-- Fix update_vendor_relationships_to_lsp function - aggregate functions not allowed in RETURNING
-- This ensures the fix is properly applied

-- Drop the existing function and trigger
DROP TRIGGER IF EXISTS update_vendor_relationships_to_lsp_trigger ON public.accounts;
DROP FUNCTION IF EXISTS public.update_vendor_relationships_to_lsp() CASCADE;

-- Recreate the function without aggregate in RETURNING clause
CREATE OR REPLACE FUNCTION public.update_vendor_relationships_to_lsp()
RETURNS trigger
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
    -- Update vendor relationships
    UPDATE public.vendor_relationships
    SET 
      vendor_account_id = NEW.id,
      updated_at = now(),
      updated_by = v_user_id
    WHERE vendor_account_id = v_vendor_account_id;
    
    -- Get the count separately
    GET DIAGNOSTICS v_update_count = ROW_COUNT;
    
    IF v_update_count > 0 THEN
      RAISE NOTICE 'Updated % vendor relationships from vendor account % to LSP account %', 
        v_update_count, v_vendor_account_id, NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER update_vendor_relationships_to_lsp_trigger
AFTER INSERT ON public.accounts
FOR EACH ROW
EXECUTE FUNCTION public.update_vendor_relationships_to_lsp();

-- Add comment
COMMENT ON FUNCTION public.update_vendor_relationships_to_lsp() IS 
'Updates vendor relationships when an LSP account is created. Fixed to use GET DIAGNOSTICS instead of RETURNING count(*).';