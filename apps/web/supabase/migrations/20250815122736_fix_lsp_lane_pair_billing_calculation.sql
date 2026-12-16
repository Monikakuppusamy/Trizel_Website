-- Fix LSP lane pair billing calculation
-- This migration implements multiplicative calculation: rate_cards_active � lane_pairs_per_card = total allowed lane pairs

-- 1. Add lane_pairs_per_card to pricing limit definitions if not exists
DO $$
BEGIN
  -- Check if lane_pairs_per_card doesn't exist in limit definitions
  IF NOT EXISTS (
    SELECT 1 FROM public.pricing_limit_definitions 
    WHERE limit_key = 'lane_pairs_per_card'
  ) THEN
    INSERT INTO public.pricing_limit_definitions (
      limit_key, 
      display_name, 
      description, 
      unit_name, 
      account_types, 
      sort_order,
      is_active
    ) VALUES (
      'lane_pairs_per_card',
      'Lane Pairs per Rate Card',
      'Maximum number of unique routes allowed per rate card',
      'lanes/card',
      ARRAY['lsp'],
      5,
      true
    );
  END IF;
END;
$$;

-- 2. Function to calculate total lane pair allowance (multiplicative)
CREATE OR REPLACE FUNCTION public.calculate_lane_pair_allowance(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pricing_tier_id UUID;
  v_rate_cards_limit INTEGER := 0;
  v_lanes_per_card_limit INTEGER := 0;
  v_total_allowance INTEGER;
BEGIN
  -- Get the account's current pricing tier from active billing cycle
  SELECT bc.pricing_tier_id INTO v_pricing_tier_id
  FROM public.billing_cycles bc
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE
  ORDER BY bc.created_at DESC
  LIMIT 1;

  -- If no active billing cycle, try subscription requests
  IF v_pricing_tier_id IS NULL THEN
    SELECT sr.pricing_tier_id INTO v_pricing_tier_id
    FROM public.subscription_requests sr
    WHERE sr.account_id = p_account_id
      AND sr.status = 'activated'
    ORDER BY sr.activated_at DESC
    LIMIT 1;
  END IF;

  -- If no pricing tier found, return 0
  IF v_pricing_tier_id IS NULL THEN
    RETURN 0;
  END IF;

  -- Get rate cards limit
  SELECT COALESCE(ptdl.limit_value, 0) INTO v_rate_cards_limit
  FROM public.pricing_tier_dynamic_limits ptdl
  WHERE ptdl.pricing_tier_id = v_pricing_tier_id
    AND ptdl.limit_key = 'rate_cards_active';

  -- Get lane pairs per card limit (if exists, otherwise use lane_pairs as fallback)
  SELECT COALESCE(ptdl.limit_value, 0) INTO v_lanes_per_card_limit
  FROM public.pricing_tier_dynamic_limits ptdl
  WHERE ptdl.pricing_tier_id = v_pricing_tier_id
    AND ptdl.limit_key = 'lane_pairs_per_card';

  -- If lane_pairs_per_card not found, try legacy lane_pairs limit
  IF v_lanes_per_card_limit = 0 THEN
    SELECT COALESCE(ptdl.limit_value, 0) INTO v_lanes_per_card_limit
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key = 'lane_pairs';
  END IF;

  -- Calculate total allowance (multiplicative)
  v_total_allowance := v_rate_cards_limit * v_lanes_per_card_limit;

  -- Handle unlimited (-1) values
  IF v_rate_cards_limit = -1 OR v_lanes_per_card_limit = -1 THEN
    RETURN -1; -- Unlimited
  END IF;

  RETURN v_total_allowance;
END;
$$;

-- 3. Function to calculate lane pair overage
CREATE OR REPLACE FUNCTION public.calculate_lane_pair_overage(
  p_account_id UUID,
  p_overage_rate NUMERIC DEFAULT 0.05 -- Default $0.05 per extra lane pair
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_allowance INTEGER;
  v_current_usage INTEGER;
  v_overage_count INTEGER;
  v_overage_charge NUMERIC;
  v_rate_cards_count INTEGER;
  v_pricing_tier_id UUID;
  v_rate_cards_limit INTEGER;
  v_lanes_per_card_limit INTEGER;
BEGIN
  -- Get total allowance
  v_total_allowance := calculate_lane_pair_allowance(p_account_id);
  
  -- Get current usage (total unique routes)
  v_current_usage := get_unique_routes_count(p_account_id);
  
  -- Count active rate cards
  SELECT COUNT(*) INTO v_rate_cards_count
  FROM public.rate_cards
  WHERE account_id = p_account_id
    AND approval_status = 'approved'
    AND is_active = true;

  -- Get pricing tier details for context
  SELECT bc.pricing_tier_id INTO v_pricing_tier_id
  FROM public.billing_cycles bc
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE
  ORDER BY bc.created_at DESC
  LIMIT 1;

  -- Get individual limits for display
  IF v_pricing_tier_id IS NOT NULL THEN
    SELECT COALESCE(ptdl.limit_value, 0) INTO v_rate_cards_limit
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key = 'rate_cards_active';

    SELECT COALESCE(ptdl.limit_value, 0) INTO v_lanes_per_card_limit
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key IN ('lane_pairs_per_card', 'lane_pairs')
    ORDER BY 
      CASE ptdl.limit_key 
        WHEN 'lane_pairs_per_card' THEN 1 
        ELSE 2 
      END
    LIMIT 1;
  END IF;

  -- Calculate overage
  IF v_total_allowance = -1 THEN
    -- Unlimited plan
    v_overage_count := 0;
    v_overage_charge := 0;
  ELSIF v_current_usage > v_total_allowance THEN
    v_overage_count := v_current_usage - v_total_allowance;
    v_overage_charge := v_overage_count * p_overage_rate;
  ELSE
    v_overage_count := 0;
    v_overage_charge := 0;
  END IF;

  -- Return detailed overage information
  RETURN jsonb_build_object(
    'total_allowance', v_total_allowance,
    'current_usage', v_current_usage,
    'overage_count', v_overage_count,
    'overage_charge', v_overage_charge,
    'overage_rate', p_overage_rate,
    'rate_cards_count', v_rate_cards_count,
    'rate_cards_limit', COALESCE(v_rate_cards_limit, 0),
    'lanes_per_card_limit', COALESCE(v_lanes_per_card_limit, 0),
    'usage_percentage', CASE 
      WHEN v_total_allowance > 0 THEN 
        ROUND((v_current_usage::NUMERIC / v_total_allowance::NUMERIC) * 100, 2)
      ELSE 0
    END,
    'is_over_limit', v_overage_count > 0,
    'limit_display', CASE
      WHEN v_total_allowance = -1 THEN 'Unlimited'
      ELSE FORMAT('%s total lanes (%s cards � %s lanes/card)', 
        v_total_allowance, 
        COALESCE(v_rate_cards_limit, 0), 
        COALESCE(v_lanes_per_card_limit, 0))
    END
  );
END;
$$;

-- 4. Update the comprehensive dashboard function to use the new calculation
CREATE OR REPLACE FUNCTION public.get_comprehensive_usage_dashboard(p_account_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSONB;
  v_pricing_tier_id UUID;
  v_pricing_tier_name TEXT;
  v_base_amount NUMERIC;
  v_account_type TEXT;
  v_current_month_start DATE;
  v_current_month_end DATE;
  v_usage_details JSONB;
  v_total_overage NUMERIC := 0;
  v_lane_pair_overage JSONB;
BEGIN
  -- Get current billing period (month)
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_current_month_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Get account type
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;
  
  -- Get active billing cycle and pricing tier info
  SELECT 
    bc.pricing_tier_id,
    COALESCE(bc.pricing_tier_name, pt.display_name, 'Free Tier'),
    COALESCE(bc.base_amount, 
      CASE 
        WHEN bc.billing_period = 'monthly' THEN pt.monthly_price
        WHEN bc.billing_period = 'annual' THEN pt.annual_price
        WHEN bc.billing_period = 'yearly' THEN pt.annual_price
        ELSE 0
      END, 0
    )
  INTO v_pricing_tier_id, v_pricing_tier_name, v_base_amount
  FROM public.billing_cycles bc
  LEFT JOIN public.pricing_tiers pt ON pt.id = bc.pricing_tier_id
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE
  ORDER BY bc.created_at DESC
  LIMIT 1;

  -- If no active billing cycle, try to get from subscription requests
  IF v_pricing_tier_id IS NULL THEN
    SELECT 
      sr.pricing_tier_id,
      pt.display_name,
      CASE 
        WHEN sr.plan_interval = 'month' THEN pt.monthly_price
        WHEN sr.plan_interval = 'year' THEN pt.annual_price
        ELSE 0
      END
    INTO v_pricing_tier_id, v_pricing_tier_name, v_base_amount
    FROM public.subscription_requests sr
    JOIN public.pricing_tiers pt ON pt.id = sr.pricing_tier_id
    WHERE sr.account_id = p_account_id
      AND sr.status = 'activated'
    ORDER BY sr.activated_at DESC
    LIMIT 1;
  END IF;

  -- Get lane pair overage for LSP accounts
  IF v_account_type = 'lsp' THEN
    v_lane_pair_overage := calculate_lane_pair_overage(p_account_id);
  END IF;

  -- Get usage details with limits
  WITH metric_types AS (
    SELECT unnest(enum_range(NULL::usage_metric_type))::TEXT as metric_type
  ),
  current_usage AS (
    SELECT 
      ut.metric_type::TEXT,
      COALESCE(SUM(ut.quantity), 0)::INTEGER as usage
    FROM public.usage_tracking ut
    WHERE ut.account_id = p_account_id
      AND ut.period_start >= v_current_month_start
      AND ut.period_end <= v_current_month_end
    GROUP BY ut.metric_type
  ),
  limit_mappings AS (
    SELECT 
      ptdl.limit_key,
      ptdl.limit_value,
      CASE 
        -- Standard mappings
        WHEN ptdl.limit_key = 'invoices' THEN 'invoices_processed'
        WHEN ptdl.limit_key = 'users' THEN 'users_active'
        WHEN ptdl.limit_key = 'storage' THEN 'storage_gb'
        WHEN ptdl.limit_key = 'api_calls' THEN 'api_calls'
        WHEN ptdl.limit_key = 'email_notifications' THEN 'email_notifications'
        WHEN ptdl.limit_key = 'custom_integrations' THEN 'custom_integrations'
        -- LSP-specific mappings
        WHEN ptdl.limit_key = 'customer_accounts' AND v_account_type = 'lsp' THEN 'customer_accounts'
        -- For lane_pairs, we'll handle it specially
        WHEN ptdl.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN 'lane_pairs'
        WHEN ptdl.limit_key = 'rate_cards_active' THEN 'rate_cards_active'
        -- Fallback
        ELSE ptdl.limit_key
      END as metric_type
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key NOT IN ('lane_pairs_per_card') -- Exclude this as it's used in multiplication
  ),
  calculated_usage AS (
    SELECT 
      mt.metric_type,
      CASE 
        WHEN mt.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 
          COALESCE((v_lane_pair_overage->>'current_usage')::INTEGER, 0)
        WHEN mt.metric_type = 'customer_accounts' AND v_account_type = 'lsp' THEN 
          public.get_customer_accounts_count(p_account_id)
        ELSE 
          COALESCE(cu.usage, 0)
      END::INTEGER as usage
    FROM metric_types mt
    LEFT JOIN current_usage cu ON cu.metric_type = mt.metric_type
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'metric_type', calc.metric_type,
      'current_usage', calc.usage,
      'limit_value', CASE 
        WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 
          COALESCE((v_lane_pair_overage->>'total_allowance')::INTEGER, 0)
        WHEN lm.limit_value = -1 THEN NULL 
        ELSE lm.limit_value 
      END,
      'percentage_used', CASE 
        WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'usage_percentage')::NUMERIC, 0)
        WHEN lm.limit_value IS NULL OR lm.limit_value <= 0 THEN 0
        ELSE ROUND((calc.usage::NUMERIC / lm.limit_value::NUMERIC) * 100, 2)
      END,
      'overage_allowed', CASE 
        WHEN calc.metric_type = 'invoices_processed' THEN true
        WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN true
        ELSE false
      END,
      'overage_rate', CASE 
        WHEN calc.metric_type = 'invoices_processed' THEN 0.10
        WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 0.05
        ELSE 0
      END,
      'overage_charges', CASE 
        WHEN calc.metric_type = 'invoices_processed' AND calc.usage > COALESCE(lm.limit_value, 0) AND lm.limit_value > 0 THEN
          (calc.usage - lm.limit_value) * 0.10
        WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'overage_charge')::NUMERIC, 0)
        ELSE 0
      END,
      'limit_display', CASE
        WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN
          v_lane_pair_overage->>'limit_display'
        ELSE NULL
      END
    )
  ) INTO v_usage_details
  FROM calculated_usage calc
  LEFT JOIN limit_mappings lm ON lm.metric_type = calc.metric_type;

  -- Calculate total overage charges
  SELECT COALESCE(SUM((obj->>'overage_charges')::NUMERIC), 0)
  INTO v_total_overage
  FROM jsonb_array_elements(v_usage_details) obj;

  -- Build the final result
  v_result := jsonb_build_object(
    'account_id', p_account_id,
    'account_type', v_account_type,
    'period_start', v_current_month_start,
    'period_end', v_current_month_end,
    'billing_period_start', v_current_month_start,
    'billing_period_end', v_current_month_end,
    'pricing_tier_id', v_pricing_tier_id,
    'pricing_tier_name', COALESCE(v_pricing_tier_name, 'Free Tier'),
    'base_amount', COALESCE(v_base_amount, 0),
    'overage_amount', v_total_overage,
    'total_amount', COALESCE(v_base_amount, 0) + v_total_overage,
    'usage_details', COALESCE(v_usage_details, '[]'::jsonb),
    'lane_pair_details', v_lane_pair_overage
  );

  RETURN v_result;
