-- Make company_email nullable since we're using userEmail from the authenticated user
ALTER TABLE public.shipper_account_applications
  ALTER COLUMN company_email DROP NOT NULL;

-- Add default value to company_phone and company_address if they don't exist  
ALTER TABLE public.shipper_account_applications
  ALTER COLUMN company_phone DROP NOT NULL,
  ALTER COLUMN company_address DROP NOT NULL;

-- Also fix the status column constraint if needed
ALTER TABLE public.shipper_account_applications
  DROP CONSTRAINT IF EXISTS shipper_account_applications_status_check;

ALTER TABLE public.shipper_account_applications
  ADD CONSTRAINT shipper_account_applications_status_check 
  CHECK (status IN ('draft', 'submitted', 'documents_pending', 'under_review', 'approved', 'rejected', 'abandoned'));

-- Update the renamed column reference
ALTER TABLE public.shipper_account_applications
  DROP CONSTRAINT IF EXISTS shipper_account_applications_requested_pricing_tier_id_fkey;

-- Ensure proper column mappings
COMMENT ON COLUMN public.shipper_account_applications.selected_tier_id IS 'Selected pricing tier (previously requested_pricing_tier_id)';
COMMENT ON COLUMN public.shipper_account_applications.contact_phone IS 'Primary contact phone for the application';
COMMENT ON COLUMN public.shipper_account_applications.contact_address IS 'Full business address';
COMMENT ON COLUMN public.shipper_account_applications.company_phone IS 'Company main phone (optional, defaults to contact_phone)';