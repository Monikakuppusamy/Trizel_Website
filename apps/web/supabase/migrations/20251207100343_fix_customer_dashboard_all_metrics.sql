-- Fix get_comprehensive_usage_dashboard to include all account-type-specific metrics
-- This ensures the customer-facing dashboard shows:
-- 1. LSP-specific metrics: lane_pairs, rate_cards_active, customer_accounts (using get_active_rate_cards_count)
-- 2. Shipper-specific metrics: lsp_connections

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
        WHEN ptdl.limit_key = 'storage_gb' THEN 'storage_gb'
        WHEN ptdl.limit_key = 'api_calls' THEN 'api_calls'
        WHEN ptdl.limit_key = 'email_notifications' THEN 'email_notifications'
        WHEN ptdl.limit_key = 'custom_integrations' THEN 'custom_integrations'
        -- LSP-specific mappings
        WHEN ptdl.limit_key = 'customer_accounts' AND v_account_type = 'lsp' THEN 'customer_accounts'
        WHEN ptdl.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN 'lane_pairs'
        WHEN ptdl.limit_key = 'rate_cards_active' THEN 'rate_cards_active'
        -- Shipper-specific mappings
        WHEN ptdl.limit_key = 'lsp_connections' AND v_account_type = 'shipper' THEN 'lsp_connections'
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
        -- LSP-specific metrics
        WHEN mt.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'current_usage')::INTEGER, 0)
        WHEN mt.metric_type = 'rate_cards_active' AND v_account_type = 'lsp' THEN
          public.get_active_rate_cards_count(p_account_id)
        WHEN mt.metric_type = 'customer_accounts' AND v_account_type = 'lsp' THEN
          public.get_customer_accounts_count(p_account_id)
        -- Shipper-specific metrics
        WHEN mt.metric_type = 'lsp_connections' AND v_account_type = 'shipper' THEN
          public.get_lsp_connections_count(p_account_id)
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

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_comprehensive_usage_dashboard(UUID) TO authenticated, service_role;

-- Add comments
COMMENT ON FUNCTION public.get_comprehensive_usage_dashboard IS
'Returns comprehensive usage dashboard data for customer-facing pages.
Includes all account-type-specific metrics:
- LSP: lane_pairs, rate_cards_active (using get_active_rate_cards_count), customer_accounts
- Shipper: lsp_connections';