END;
$$;

-- 5. Update get_usage_summary function to handle multiplicative lane pair calculation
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
  v_account_type TEXT;
  v_current_month_start DATE;
  v_current_month_end DATE;
  v_lane_pair_overage JSONB;
BEGIN
  -- Get current billing period (month)
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_current_month_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Get account type
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;
  
  -- Get the account's current pricing tier from active billing cycle
  SELECT bc.pricing_tier_id INTO v_pricing_tier_id
  FROM public.billing_cycles bc
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE
    AND bc.pricing_tier_id IS NOT NULL
  ORDER BY bc.created_at DESC
  LIMIT 1;

  -- If no pricing tier found, try to get from subscription requests (for manual billing)
  IF v_pricing_tier_id IS NULL THEN
    SELECT sr.pricing_tier_id INTO v_pricing_tier_id
    FROM public.subscription_requests sr
    WHERE sr.account_id = p_account_id
      AND sr.status = 'activated'
    ORDER BY sr.activated_at DESC
    LIMIT 1;
  END IF;
    
  -- If still no pricing tier, return empty result with zeros
  IF v_pricing_tier_id IS NULL THEN
    RETURN QUERY
    SELECT 
      unnest(enum_range(NULL::usage_metric_type))::TEXT as metric_type,
      0::INTEGER as current_usage,
      0::INTEGER as usage_limit,
      0::NUMERIC as percentage_used,
      false::BOOLEAN as overage_allowed,
      0::NUMERIC as overage_rate;
    
    RETURN;
  END IF;

  -- Get lane pair overage for LSP accounts
  IF v_account_type = 'lsp' THEN
    v_lane_pair_overage := calculate_lane_pair_overage(p_account_id);
  END IF;

  -- Get usage metrics with limits from pricing tier
  RETURN QUERY
  WITH metric_types AS (
    SELECT unnest(enum_range(NULL::usage_metric_type))::TEXT as metric_type
  ),
  current_usage AS (
    SELECT 
      ut.metric_type::TEXT,
      COALESCE(SUM(ut.quantity), 0)::INTEGER as usage
    FROM public.usage_tracking ut
    WHERE ut.account_id = p_account_id
      AND ut.period_start >= v_current_month_start
      AND ut.period_end <= v_current_month_end
    GROUP BY ut.metric_type
  ),
  -- Map limit keys to proper metric types based on account type
  limit_mappings AS (
    SELECT 
      ptdl.limit_key,
      ptdl.limit_value,
      CASE 
        -- Standard mappings
        WHEN ptdl.limit_key = 'invoices' THEN 'invoices_processed'
        WHEN ptdl.limit_key = 'users' THEN 'users_active'
        WHEN ptdl.limit_key = 'storage' THEN 'storage_gb'
        WHEN ptdl.limit_key = 'api_calls' THEN 'api_calls'
        WHEN ptdl.limit_key = 'email_notifications' THEN 'email_notifications'
        WHEN ptdl.limit_key = 'custom_integrations' THEN 'custom_integrations'
        -- LSP-specific mappings
        WHEN ptdl.limit_key = 'customer_accounts' AND v_account_type = 'lsp' THEN 'customer_accounts'
        WHEN ptdl.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN 'lane_pairs'
        WHEN ptdl.limit_key = 'rate_cards_active' THEN 'rate_cards_active'
        -- Fallback
        ELSE ptdl.limit_key
      END as metric_type
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key NOT IN ('lane_pairs_per_card') -- Exclude this as it's used in multiplication
  ),
  -- Calculate actual usage including LSP-specific metrics
  calculated_usage AS (
    SELECT 
      mt.metric_type,
      CASE 
        WHEN mt.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 
          COALESCE((v_lane_pair_overage->>'current_usage')::INTEGER, 0)
        WHEN mt.metric_type = 'customer_accounts' AND v_account_type = 'lsp' THEN 
          public.get_customer_accounts_count(p_account_id)
        ELSE 
          COALESCE(cu.usage, 0)
      END::INTEGER as usage
    FROM metric_types mt
    LEFT JOIN current_usage cu ON cu.metric_type = mt.metric_type
  )
  SELECT 
    calc.metric_type,
    calc.usage as current_usage,
    CASE 
      WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 
        COALESCE((v_lane_pair_overage->>'total_allowance')::INTEGER, -1)
      ELSE
        COALESCE(lm.limit_value, -1)
    END::INTEGER as usage_limit,
    CASE 
      WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN
        COALESCE((v_lane_pair_overage->>'usage_percentage')::NUMERIC, 0)
      WHEN lm.limit_value IS NULL OR lm.limit_value = -1 THEN 0
      WHEN lm.limit_value = 0 THEN 0
      ELSE ROUND((calc.usage::NUMERIC / lm.limit_value::NUMERIC) * 100, 2)
    END as percentage_used,
    -- For now, hardcode overage settings until the schema is updated
    CASE 
      WHEN calc.metric_type = 'invoices_processed' THEN true
      WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN true
      ELSE false
    END as overage_allowed,
    -- Hardcode overage rates for now
    CASE 
      WHEN calc.metric_type = 'invoices_processed' THEN 0.10
      WHEN calc.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 0.05
      ELSE 0
    END as overage_rate
  FROM calculated_usage calc
  LEFT JOIN limit_mappings lm ON lm.metric_type = calc.metric_type;
