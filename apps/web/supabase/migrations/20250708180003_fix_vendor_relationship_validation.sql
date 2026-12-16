-- Fix the vendor relationship validation to allow personal accounts for vendors
-- Remove the LSP account type requirement

DROP TRIGGER IF EXISTS validate_vendor_relationship_trigger ON public.vendor_relationships;
DROP FUNCTION IF EXISTS public.validate_vendor_relationship_accounts() CASCADE;

-- Create a new validation function that only checks shipper account type
CREATE OR REPLACE FUNCTION public.validate_vendor_relationship_accounts()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  -- Check if shipper is actually a shipper account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = NEW.shipper_account_id 
    AND account_type = 'shipper'
  ) THEN
    RAISE EXCEPTION 'Shipper account must have account_type = shipper';
  END IF;
  
  -- Check if vendor account exists (can be personal or team account)
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = NEW.vendor_account_id
  ) THEN
    RAISE EXCEPTION 'Vendor account does not exist';
  END IF;
  
  -- For personal accounts being used as vendors, that's fine
  -- The vendor onboarding flow will handle collecting vendor-specific information
  
  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER validate_vendor_relationship_trigger
  BEFORE INSERT OR UPDATE ON public.vendor_relationships
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_vendor_relationship_accounts();