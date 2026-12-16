-- =====================================================
-- Track Team Users for Usage Billing
-- =====================================================
-- This migration creates a function to track team members for usage billing,
-- excluding external roles (vendors for shippers, subcontractors/customers for LSPs)

-- Create a function to get billable team member count
CREATE OR REPLACE FUNCTION public.get_billable_team_member_count(
  p_account_id UUID
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_type TEXT;
  v_excluded_roles TEXT[];
  v_count INTEGER;
BEGIN
  -- Get the account type
  SELECT account_type INTO v_account_type
  FROM accounts
  WHERE id = p_account_id;
  
  IF NOT FOUND THEN
    RETURN 0;
  END IF;
  
  -- Determine which roles to exclude based on account type
  IF v_account_type = 'shipper' THEN
    -- For shippers, exclude vendors
    v_excluded_roles := ARRAY['vendor'];
  ELSIF v_account_type = 'lsp' THEN
    -- For LSPs, exclude subcontractors and customers
    v_excluded_roles := ARRAY['subcontractor', 'customer'];
  ELSE
    -- For other account types, count all members
    v_excluded_roles := ARRAY[]::TEXT[];
  END IF;
  
  -- Count team members excluding specific roles
  SELECT COUNT(DISTINCT am.user_id) INTO v_count
  FROM accounts_memberships am
  WHERE am.account_id = p_account_id
    AND (
      -- Include if excluded_roles is empty
      array_length(v_excluded_roles, 1) IS NULL
      OR
      -- Or if the role is not in the excluded list
      am.account_role != ALL(v_excluded_roles)
    );
  
  RETURN COALESCE(v_count, 0);
END;
$$;

-- Create a function to track team member changes
CREATE OR REPLACE FUNCTION public.track_team_member_usage()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_type TEXT;
  v_is_excluded BOOLEAN := FALSE;
  v_current_count INTEGER;
BEGIN
  -- Get the account type
  SELECT account_type INTO v_account_type
  FROM accounts
  WHERE id = COALESCE(NEW.account_id, OLD.account_id);
  
  -- Check if this role should be excluded from billing
  IF v_account_type = 'shipper' THEN
    -- For shippers, exclude vendors
    v_is_excluded := COALESCE(NEW.account_role, OLD.account_role) = 'vendor';
  ELSIF v_account_type = 'lsp' THEN
    -- For LSPs, exclude subcontractors and customers
    v_is_excluded := COALESCE(NEW.account_role, OLD.account_role) IN ('subcontractor', 'customer');
  END IF;
  
  -- If this is an excluded role, don't track it
  IF v_is_excluded THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  
  -- Get current billable member count
  v_current_count := get_billable_team_member_count(COALESCE(NEW.account_id, OLD.account_id));
  
  -- Update usage tracking with the current count
  -- This will set the usage to the current total, not increment
  INSERT INTO usage_tracking (
    account_id,
    metric_type,
    quantity,
    unit,
    period_start,
    period_end,
    metadata
  ) VALUES (
    COALESCE(NEW.account_id, OLD.account_id),
    'users_active'::usage_metric_type,
    v_current_count,
    'count',
    date_trunc('month', CURRENT_DATE)::DATE,
    (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE,
    jsonb_build_object(
      'action', TG_OP,
      'user_id', COALESCE(NEW.user_id, OLD.user_id),
      'role', COALESCE(NEW.account_role, OLD.account_role),
      'timestamp', NOW()
    )
  )
  ON CONFLICT (account_id, metric_type, period_start, period_end)
  DO UPDATE SET
    quantity = EXCLUDED.quantity,
    metadata = usage_tracking.metadata || EXCLUDED.metadata,
    updated_at = NOW();
  
  RETURN COALESCE(NEW, OLD);
END;
$$;

-- Create trigger for tracking team member changes
DROP TRIGGER IF EXISTS track_team_member_usage_trigger ON accounts_memberships;
CREATE TRIGGER track_team_member_usage_trigger
  AFTER INSERT OR UPDATE OR DELETE ON accounts_memberships
  FOR EACH ROW
  EXECUTE FUNCTION track_team_member_usage();

-- Update the get_usage_summary function to properly format the response
DROP FUNCTION IF EXISTS public.get_usage_summary(UUID);

CREATE OR REPLACE FUNCTION public.get_usage_summary(p_account_id UUID)
RETURNS TABLE (
  metric_type usage_metric_type,
  current_usage NUMERIC,
  usage_limit NUMERIC,
  percentage_used NUMERIC,
  overage_allowed BOOLEAN,
  overage_rate NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH billing_info AS (
    -- Get the account's current billing cycle and pricing tier
    SELECT 
      bc.pricing_tier_id,
      bc.period_start,
      bc.period_end
    FROM billing_cycles bc
    WHERE bc.account_id = p_account_id
      AND bc.status = 'active'
      AND bc.period_start <= CURRENT_DATE
      AND bc.period_end >= CURRENT_DATE
    ORDER BY bc.created_at DESC
    LIMIT 1
  ),
  usage_data AS (
    -- Get current usage for all metrics
    SELECT 
      ut.metric_type,
      SUM(ut.quantity) as total_usage
    FROM usage_tracking ut
    CROSS JOIN billing_info bi
    WHERE ut.account_id = p_account_id
      AND ut.period_start = bi.period_start
      AND ut.period_end = bi.period_end
    GROUP BY ut.metric_type
  )
  SELECT 
    metrics.metric_type,
    COALESCE(ud.total_usage, 0)::NUMERIC as current_usage,
    ul.limit_value::NUMERIC as usage_limit,
    CASE 
      WHEN ul.limit_value IS NULL THEN 0
      WHEN ul.limit_value = 0 THEN 100
      ELSE ROUND((COALESCE(ud.total_usage, 0)::NUMERIC / ul.limit_value::NUMERIC) * 100, 2)
    END as percentage_used,
    COALESCE(ul.overage_allowed, false) as overage_allowed,
    ul.overage_rate::NUMERIC
  FROM (
    -- Generate all possible metric types
    SELECT unnest(enum_range(NULL::usage_metric_type)) as metric_type
  ) metrics
  LEFT JOIN usage_data ud ON ud.metric_type = metrics.metric_type
  LEFT JOIN billing_info bi ON true
  LEFT JOIN usage_limits ul ON ul.pricing_tier_id = bi.pricing_tier_id
    AND ul.metric_type = metrics.metric_type
  ORDER BY 
    CASE metrics.metric_type
      WHEN 'invoices_processed' THEN 1
      WHEN 'storage_gb' THEN 2
      WHEN 'users_active' THEN 3
      WHEN 'rate_cards_active' THEN 4
      WHEN 'api_calls' THEN 5
      WHEN 'email_notifications' THEN 6
      WHEN 'custom_integrations' THEN 7
      ELSE 8
    END;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.get_billable_team_member_count(UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.track_team_member_usage() TO service_role;
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- Initialize usage tracking for existing accounts
-- This will count current team members (excluding vendors/subcontractors/customers)
DO $$
DECLARE
  v_account RECORD;
  v_member_count INTEGER;
  v_current_month_start DATE;
  v_current_month_end DATE;
BEGIN
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_current_month_end := (date_trunc('month', CURRENT_DATE) + interval '1 month' - interval '1 day')::DATE;
  
  -- For each non-personal account
  FOR v_account IN 
    SELECT id, account_type 
    FROM accounts 
    WHERE is_personal_account = false
  LOOP
    -- Get billable member count
    v_member_count := get_billable_team_member_count(v_account.id);
    
    -- Track the usage
    IF v_member_count > 0 THEN
      INSERT INTO usage_tracking (
        account_id,
        metric_type,
        quantity,
        unit,
        period_start,
        period_end,
        metadata
      ) VALUES (
        v_account.id,
        'users_active'::usage_metric_type,
        v_member_count,
        'count',
        v_current_month_start,
        v_current_month_end,
        jsonb_build_object(
          'initial_count', true,
          'account_type', v_account.account_type,
          'counted_at', NOW()
        )
      )
      ON CONFLICT (account_id, metric_type, period_start, period_end)
      DO UPDATE SET
        quantity = EXCLUDED.quantity,
        metadata = usage_tracking.metadata || EXCLUDED.metadata,
        updated_at = NOW();
    END IF;
  END LOOP;
END;
$$;

-- Add helpful comments
COMMENT ON FUNCTION public.get_billable_team_member_count IS 'Returns the count of team members that should be billed. Excludes vendors for shippers and subcontractors/customers for LSPs.';
COMMENT ON FUNCTION public.track_team_member_usage IS 'Tracks team member changes for usage billing, excluding external roles based on account type.';