END;
$$;

-- 6. Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.calculate_lane_pair_allowance(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.calculate_lane_pair_overage(UUID, NUMERIC) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- 6. Add helpful comments
COMMENT ON FUNCTION public.calculate_lane_pair_allowance IS 
'Calculates total allowed lane pairs using multiplicative formula: rate_cards � lane_pairs_per_card';

COMMENT ON FUNCTION public.calculate_lane_pair_overage IS 
'Calculates lane pair overage and charges for LSP accounts based on multiplicative limits';

COMMENT ON COLUMN public.pricing_limit_definitions.limit_key IS 
'Unique key for the limit type. lane_pairs_per_card is used for multiplicative calculation with rate_cards';

-- 7. Update existing pricing tiers to use the new lane_pairs_per_card limit
-- This migrates existing lane_pairs limits to lane_pairs_per_card for clearer semantics
DO $$
DECLARE
  v_tier RECORD;
BEGIN
  FOR v_tier IN 
    SELECT DISTINCT ptdl.pricing_tier_id, ptdl.limit_value
    FROM public.pricing_tier_dynamic_limits ptdl
    JOIN public.pricing_tiers pt ON pt.id = ptdl.pricing_tier_id
    WHERE ptdl.limit_key = 'lane_pairs'
      AND pt.account_type = 'lsp'
  LOOP
    -- Insert lane_pairs_per_card with the same value
    INSERT INTO public.pricing_tier_dynamic_limits (
      pricing_tier_id,
      limit_key,
      limit_value
    ) VALUES (
      v_tier.pricing_tier_id,
      'lane_pairs_per_card',
      v_tier.limit_value
    )
    ON CONFLICT (pricing_tier_id, limit_key) DO UPDATE
    SET limit_value = EXCLUDED.limit_value;
    
    RAISE NOTICE 'Migrated lane_pairs to lane_pairs_per_card for tier %', v_tier.pricing_tier_id;
  END LOOP;
END;
$$;