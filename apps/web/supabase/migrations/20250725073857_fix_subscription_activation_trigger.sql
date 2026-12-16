-- Fix the subscription activation trigger to not use metadata column
CREATE OR REPLACE FUNCTION public.handle_subscription_activation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_subscription_request RECORD;
  v_billing_cycle_id UUID;
BEGIN
  -- Only process for new active subscriptions with manual billing
  IF NEW.status = 'active' AND 
     NEW.billing_provider = 'manual' AND
     (TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.status != 'active')) THEN
    
    -- Get pricing info from subscription request
    SELECT sr.*, pt.tier_name
    INTO v_subscription_request
    FROM public.subscription_requests sr
    JOIN public.pricing_tiers pt ON pt.id = sr.pricing_tier_id
    WHERE sr.subscription_id = NEW.id
    LIMIT 1;
    
    IF FOUND THEN
      v_billing_cycle_id := public.create_billing_cycle_for_subscription(
        NEW.id,
        NEW.account_id,
        v_subscription_request.pricing_tier_id,
        v_subscription_request.plan_interval
      );
      
      -- Log the creation
      RAISE NOTICE 'Created billing cycle % for subscription %', v_billing_cycle_id, NEW.id;
    ELSE
      RAISE WARNING 'No subscription request found for subscription %, billing cycle not created', NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Recreate the trigger
DROP TRIGGER IF EXISTS handle_subscription_activation_trigger ON public.subscriptions;
CREATE TRIGGER handle_subscription_activation_trigger
AFTER INSERT OR UPDATE ON public.subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.handle_subscription_activation();

COMMENT ON FUNCTION public.handle_subscription_activation IS 'Trigger function to create billing cycle when subscription is activated - uses subscription_request for pricing info';