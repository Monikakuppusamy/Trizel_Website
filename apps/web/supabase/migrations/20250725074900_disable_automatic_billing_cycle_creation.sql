-- Disable the automatic billing cycle creation trigger
-- We now create billing cycles only when subscriptions are activated
DROP TRIGGER IF EXISTS initialize_billing_cycle_trigger ON public.accounts;

-- Drop the function if it's not used elsewhere
DROP FUNCTION IF EXISTS public.initialize_billing_cycle() CASCADE;

-- Clean up any orphaned billing cycles (those without subscription_id and with 0 base amount)
-- These are likely created by the old trigger
UPDATE billing_cycles
SET status = 'cancelled'
WHERE subscription_id IS NULL 
  AND base_amount = 0
  AND status = 'active';

-- Add a comment explaining the change
COMMENT ON TABLE public.billing_cycles IS 'Billing cycles are now created only when subscriptions are activated, not when accounts are created';