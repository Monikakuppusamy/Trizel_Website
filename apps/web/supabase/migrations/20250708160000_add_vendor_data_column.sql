-- Add vendor_data JSONB column to vendor_relationships table
-- This column stores additional vendor information including onboarding status

ALTER TABLE public.vendor_relationships
ADD COLUMN IF NOT EXISTS vendor_data jsonb DEFAULT '{}'::jsonb;

-- Add comment
COMMENT ON COLUMN public.vendor_relationships.vendor_data IS 'Additional vendor data including onboarding status, company details, etc.';

-- Update existing vendor relationships to have onboarding_completed = false if not set
UPDATE public.vendor_relationships
SET vendor_data = jsonb_set(
  COALESCE(vendor_data, '{}'::jsonb),
  '{onboarding_completed}',
  'false'::jsonb
)
WHERE vendor_data IS NULL OR vendor_data->>'onboarding_completed' IS NULL;