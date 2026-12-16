-- Function to create billing cycle when subscription is activated
CREATE OR REPLACE FUNCTION public.create_billing_cycle_for_subscription(
  p_subscription_id TEXT,
  p_account_id UUID,
  p_pricing_tier_id UUID,
  p_interval TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_billing_cycle_id UUID;
  v_period_start DATE;
  v_period_end DATE;
  v_base_amount DECIMAL(10,2);
  v_pricing_tier RECORD;
BEGIN
  -- Get pricing tier details
  SELECT * INTO v_pricing_tier
  FROM public.pricing_tiers
  WHERE id = p_pricing_tier_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pricing tier not found: %', p_pricing_tier_id;
  END IF;
  
  -- Calculate billing period
  v_period_start := CURRENT_DATE;
  
  IF p_interval = 'month' THEN
    v_period_end := v_period_start + INTERVAL '1 month' - INTERVAL '1 day';
    v_base_amount := v_pricing_tier.monthly_price;
  ELSE -- annual
    v_period_end := v_period_start + INTERVAL '1 year' - INTERVAL '1 day';
    v_base_amount := v_pricing_tier.annual_price;
  END IF;
  
  -- Create billing cycle
  INSERT INTO public.billing_cycles (
    account_id,
    pricing_tier_id,
    pricing_tier_name,
    period_start,
    period_end,
    base_amount,
    overage_amount,
    total_amount,
    status,
    billing_provider,
    subscription_id,
    created_at
  ) VALUES (
    p_account_id,
    p_pricing_tier_id,
    v_pricing_tier.tier_name,
    v_period_start,
    v_period_end,
    v_base_amount,
    0, -- No overage at start
    v_base_amount, -- Total = base at start
    'active',
    'manual',
    p_subscription_id,
    NOW()
  )
  RETURNING id INTO v_billing_cycle_id;
  
  -- Initialize usage tracking for this billing cycle
  PERFORM public.initialize_usage_tracking_for_period(
    p_account_id,
    v_period_start,
    v_period_end
  );
  
  -- Create initial usage alert records for email sequences
  INSERT INTO public.usage_alerts (
    account_id,
    metric_type,
    threshold_percentage,
    triggered,
    last_triggered_at,
    created_at
  )
  SELECT 
    p_account_id,
    'invoices_processed',
    threshold,
    false,
    NULL,
    NOW()
  FROM unnest(ARRAY[50, 75, 90, 100]) AS threshold
  ON CONFLICT (account_id, metric_type, threshold_percentage) 
  DO NOTHING;
  
  RETURN v_billing_cycle_id;
END;
$$;

-- Function to handle subscription activation and create billing cycle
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
    
    -- Try to get pricing info from subscription metadata
    IF NEW.metadata ? 'pricing_tier_id' THEN
      -- Create billing cycle
      v_billing_cycle_id := public.create_billing_cycle_for_subscription(
        NEW.id,
        NEW.account_id,
        (NEW.metadata->>'pricing_tier_id')::UUID,
        COALESCE(NEW.metadata->>'interval', 'month')
      );
      
      -- Log the creation
      RAISE NOTICE 'Created billing cycle % for subscription %', v_billing_cycle_id, NEW.id;
    ELSE
      -- Try to get from subscription request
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
      END IF;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger for subscription activation
DROP TRIGGER IF EXISTS handle_subscription_activation_trigger ON public.subscriptions;
CREATE TRIGGER handle_subscription_activation_trigger
AFTER INSERT OR UPDATE ON public.subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.handle_subscription_activation();

-- Function to initialize usage tracking for a billing period
CREATE OR REPLACE FUNCTION public.initialize_usage_tracking_for_period(
  p_account_id UUID,
  p_period_start DATE,
  p_period_end DATE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Initialize usage tracking records for all metric types
  INSERT INTO public.usage_tracking (
    account_id,
    metric_type,
    usage_count,
    period_start,
    period_end,
    created_at
  )
  SELECT
    p_account_id,
    metric_type,
    0, -- Start with 0 usage
    p_period_start,
    p_period_end,
    NOW()
  FROM unnest(ARRAY[
    'invoices_processed',
    'users_active',
    'storage_gb',
    'api_calls',
    'rate_cards_active',
    'custom_integrations'
  ]::public.usage_metric_type[]) AS metric_type
  ON CONFLICT (account_id, metric_type, period_start, period_end)
  DO NOTHING;
END;
$$;

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.create_billing_cycle_for_subscription(TEXT, UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.handle_subscription_activation() TO authenticated;
GRANT EXECUTE ON FUNCTION public.initialize_usage_tracking_for_period(UUID, DATE, DATE) TO authenticated;

-- Add billing_provider and subscription_id columns to billing_cycles if they don't exist
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'billing_cycles' 
    AND column_name = 'billing_provider'
  ) THEN
    ALTER TABLE public.billing_cycles 
    ADD COLUMN billing_provider public.billing_provider DEFAULT 'manual';
  END IF;
  
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'billing_cycles' 
    AND column_name = 'subscription_id'
  ) THEN
    ALTER TABLE public.billing_cycles 
    ADD COLUMN subscription_id TEXT REFERENCES public.subscriptions(id);
    
    CREATE INDEX idx_billing_cycles_subscription 
    ON public.billing_cycles(subscription_id);
  END IF;
END $$;

-- Add missing columns to billing_cycles table
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_name = 'billing_cycles' 
    AND column_name = 'pricing_tier_name'
  ) THEN
    ALTER TABLE public.billing_cycles 
    ADD COLUMN pricing_tier_name TEXT;
  END IF;
END $$;

COMMENT ON FUNCTION public.create_billing_cycle_for_subscription IS 'Creates a billing cycle for a newly activated subscription';
COMMENT ON FUNCTION public.handle_subscription_activation IS 'Trigger function to create billing cycle when subscription is activated';
COMMENT ON FUNCTION public.initialize_usage_tracking_for_period IS 'Initializes usage tracking records for a billing period';