-- Add address and contact fields to lsp_profiles table
ALTER TABLE public.lsp_profiles
ADD COLUMN IF NOT EXISTS address_line_1 text,
ADD COLUMN IF NOT EXISTS address_line_2 text,
ADD COLUMN IF NOT EXISTS city text,
ADD COLUMN IF NOT EXISTS state_province text,
ADD COLUMN IF NOT EXISTS postal_code text,
ADD COLUMN IF NOT EXISTS country text,
ADD COLUMN IF NOT EXISTS primary_contact_name text,
ADD COLUMN IF NOT EXISTS primary_contact_email text,
ADD COLUMN IF NOT EXISTS primary_contact_phone text,
ADD COLUMN IF NOT EXISTS company_description text;

-- Add comments for documentation
COMMENT ON COLUMN public.lsp_profiles.address_line_1 IS 'Primary street address';
COMMENT ON COLUMN public.lsp_profiles.address_line_2 IS 'Additional address information (suite, unit, etc.)';
COMMENT ON COLUMN public.lsp_profiles.city IS 'City or locality';
COMMENT ON COLUMN public.lsp_profiles.state_province IS 'State or province';
COMMENT ON COLUMN public.lsp_profiles.postal_code IS 'Postal or ZIP code';
COMMENT ON COLUMN public.lsp_profiles.country IS 'Country code (ISO 3166-1 alpha-2)';
COMMENT ON COLUMN public.lsp_profiles.primary_contact_name IS 'Primary contact person name';
COMMENT ON COLUMN public.lsp_profiles.primary_contact_email IS 'Primary contact email address';
COMMENT ON COLUMN public.lsp_profiles.primary_contact_phone IS 'Primary contact phone number';
COMMENT ON COLUMN public.lsp_profiles.company_description IS 'Brief description of the company and services';