-- Update the billing cycle creation function to include billing_period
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
  v_billing_period TEXT;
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
    v_billing_period := 'monthly';
  ELSE -- annual
    v_period_end := v_period_start + INTERVAL '1 year' - INTERVAL '1 day';
    v_base_amount := v_pricing_tier.annual_price;
    v_billing_period := 'annual';
  END IF;
  
  -- Create billing cycle
  INSERT INTO public.billing_cycles (
    account_id,
    pricing_tier_id,
    pricing_tier_name,
    period_start,
    period_end,
    billing_period,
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
    v_billing_period,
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
    created_at
  )
  SELECT 
    p_account_id,
    'invoices_processed',
    threshold,
    NOW()
  FROM unnest(ARRAY[50, 75, 90, 100]) AS threshold
  ON CONFLICT (account_id, metric_type, threshold_percentage) 
  DO NOTHING;
  
  RETURN v_billing_cycle_id;
END;
$$;

COMMENT ON FUNCTION public.create_billing_cycle_for_subscription IS 'Creates a billing cycle for a newly activated subscription with billing_period field';