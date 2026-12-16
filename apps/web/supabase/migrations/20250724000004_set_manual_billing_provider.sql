-- =====================================================
-- Set Manual Billing Provider in Config
-- =====================================================
-- This migration updates the config to use manual billing provider
-- It's separate from the enum addition due to PostgreSQL transaction limitations

-- Update the config table to use manual billing provider
-- This prevents the system from trying to use Stripe
UPDATE public.config 
SET billing_provider = 'manual'
WHERE billing_provider = 'stripe';

-- Verify the update
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.config WHERE billing_provider = 'manual'
  ) THEN
    RAISE NOTICE 'Config not updated to manual billing. You may need to update it manually.';
  ELSE
    RAISE NOTICE 'Config successfully updated to use manual billing provider.';
  END IF;
END $$;