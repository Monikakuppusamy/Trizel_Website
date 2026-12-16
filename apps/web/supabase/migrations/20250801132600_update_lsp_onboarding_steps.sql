-- Update the onboarding_step check constraint to include 'pricing' step
ALTER TABLE public.lsp_profiles 
DROP CONSTRAINT IF EXISTS lsp_profiles_onboarding_step_check;

ALTER TABLE public.lsp_profiles 
ADD CONSTRAINT lsp_profiles_onboarding_step_check 
CHECK (onboarding_step IN ('company_info', 'services', 'coverage', 'certifications', 'banking', 'pricing', 'complete'));

-- Update comment to reflect the new step
COMMENT ON COLUMN public.lsp_profiles.onboarding_step IS 'Current step in onboarding wizard to resume progress (includes pricing step)';