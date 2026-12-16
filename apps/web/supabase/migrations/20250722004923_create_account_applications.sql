-- Fix column mismatch in existing shipper_account_applications table
-- The table was created with applicant_user_id but our code expects user_id
ALTER TABLE public.shipper_account_applications 
  RENAME COLUMN applicant_user_id TO user_id;

-- Add missing columns that are in our form but not in the existing table
ALTER TABLE public.shipper_account_applications
  ADD COLUMN IF NOT EXISTS company_description TEXT,
  ADD COLUMN IF NOT EXISTS business_registration_number VARCHAR(255),
  ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(50),
  ADD COLUMN IF NOT EXISTS contact_address TEXT,
  ADD COLUMN IF NOT EXISTS selected_tier_id UUID REFERENCES public.pricing_tiers(id),
  ADD COLUMN IF NOT EXISTS billing_cycle VARCHAR(20) CHECK (billing_cycle IN ('monthly', 'annual')),
  ADD COLUMN IF NOT EXISTS application_data JSONB DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS application_status VARCHAR(50) NOT NULL DEFAULT 'draft' CHECK (
    application_status IN ('draft', 'submitted', 'under_review', 'approved', 'rejected')
  );

-- Drop columns that don't match our current implementation
ALTER TABLE public.shipper_account_applications
  DROP COLUMN IF EXISTS originating_lsp_account_id,
  DROP COLUMN IF EXISTS company_website,
  DROP COLUMN IF EXISTS requested_pricing_tier_id,
  DROP COLUMN IF EXISTS documents_pending,
  DROP COLUMN IF EXISTS abandoned,
  DROP COLUMN IF EXISTS created_shipper_account_id;

-- Update status check constraint to match our implementation
ALTER TABLE public.shipper_account_applications
  DROP CONSTRAINT IF EXISTS shipper_account_applications_status_check;

-- Create missing indexes if they don't exist
CREATE INDEX IF NOT EXISTS idx_shipper_applications_user_id 
  ON public.shipper_account_applications(user_id);
CREATE INDEX IF NOT EXISTS idx_shipper_applications_status 
  ON public.shipper_account_applications(application_status);
CREATE INDEX IF NOT EXISTS idx_shipper_applications_submitted_at 
  ON public.shipper_account_applications(submitted_at);

-- Create or replace the update trigger function
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Drop existing trigger if it exists and recreate
DROP TRIGGER IF EXISTS update_shipper_applications_updated_at ON public.shipper_account_applications;
CREATE TRIGGER update_shipper_applications_updated_at 
  BEFORE UPDATE ON public.shipper_account_applications
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();