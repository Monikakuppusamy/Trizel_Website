-- Comprehensive fix for get_usage_summary function
-- Issues fixed:
-- 1. Column name: limit_definition_id -> limit_key
-- 2. Mapping between limit_key and usage_metric_type
-- 3. Handle has_overage_pricing column that doesn't exist
-- 4. Proper handling of billing cycles with null pricing_tier_id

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
    AND bc.pricing_tier_id IS NOT NULL  -- Only get if pricing_tier_id is set
  ORDER BY bc.created_at DESC
  LIMIT 1;

  -- If no pricing tier found, try to get from subscription requests (for manual billing)
  IF v_pricing_tier_id IS NULL THEN
    -- Try to get pricing tier from activated subscription request
    SELECT sr.pricing_tier_id INTO v_pricing_tier_id
    FROM public.subscription_requests sr
    WHERE sr.account_id = p_account_id
      AND sr.status = 'activated'
    ORDER BY sr.activated_at DESC
    LIMIT 1;
  END IF;
    
  -- If still no pricing tier, return empty result
  IF v_pricing_tier_id IS NULL THEN
    -- Return empty result set with proper structure for all metric types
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
  -- Map limit keys to metric types based on the actual data
  limit_mappings AS (
    SELECT 
      ptdl.limit_key,
      ptdl.limit_value,
      CASE ptdl.limit_key
        WHEN 'invoices' THEN 'invoices_processed'
        WHEN 'users' THEN 'users_active'
        WHEN 'storage' THEN 'storage_gb'
        WHEN 'api_calls' THEN 'api_calls'
        WHEN 'rate_cards' THEN 'rate_cards_active'
        WHEN 'email_notifications' THEN 'email_notifications'
        WHEN 'custom_integrations' THEN 'custom_integrations'
        -- Add more mappings as needed
        ELSE ptdl.limit_key  -- Fallback to the key itself
      END as metric_type
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
  )
  SELECT 
    mt.metric_type,
    COALESCE(cu.usage, 0)::INTEGER as current_usage,
    COALESCE(lm.limit_value, -1)::INTEGER as usage_limit,  -- -1 for unlimited
    CASE 
      WHEN lm.limit_value IS NULL OR lm.limit_value = -1 THEN 0
      WHEN lm.limit_value = 0 THEN 0
      ELSE ROUND((COALESCE(cu.usage, 0)::NUMERIC / lm.limit_value::NUMERIC) * 100, 2)
    END as percentage_used,
    -- For now, hardcode overage settings until the schema is updated
    CASE 
      WHEN mt.metric_type = 'invoices_processed' THEN true
      ELSE false
    END as overage_allowed,
    -- Hardcode overage rates for now
    CASE 
      WHEN mt.metric_type = 'invoices_processed' THEN 0.10
      ELSE 0
    END as overage_rate
  FROM metric_types mt
  LEFT JOIN current_usage cu ON cu.metric_type = mt.metric_type
  LEFT JOIN limit_mappings lm ON lm.metric_type = mt.metric_type;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- Update comment
COMMENT ON FUNCTION public.get_usage_summary IS 'Returns usage summary with limits based on account pricing tier using dynamic limits system, with proper limit key to metric type mapping';