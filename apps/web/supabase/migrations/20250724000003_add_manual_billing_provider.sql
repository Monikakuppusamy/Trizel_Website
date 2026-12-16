-- =====================================================
-- Add Manual Billing Provider Option
-- =====================================================
-- This migration adds a 'manual' option to the billing_provider enum
-- to support systems that don't use external payment providers

-- Add 'manual' to the billing_provider enum
ALTER TYPE public.billing_provider ADD VALUE IF NOT EXISTS 'manual';

-- Add a comment explaining the manual option
COMMENT ON TYPE public.billing_provider IS 'Billing provider options: stripe, lemon-squeezy, paddle, or manual (for systems without external payment processing)';

-- Note: To update the config to use manual billing, run this separately after migration:
-- UPDATE public.config SET billing_provider = 'manual';