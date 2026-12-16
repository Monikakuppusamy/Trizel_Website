-- Fix get_comprehensive_usage_dashboard to show ALL limits from the pricing tier
-- Previously it only showed metrics from the usage_metric_type enum
-- Now it includes all limits from pricing_tier_dynamic_limits joined with pricing_limit_definitions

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

  -- If no pricing tier, return minimal result
  IF v_pricing_tier_id IS NULL THEN
    v_result := jsonb_build_object(
      'account_id', p_account_id,
      'account_type', v_account_type,
      'period_start', v_current_month_start,
      'period_end', v_current_month_end,
      'billing_period_start', v_current_month_start,
      'billing_period_end', v_current_month_end,
      'pricing_tier_id', NULL,
      'pricing_tier_name', 'No Plan',
      'base_amount', 0,
      'overage_amount', 0,
      'total_amount', 0,
      'usage_details', '[]'::jsonb,
      'lane_pair_details', NULL
    );
    RETURN v_result;
  END IF;

  -- Get lane pair overage for LSP accounts
  IF v_account_type = 'lsp' THEN
    v_lane_pair_overage := calculate_lane_pair_overage(p_account_id);
  END IF;

  -- Get ALL limits from the pricing tier with their definitions
  -- This includes limits that may not be in the usage_metric_type enum
  WITH tier_limits AS (
    SELECT
      pld.limit_key,
      pld.display_name,
      pld.unit_name,
      COALESCE(ptdl.limit_value, 0) as limit_value
    FROM public.pricing_limit_definitions pld
    INNER JOIN public.pricing_tier_dynamic_limits ptdl
      ON pld.limit_key = ptdl.limit_key
      AND ptdl.pricing_tier_id = v_pricing_tier_id
    WHERE v_account_type = ANY(pld.account_types)
      AND pld.is_active = true
      AND pld.limit_key NOT IN ('lane_pairs_per_card') -- Exclude multiplicative helper
    ORDER BY pld.sort_order, pld.display_name
  ),
  -- Get current usage from usage_tracking for metrics that exist there
  current_usage AS (
    SELECT
      ut.metric_type::TEXT as limit_key,
      COALESCE(SUM(ut.quantity), 0)::INTEGER as usage
    FROM public.usage_tracking ut
    WHERE ut.account_id = p_account_id
      AND ut.period_start >= v_current_month_start
      AND ut.period_end <= v_current_month_end
    GROUP BY ut.metric_type
  ),
  -- Calculate usage for each limit
  calculated_metrics AS (
    SELECT
      tl.limit_key,
      tl.display_name,
      tl.unit_name,
      tl.limit_value,
      CASE
        -- LSP-specific calculated metrics
        WHEN tl.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'current_usage')::INTEGER, 0)
        WHEN tl.limit_key = 'rate_cards_active' AND v_account_type = 'lsp' THEN
          public.get_active_rate_cards_count(p_account_id)
        WHEN tl.limit_key = 'customer_accounts' AND v_account_type = 'lsp' THEN
          public.get_customer_accounts_count(p_account_id)
        -- Shipper-specific calculated metrics
        WHEN tl.limit_key = 'lsp_connections' AND v_account_type = 'shipper' THEN
          public.get_lsp_connections_count(p_account_id)
        -- Map limit_key to usage_tracking metric_type
        WHEN tl.limit_key = 'users' THEN
          COALESCE((SELECT usage FROM current_usage WHERE limit_key = 'users_active'), 0)
        WHEN tl.limit_key = 'invoices' THEN
          COALESCE((SELECT usage FROM current_usage WHERE limit_key = 'invoices_processed'), 0)
        WHEN tl.limit_key = 'storage_gb' THEN
          COALESCE((SELECT usage FROM current_usage WHERE limit_key = 'storage_gb'), 0)
        WHEN tl.limit_key = 'api_calls' THEN
          COALESCE((SELECT usage FROM current_usage WHERE limit_key = 'api_calls'), 0)
        -- Default: try to find matching usage_tracking entry
        ELSE
          COALESCE((SELECT usage FROM current_usage WHERE limit_key = tl.limit_key), 0)
      END::INTEGER as current_usage
    FROM tier_limits tl
  )
  SELECT jsonb_agg(
    jsonb_build_object(
      'metric_type', cm.limit_key,
      'display_name', cm.display_name,
      'unit_name', cm.unit_name,
      'current_usage', cm.current_usage,
      'limit_value', CASE
        WHEN cm.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'total_allowance')::INTEGER, cm.limit_value)
        WHEN cm.limit_value = -1 THEN NULL -- Unlimited
        ELSE cm.limit_value
      END,
      'percentage_used', CASE
        WHEN cm.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'usage_percentage')::NUMERIC, 0)
        WHEN cm.limit_value IS NULL OR cm.limit_value <= 0 THEN 0
        ELSE ROUND((cm.current_usage::NUMERIC / cm.limit_value::NUMERIC) * 100, 2)
      END,
      'overage_allowed', CASE
        WHEN cm.limit_key = 'invoices' THEN true
        WHEN cm.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN true
        ELSE false
      END,
      'overage_rate', CASE
        WHEN cm.limit_key = 'invoices' THEN 0.10
        WHEN cm.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN 0.05
        ELSE 0
      END,
      'overage_charges', CASE
        WHEN cm.limit_key = 'invoices' AND cm.current_usage > cm.limit_value AND cm.limit_value > 0 THEN
          (cm.current_usage - cm.limit_value) * 0.10
        WHEN cm.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'overage_charge')::NUMERIC, 0)
        ELSE 0
      END,
      'limit_display', CASE
        WHEN cm.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN
          v_lane_pair_overage->>'limit_display'
        ELSE NULL
      END
    )
  ) INTO v_usage_details
  FROM calculated_metrics cm;

  -- Calculate total overage charges
  SELECT COALESCE(SUM((obj->>'overage_charges')::NUMERIC), 0)
  INTO v_total_overage
  FROM jsonb_array_elements(COALESCE(v_usage_details, '[]'::jsonb)) obj;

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

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_comprehensive_usage_dashboard(UUID) TO authenticated, service_role;

-- Add comments
COMMENT ON FUNCTION public.get_comprehensive_usage_dashboard IS
'Returns comprehensive usage dashboard data showing ALL limits from the pricing tier.
Includes display_name and unit_name from pricing_limit_definitions for proper UI rendering.
Dynamically handles any limit types added via the admin UI.';
