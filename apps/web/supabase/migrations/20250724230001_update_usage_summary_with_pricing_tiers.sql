-- Migration: Update get_usage_summary to use pricing tier limits
-- This updates the usage summary function to pull limits from the pricing_tiers and usage_limits tables
-- instead of using hardcoded values

-- First, let's check if we have the proper enum type
DO $$ 
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'usage_metrics') THEN
        CREATE TYPE public.usage_metrics AS ENUM (
            'invoices_processed',
            'storage_gb', 
            'users_active',
            'rate_cards_active',
            'api_calls',
            'email_notifications',
            'custom_integrations'
        );
    END IF;
END$$;

-- Drop the old function
DROP FUNCTION IF EXISTS public.get_usage_summary(UUID) CASCADE;

-- Create enhanced function that uses pricing tier limits
CREATE OR REPLACE FUNCTION public.get_usage_summary(p_account_id UUID)
RETURNS TABLE (
  metric_type TEXT,
  current_usage INTEGER,
  usage_limit INTEGER,
  percentage_used NUMERIC,
  overage_allowed BOOLEAN,
  overage_rate NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pricing_tier_id UUID;
  v_current_month_start DATE;
  v_current_month_end DATE;
BEGIN
  -- Get current billing period (month)
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_current_month_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Get the account's current pricing tier from active billing cycle
  SELECT bc.pricing_tier_id INTO v_pricing_tier_id
  FROM public.billing_cycles bc
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE
  ORDER BY bc.created_at DESC
  LIMIT 1;

  -- If no pricing tier found, try to get from subscription
  IF v_pricing_tier_id IS NULL THEN
    -- Try to get pricing tier from active subscription
    SELECT si.variant_id INTO v_pricing_tier_id
    FROM public.subscriptions s
    JOIN public.subscription_items si ON s.id = si.subscription_id
    WHERE s.account_id = p_account_id
      AND s.status IN ('active', 'trialing')
      AND si.type = 'flat'
    ORDER BY s.created_at DESC
    LIMIT 1;
    
    -- If still no pricing tier, account needs billing setup
    IF v_pricing_tier_id IS NULL THEN
      -- Return empty result set with proper structure
      RETURN QUERY
      SELECT 
        unnest(ARRAY['invoices_processed', 'storage_gb', 'users_active', 'rate_cards_active'])::TEXT as metric_type,
        0::INTEGER as current_usage,
        0::INTEGER as usage_limit,
        0::NUMERIC as percentage_used,
        false::BOOLEAN as overage_allowed,
        0::NUMERIC as overage_rate
      LIMIT 0; -- Returns empty set with correct columns
      RETURN;
    END IF;
  END IF;

  -- Return usage summary with pricing tier limits
  RETURN QUERY
  WITH current_usage AS (
    SELECT 
      ut.metric,
      SUM(ut.quantity) as total_usage
    FROM public.usage_tracking ut
    WHERE ut.account_id = p_account_id
      AND ut.tracked_at >= v_current_month_start
      AND ut.tracked_at < v_current_month_end
    GROUP BY ut.metric
  ),
  tier_limits AS (
    SELECT
      ul.metric,
      ul.limit_value,
      -- Check if overage is allowed by looking for metered pricing rules
      EXISTS(
        SELECT 1 FROM public.metered_pricing_rules mpr
        WHERE mpr.pricing_tier_id = v_pricing_tier_id
          AND mpr.metric = ul.metric
      ) as overage_allowed,
      -- Get the lowest overage rate (first tier)
      (
        SELECT MIN(mpr.unit_price)
        FROM public.metered_pricing_rules mpr
        WHERE mpr.pricing_tier_id = v_pricing_tier_id
          AND mpr.metric = ul.metric
          AND mpr.from_quantity = 1
      ) as overage_rate
    FROM public.usage_limits ul
    WHERE ul.pricing_tier_id = v_pricing_tier_id
  )
  SELECT
    tl.metric::TEXT as metric_type,
    COALESCE(cu.total_usage, 0)::INTEGER as current_usage,
    tl.limit_value::INTEGER as usage_limit,
    CASE 
      WHEN tl.limit_value > 0 THEN 
        ROUND((COALESCE(cu.total_usage, 0)::NUMERIC / tl.limit_value::NUMERIC) * 100, 2)
      ELSE 0
    END as percentage_used,
    COALESCE(tl.overage_allowed, false) as overage_allowed,
    COALESCE(tl.overage_rate, 0) as overage_rate
  FROM tier_limits tl
  LEFT JOIN current_usage cu ON tl.metric = cu.metric
  ORDER BY tl.metric;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- Create function to calculate tiered charges for billing
CREATE OR REPLACE FUNCTION public.calculate_tiered_charge(
  p_pricing_tier_id UUID,
  p_metric usage_metrics,
  p_usage_amount INTEGER
) RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_charge NUMERIC := 0;
  v_remaining_usage INTEGER := p_usage_amount;
  v_included_amount INTEGER;
  v_rule RECORD;
BEGIN
  -- Get included amount from usage limits
  SELECT limit_value INTO v_included_amount
  FROM public.usage_limits
  WHERE pricing_tier_id = p_pricing_tier_id
    AND metric = p_metric;

  -- If usage is within included amount, no charge
  IF p_usage_amount <= v_included_amount THEN
    RETURN 0;
  END IF;

  -- Calculate only for usage above included amount
  v_remaining_usage := p_usage_amount - v_included_amount;

  -- Apply tiered pricing rules
  FOR v_rule IN (
    SELECT from_quantity, to_quantity, unit_price
    FROM public.metered_pricing_rules
    WHERE pricing_tier_id = p_pricing_tier_id
      AND metric = p_metric
    ORDER BY from_quantity
  )
  LOOP
    IF v_remaining_usage <= 0 THEN
      EXIT;
    END IF;

    -- Calculate the quantity in this tier
    DECLARE
      v_tier_quantity INTEGER;
    BEGIN
      IF v_rule.to_quantity IS NULL THEN
        -- Last tier (unlimited)
        v_tier_quantity := v_remaining_usage;
      ELSE
        -- Calculate how much of the usage falls in this tier
        v_tier_quantity := LEAST(v_remaining_usage, v_rule.to_quantity - v_rule.from_quantity + 1);
      END IF;

      -- Add charge for this tier
      v_total_charge := v_total_charge + (v_tier_quantity * v_rule.unit_price);
      v_remaining_usage := v_remaining_usage - v_tier_quantity;
    END;
  END LOOP;

  RETURN v_total_charge;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.calculate_tiered_charge TO authenticated;

-- Add comments
COMMENT ON FUNCTION public.get_usage_summary IS 'Returns usage summary with limits based on account pricing tier';
COMMENT ON FUNCTION public.calculate_tiered_charge IS 'Calculates usage charges based on tiered pricing rules';