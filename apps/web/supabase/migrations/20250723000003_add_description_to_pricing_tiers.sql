-- Add description column to pricing_tiers table for better billing UI
ALTER TABLE public.pricing_tiers
ADD COLUMN IF NOT EXISTS description TEXT;

-- Update existing tiers with descriptions
UPDATE public.pricing_tiers
SET description = CASE
  WHEN tier_name = 'starter' AND account_type = 'shipper' THEN 'Perfect for small to medium shippers'
  WHEN tier_name = 'professional' AND account_type = 'shipper' THEN 'For growing shipping operations'
  WHEN tier_name = 'enterprise' AND account_type = 'shipper' THEN 'For large-scale shipping operations'
  WHEN tier_name = 'starter' AND account_type = 'lsp' THEN 'Ideal for new LSPs entering the market'
  WHEN tier_name = 'growth' AND account_type = 'lsp' THEN 'For established LSPs looking to scale'
  WHEN tier_name = 'enterprise' AND account_type = 'lsp' THEN 'Comprehensive solution for large LSPs'
  ELSE ''
END
WHERE description IS NULL;