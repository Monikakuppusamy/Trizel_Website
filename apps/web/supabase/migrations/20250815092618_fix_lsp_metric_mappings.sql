-- Fix LSP metric mappings to prevent duplicate tiles and show proper metrics
-- This addresses the issue where customer_accounts and lane_pairs both map to rate_cards_active

-- 1. First, let's add new enum values for LSP-specific metrics
-- Note: Adding enum values requires special handling in PostgreSQL
DO $$
BEGIN
  -- Check if customer_accounts doesn't exist, then add it
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum 
    WHERE enumlabel = 'customer_accounts' 
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'usage_metric_type')
  ) THEN
    ALTER TYPE usage_metric_type ADD VALUE IF NOT EXISTS 'customer_accounts';
  END IF;
  
  -- Check if lane_pairs doesn't exist, then add it
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum 
    WHERE enumlabel = 'lane_pairs' 
    AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'usage_metric_type')
  ) THEN
    ALTER TYPE usage_metric_type ADD VALUE IF NOT EXISTS 'lane_pairs';
  END IF;
END;
$$;

-- COMMIT is required here for the new enum values to be available
-- In a migration context, this is handled by the migration runner

-- 2. Create function to count unique routes (lane pairs) for an account
CREATE OR REPLACE FUNCTION public.get_unique_routes_count(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER;
BEGIN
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
  
  RETURN COALESCE(v_count, 0);
END;
$$;

-- 3. Create function to count customer accounts for an LSP
CREATE OR REPLACE FUNCTION public.get_customer_accounts_count(p_account_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_count INTEGER := 0;
BEGIN
  -- Try to count from customer_relationships if the table exists
  BEGIN
    SELECT COUNT(DISTINCT customer_account_id) INTO v_count
    FROM customer_relationships
    WHERE lsp_account_id = p_account_id
      AND status = 'active';
  EXCEPTION
    WHEN undefined_table THEN
      v_count := 0;
    WHEN undefined_column THEN
      v_count := 0;
  END;
  
  -- If no relationships found, try rate card assignments as fallback
  IF v_count = 0 THEN
    BEGIN
      SELECT COUNT(DISTINCT customer_account_id) INTO v_count
      FROM rate_card_customer_assignments rca
      JOIN rate_cards rc ON rc.id = rca.rate_card_id
      WHERE rc.account_id = p_account_id
        AND rca.is_active = true
        AND rc.approval_status = 'approved'
        AND rc.is_active = true;
    EXCEPTION
      WHEN undefined_table THEN
        v_count := 0;
      WHEN undefined_column THEN
        v_count := 0;
    END;
  END IF;
  
  RETURN v_count;
END;
$$;

-- 4. Update the get_usage_summary function to properly handle LSP metrics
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
    
  -- If still no pricing tier, return empty result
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
        WHEN ptdl.limit_key = 'rate_cards' THEN 'rate_cards_active'
        -- Fallback
        ELSE ptdl.limit_key
      END as metric_type
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
  ),
  -- Calculate actual usage including LSP-specific metrics
  calculated_usage AS (
    SELECT 
      mt.metric_type,
      CASE 
        WHEN mt.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 
          public.get_unique_routes_count(p_account_id)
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
    COALESCE(lm.limit_value, -1)::INTEGER as usage_limit,
    CASE 
      WHEN lm.limit_value IS NULL OR lm.limit_value = -1 THEN 0
      WHEN lm.limit_value = 0 THEN 0
      ELSE ROUND((calc.usage::NUMERIC / lm.limit_value::NUMERIC) * 100, 2)
    END as percentage_used,
    -- For now, hardcode overage settings until the schema is updated
    CASE 
      WHEN calc.metric_type = 'invoices_processed' THEN true
      ELSE false
    END as overage_allowed,
    -- Hardcode overage rates for now
    CASE 
      WHEN calc.metric_type = 'invoices_processed' THEN 0.10
      ELSE 0
    END as overage_rate
  FROM calculated_usage calc
  LEFT JOIN limit_mappings lm ON lm.metric_type = calc.metric_type;
END;
$$;

-- 5. Update the comprehensive dashboard function as well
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
    COALESCE(pt.display_name, 'Free Tier'),
    COALESCE(
      CASE 
        WHEN bc.period_interval = 'month' THEN pt.monthly_price
        WHEN bc.period_interval = 'year' THEN pt.annual_price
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
        WHEN ptdl.limit_key = 'lane_pairs' AND v_account_type = 'lsp' THEN 'lane_pairs'
        WHEN ptdl.limit_key = 'rate_cards' THEN 'rate_cards_active'
        -- Fallback
        ELSE ptdl.limit_key
      END as metric_type
    FROM public.pricing_tier_dynamic_limits ptdl
    WHERE ptdl.pricing_tier_id = v_pricing_tier_id
  ),
  calculated_usage AS (
    SELECT 
      mt.metric_type,
      CASE 
        WHEN mt.metric_type = 'lane_pairs' AND v_account_type = 'lsp' THEN 
          public.get_unique_routes_count(p_account_id)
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
      'limit_value', CASE WHEN lm.limit_value = -1 THEN NULL ELSE lm.limit_value END,
      'percentage_used', CASE 
        WHEN lm.limit_value IS NULL OR lm.limit_value <= 0 THEN 0
        ELSE ROUND((calc.usage::NUMERIC / lm.limit_value::NUMERIC) * 100, 2)
      END,
      'overage_allowed', CASE 
        WHEN calc.metric_type = 'invoices_processed' THEN true
        ELSE false
      END,
      'overage_rate', CASE 
        WHEN calc.metric_type = 'invoices_processed' THEN 0.10
        ELSE 0
      END,
      'overage_charges', CASE 
        WHEN calc.metric_type = 'invoices_processed' AND calc.usage > COALESCE(lm.limit_value, 0) AND lm.limit_value > 0 THEN
          (calc.usage - lm.limit_value) * 0.10
        ELSE 0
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
    'usage_details', COALESCE(v_usage_details, '[]'::jsonb)
  );

  RETURN v_result;
END;
$$;

-- 6. Note: Initialization of tracking for new metrics will be done in a separate migration
-- This is because PostgreSQL requires the enum values to be committed before use in the same transaction

-- Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.get_unique_routes_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_customer_accounts_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_comprehensive_usage_dashboard(UUID) TO authenticated;

-- Add helpful comments
COMMENT ON FUNCTION public.get_unique_routes_count IS 
'Counts unique route combinations (origin->POL->POD->destination) from approved rate cards';

COMMENT ON FUNCTION public.get_customer_accounts_count IS 
'Counts distinct customer accounts that have active rate cards from this LSP';

COMMENT ON FUNCTION public.get_usage_summary IS 
'Returns usage summary with proper LSP-specific metrics mapping';

COMMENT ON FUNCTION public.get_comprehensive_usage_dashboard IS 
'Returns comprehensive usage dashboard with LSP-specific metrics properly mapped';