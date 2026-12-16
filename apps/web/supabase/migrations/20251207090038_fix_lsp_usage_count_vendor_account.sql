-- Fix LSP rate card and lane pair counting to include both:
-- 1. Internal rate cards (account_id = LSP) - owned by LSP, not yet assigned
-- 2. Customer-assigned rate cards (vendor_account_id = LSP) - assigned to customer
--
-- Previously only checked account_id which missed customer-assigned rate cards

-- 1. Fix get_unique_routes_count to use OR condition for LSP accounts
CREATE OR REPLACE FUNCTION public.get_unique_routes_count(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_account_type TEXT;
BEGIN
  -- Get account type to determine query logic
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;

  IF v_account_type = 'lsp' THEN
    -- For LSP: count lane pairs from rate cards where LSP is owner OR vendor
    SELECT COUNT(DISTINCT
      CONCAT(
        COALESCE(rclp.origin_location_code, ''),
        '->',
        COALESCE(rclp.port_of_loading_code, ''),
        '->',
        COALESCE(rclp.port_of_discharge_code, ''),
        '->',
        COALESCE(rclp.delivery_location_code, '')
      )
    ) INTO v_count
    FROM rate_card_lane_pairs rclp
    JOIN rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE (rc.account_id = p_account_id OR rc.vendor_account_id = p_account_id)
      AND rc.approval_status = 'approved'
      AND rc.is_active = true;
  ELSE
    -- For non-LSP (shipper): count lane pairs from rate cards owned by account
    SELECT COUNT(DISTINCT
      CONCAT(
        COALESCE(rclp.origin_location_code, ''),
        '->',
        COALESCE(rclp.port_of_loading_code, ''),
        '->',
        COALESCE(rclp.port_of_discharge_code, ''),
        '->',
        COALESCE(rclp.delivery_location_code, '')
      )
    ) INTO v_count
    FROM rate_card_lane_pairs rclp
    JOIN rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rc.account_id = p_account_id
      AND rc.approval_status = 'approved'
      AND rc.is_active = true;
  END IF;

  RETURN COALESCE(v_count, 0);
END;
$$;

-- 2. Fix calculate_lane_pair_overage to count rate cards with OR condition
CREATE OR REPLACE FUNCTION public.calculate_lane_pair_overage(
  p_account_id UUID,
  p_overage_rate NUMERIC DEFAULT 0.05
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
  v_account_type TEXT;
BEGIN
  -- Get account type
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;

  -- Get total allowance
  v_total_allowance := calculate_lane_pair_allowance(p_account_id);

  -- Get current usage (total unique routes)
  v_current_usage := get_unique_routes_count(p_account_id);

  -- Count active rate cards based on account type
  IF v_account_type = 'lsp' THEN
    -- For LSP: count rate cards where LSP is owner OR vendor
    SELECT COUNT(DISTINCT id) INTO v_rate_cards_count
    FROM public.rate_cards
    WHERE (account_id = p_account_id OR vendor_account_id = p_account_id)
      AND approval_status = 'approved'
      AND is_active = true;
  ELSE
    -- For non-LSP: count rate cards owned by account
    SELECT COUNT(*) INTO v_rate_cards_count
    FROM public.rate_cards
    WHERE account_id = p_account_id
      AND approval_status = 'approved'
      AND is_active = true;
  END IF;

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
      ELSE FORMAT('%s total lanes (%s cards x %s lanes/card)',
        v_total_allowance,
        COALESCE(v_rate_cards_limit, 0),
        COALESCE(v_lanes_per_card_limit, 0))
    END
  );
END;
$$;

-- 3. Create a helper function to count active rate cards for an account
CREATE OR REPLACE FUNCTION public.get_active_rate_cards_count(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
  v_account_type TEXT;
BEGIN
  -- Get account type
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;

  IF v_account_type = 'lsp' THEN
    -- For LSP: count rate cards where LSP is owner OR vendor
    SELECT COUNT(DISTINCT id) INTO v_count
    FROM public.rate_cards
    WHERE (account_id = p_account_id OR vendor_account_id = p_account_id)
      AND approval_status = 'approved'
      AND is_active = true;
  ELSE
    -- For non-LSP: count rate cards owned by account
    SELECT COUNT(*) INTO v_count
    FROM public.rate_cards
    WHERE account_id = p_account_id
      AND approval_status = 'approved'
      AND is_active = true;
  END IF;

  RETURN COALESCE(v_count, 0);
END;
$$;

-- 4. Update get_usage_summary to use the new rate cards count function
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
    SELECT unnest(enum_range(NULL::usage_metric_type))::TEXT as mt
  ),
  current_usage AS (
    SELECT
      ut.metric_type::TEXT as mt,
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
        WHEN ptdl.limit_key = 'storage_gb' THEN 'storage_gb'
        WHEN ptdl.limit_key = 'api_calls' THEN 'api_calls'
        WHEN ptdl.limit_key = 'email_notifications' THEN 'email_notifications'
        WHEN ptdl.limit_key = 'custom_integrations' THEN 'custom_integrations'
        -- LSP-specific mappings
        WHEN ptdl.limit_key = 'customer_accounts' AND v_account_type = 'lsp' THEN 'customer_accounts'
        WHEN ptdl.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN 'lane_pairs'
        WHEN ptdl.limit_key = 'rate_cards_active' THEN 'rate_cards_active'
        -- Fallback
        ELSE ptdl.limit_key
      END as mt
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key NOT IN ('lane_pairs_per_card') -- Exclude this as it's used in multiplication
  ),
  -- Calculate actual usage including LSP-specific metrics
  calculated_usage AS (
    SELECT
      mts.mt,
      CASE
        WHEN mts.mt = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'current_usage')::INTEGER, 0)
        WHEN mts.mt = 'rate_cards_active' AND v_account_type = 'lsp' THEN
          public.get_active_rate_cards_count(p_account_id)
        WHEN mts.mt = 'customer_accounts' AND v_account_type = 'lsp' THEN
          public.get_customer_accounts_count(p_account_id)
        ELSE
          COALESCE(cu.usage, 0)
      END::INTEGER as usage
    FROM metric_types mts
    LEFT JOIN current_usage cu ON cu.mt = mts.mt
  )
  SELECT
    calc.mt,
    calc.usage as current_usage,
    CASE
      WHEN calc.mt = 'lane_pairs' AND v_account_type = 'lsp' THEN
        COALESCE((v_lane_pair_overage->>'total_allowance')::INTEGER, -1)
      ELSE
        COALESCE(lm.limit_value, -1)
    END::INTEGER as usage_limit,
    CASE
      WHEN calc.mt = 'lane_pairs' AND v_account_type = 'lsp' THEN
        COALESCE((v_lane_pair_overage->>'usage_percentage')::NUMERIC, 0)
      WHEN lm.limit_value IS NULL OR lm.limit_value = -1 THEN 0
      WHEN lm.limit_value = 0 THEN 0
      ELSE ROUND((calc.usage::NUMERIC / lm.limit_value::NUMERIC) * 100, 2)
    END as percentage_used,
    CASE
      WHEN calc.mt = 'invoices_processed' THEN true
      WHEN calc.mt = 'lane_pairs' AND v_account_type = 'lsp' THEN true
      ELSE false
    END as overage_allowed,
    CASE
      WHEN calc.mt = 'invoices_processed' THEN 0.10
      WHEN calc.mt = 'lane_pairs' AND v_account_type = 'lsp' THEN 0.05
      ELSE 0
    END as overage_rate
  FROM calculated_usage calc
  LEFT JOIN limit_mappings lm ON lm.mt = calc.mt;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_unique_routes_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.calculate_lane_pair_overage(UUID, NUMERIC) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_active_rate_cards_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- Add comments
COMMENT ON FUNCTION public.get_unique_routes_count IS
'Counts unique route combinations from approved+active rate cards. For LSP accounts, includes both owned and vendor rate cards.';

COMMENT ON FUNCTION public.get_active_rate_cards_count IS
'Counts approved+active rate cards for an account. For LSP accounts, includes both owned (account_id) and vendor (vendor_account_id) rate cards.';

COMMENT ON FUNCTION public.calculate_lane_pair_overage IS
'Calculates lane pair overage for LSP accounts using multiplicative formula. Includes both owned and vendor rate cards.';
