-- =====================================================
-- ADD TEMPLATE VERSION REFERENCE TO RATE CARD CHARGES
-- Allows rate cards to track which template version was used
-- Part of Charge Template Enhancements - Phase 2
-- =====================================================

-- Add template_version_id column to rate_card_charges
-- Existing charges will have NULL (pre-versioning)
ALTER TABLE public.rate_card_charges
ADD COLUMN IF NOT EXISTS template_version_id UUID REFERENCES public.charge_template_versions(id) ON DELETE SET NULL;

-- Create index for lookups
CREATE INDEX IF NOT EXISTS idx_rate_card_charges_template_version
ON public.rate_card_charges(template_version_id);

-- Comment
COMMENT ON COLUMN public.rate_card_charges.template_version_id IS 'Reference to the specific template version used to create this charge. NULL for pre-versioning charges.';
