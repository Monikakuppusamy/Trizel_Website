-- Add shipper-specific metrics to usage summary
-- Shippers need to see: lsp_connections count vs their limit

-- 1. Add lsp_connections to usage_metric_type enum if not exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'lsp_connections'
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'usage_metric_type')
  ) THEN
    ALTER TYPE usage_metric_type ADD VALUE 'lsp_connections';
  END IF;
END;
$$;

-- 2. Create function to count LSP connections for a shipper account
CREATE OR REPLACE FUNCTION public.get_lsp_connections_count(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
  v_account_type TEXT;
BEGIN
  -- Get account type
  SELECT account_type INTO v_account_type
  FROM public.accounts
  WHERE id = p_account_id;

  -- Only count for shipper accounts
  IF v_account_type != 'shipper' THEN
    RETURN 0;
  END IF;

  -- Count unique LSP vendors connected to this shipper
  -- via rate cards where shipper is owner and LSP is vendor
  SELECT COUNT(DISTINCT vendor_account_id) INTO v_count
  FROM public.rate_cards
  WHERE account_id = p_account_id
    AND vendor_account_id IS NOT NULL
    AND vendor_account_id != account_id
    AND approval_status = 'approved'
    AND is_active = true;

  RETURN COALESCE(v_count, 0);
END;
$$;

-- 3. Update get_usage_summary to include shipper-specific metrics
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
        -- Shipper-specific mappings
        WHEN ptdl.limit_key = 'lsp_connections' AND v_account_type = 'shipper' THEN 'lsp_connections'
        -- Fallback
        ELSE ptdl.limit_key
      END as mt
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
      AND ptdl.limit_key NOT IN ('lane_pairs_per_card') -- Exclude this as it's used in multiplication
  ),
  -- Calculate actual usage including account-type-specific metrics
  calculated_usage AS (
    SELECT
      mts.mt,
      CASE
        -- LSP-specific metrics
        WHEN mts.mt = 'lane_pairs' AND v_account_type = 'lsp' THEN
          COALESCE((v_lane_pair_overage->>'current_usage')::INTEGER, 0)
        WHEN mts.mt = 'rate_cards_active' AND v_account_type = 'lsp' THEN
          public.get_active_rate_cards_count(p_account_id)
        WHEN mts.mt = 'customer_accounts' AND v_account_type = 'lsp' THEN
          public.get_customer_accounts_count(p_account_id)
        -- Shipper-specific metrics
        WHEN mts.mt = 'lsp_connections' AND v_account_type = 'shipper' THEN
          public.get_lsp_connections_count(p_account_id)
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
GRANT EXECUTE ON FUNCTION public.get_lsp_connections_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- Add comments
COMMENT ON FUNCTION public.get_lsp_connections_count IS
'Counts unique LSP vendors connected to a shipper account via approved+active rate cards.';
