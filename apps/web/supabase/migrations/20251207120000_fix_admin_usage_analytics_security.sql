-- Fix Admin Usage Analytics Security
-- This migration:
-- 1. Adds super admin RLS policies for usage_tracking and usage_alerts tables
-- 2. Updates RPC analytics functions to require super admin authorization
--
-- Related files:
-- - schemas/14-super-admin.sql: Schema reference for super admin policies
-- - migrations/20250724213112_add_usage_analytics_functions.sql: Original RPC functions

-- ============================================================================
-- SECTION 1: Super Admin RLS Policies for Usage Tables
-- ============================================================================

-- Super Admin policy for usage_tracking table
-- Note: Existing policies may restrict access; this permissive policy allows super admins to view ALL usage tracking data
DROP POLICY IF EXISTS "super_admins_access_usage_tracking" ON public.usage_tracking;
CREATE POLICY super_admins_access_usage_tracking
    ON public.usage_tracking
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());

-- Super Admin policy for usage_alerts table
-- Note: Existing policies may restrict access; this permissive policy allows super admins to view ALL usage alerts
DROP POLICY IF EXISTS "super_admins_access_usage_alerts" ON public.usage_alerts;
CREATE POLICY super_admins_access_usage_alerts
    ON public.usage_alerts
    AS PERMISSIVE
    FOR SELECT
    TO authenticated
    USING (public.is_super_admin());

-- ============================================================================
-- SECTION 2: Secure RPC Analytics Functions with Super Admin Authorization
-- ============================================================================

-- Function to get usage analytics for admin dashboard (SECURED)
-- Added authorization check at the start to ensure only super admins can access
CREATE OR REPLACE FUNCTION public.get_usage_analytics(
  p_start_date DATE DEFAULT (CURRENT_DATE - INTERVAL '30 days')::DATE,
  p_end_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  -- Overall metrics
  total_accounts BIGINT,
  active_accounts BIGINT,
  total_revenue DECIMAL,
  total_invoices BIGINT,
  total_storage_gb DECIMAL,

  -- Growth metrics
  new_accounts_count BIGINT,
  growth_rate DECIMAL,

  -- Top metrics by account type
  shipper_accounts BIGINT,
  lsp_accounts BIGINT,
  vendor_accounts BIGINT,

  -- Revenue breakdown
  subscription_revenue DECIMAL,
  overage_revenue DECIMAL,

  -- Usage trends (JSON)
  daily_usage_trend JSONB,
  metric_breakdown JSONB,
  top_accounts JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_daily_trend JSONB;
  v_metric_breakdown JSONB;
  v_top_accounts JSONB;
  v_prev_period_accounts BIGINT;
BEGIN
  -- Authorization: Only super admins can access system-wide analytics
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied: Super admin privileges required';
  END IF;

  -- Get daily usage trend
  SELECT jsonb_agg(
    jsonb_build_object(
      'date', period_date,
      'invoices', invoices_count,
      'storage_gb', storage_gb,
      'api_calls', api_calls,
      'active_users', active_users
    ) ORDER BY period_date
  ) INTO v_daily_trend
  FROM (
    SELECT
      DATE(period_start) as period_date,
      SUM(CASE WHEN metric_type = 'invoices_processed' THEN quantity ELSE 0 END) as invoices_count,
      SUM(CASE WHEN metric_type = 'storage_gb' THEN quantity ELSE 0 END) as storage_gb,
      SUM(CASE WHEN metric_type = 'api_calls' THEN quantity ELSE 0 END) as api_calls,
      SUM(CASE WHEN metric_type = 'users_active' THEN quantity ELSE 0 END) as active_users
    FROM usage_tracking
    WHERE period_start >= p_start_date
      AND period_start <= p_end_date
    GROUP BY DATE(period_start)
  ) daily_data;

  -- Get metric breakdown
  SELECT jsonb_agg(
    jsonb_build_object(
      'metric', metric_type,
      'total_usage', total_usage,
      'accounts_using', accounts_using,
      'average_per_account', avg_usage
    )
  ) INTO v_metric_breakdown
  FROM (
    SELECT
      metric_type,
      SUM(quantity) as total_usage,
      COUNT(DISTINCT account_id) as accounts_using,
      AVG(quantity) as avg_usage
    FROM usage_tracking
    WHERE period_start >= p_start_date
      AND period_start <= p_end_date
    GROUP BY metric_type
  ) metric_data;

  -- Get top accounts by usage
  SELECT jsonb_agg(
    jsonb_build_object(
      'account_id', account_id,
      'account_name', account_name,
      'account_type', account_type,
      'total_invoices', total_invoices,
      'total_charges', total_charges,
      'is_overage', has_overage
    ) ORDER BY total_charges DESC
  ) INTO v_top_accounts
  FROM (
    SELECT
      ut.account_id,
      a.name as account_name,
      a.account_type,
      SUM(CASE WHEN ut.metric_type = 'invoices_processed' THEN ut.quantity ELSE 0 END) as total_invoices,
      SUM(
        CASE
          WHEN ul.overage_allowed AND ut.quantity > ul.limit_value
          THEN (ut.quantity - ul.limit_value) * ul.overage_rate
          ELSE 0
        END
      ) as total_charges,
      BOOL_OR(ut.quantity > COALESCE(ul.limit_value, ut.quantity + 1)) as has_overage
    FROM usage_tracking ut
    JOIN accounts a ON a.id = ut.account_id
    LEFT JOIN billing_cycles bc ON bc.account_id = ut.account_id
      AND bc.period_start <= ut.period_start
      AND bc.period_end >= ut.period_end
    LEFT JOIN usage_limits ul ON ul.pricing_tier_id = bc.pricing_tier_id
      AND ul.metric_type = ut.metric_type
    WHERE ut.period_start >= p_start_date
      AND ut.period_start <= p_end_date
    GROUP BY ut.account_id, a.name, a.account_type
    LIMIT 20
  ) top_data;

  -- Get accounts count for previous period for growth calculation
  SELECT COUNT(DISTINCT id) INTO v_prev_period_accounts
  FROM accounts
  WHERE created_at < p_start_date
    AND is_personal_account = false;

  -- Return aggregated data
  RETURN QUERY
  SELECT
    -- Overall metrics
    COUNT(DISTINCT a.id) FILTER (WHERE a.is_personal_account = false),
    COUNT(DISTINCT ut.account_id),
    COALESCE(SUM(bc.total_amount), 0),
    COALESCE(SUM(ut.quantity) FILTER (WHERE ut.metric_type = 'invoices_processed'), 0)::BIGINT,
    COALESCE(SUM(ut.quantity) FILTER (WHERE ut.metric_type = 'storage_gb'), 0),

    -- Growth metrics
    COUNT(DISTINCT a.id) FILTER (WHERE a.created_at >= p_start_date AND a.created_at <= p_end_date AND a.is_personal_account = false),
    CASE
      WHEN v_prev_period_accounts > 0
      THEN ((COUNT(DISTINCT a.id) FILTER (WHERE a.is_personal_account = false)::DECIMAL - v_prev_period_accounts) / v_prev_period_accounts * 100)
      ELSE 100
    END,

    -- Account type breakdown
    COUNT(DISTINCT a.id) FILTER (WHERE a.account_type = 'shipper' AND a.is_personal_account = false),
    COUNT(DISTINCT a.id) FILTER (WHERE a.account_type = 'lsp' AND a.is_personal_account = false),
    COUNT(DISTINCT a.id) FILTER (WHERE a.account_type = 'vendor' AND a.is_personal_account = false),

    -- Revenue breakdown
    COALESCE(SUM(bc.base_amount), 0),
    COALESCE(SUM(bc.overage_amount), 0),

    -- Trends
    v_daily_trend,
    v_metric_breakdown,
    v_top_accounts
  FROM accounts a
  LEFT JOIN usage_tracking ut ON ut.account_id = a.id
    AND ut.period_start >= p_start_date
    AND ut.period_start <= p_end_date
  LEFT JOIN billing_cycles bc ON bc.account_id = a.id
    AND bc.period_start >= p_start_date
    AND bc.period_end <= p_end_date;
END;
$$;

-- Function to get usage comparison between periods (SECURED)
-- Added authorization check at the start to ensure only super admins can access
CREATE OR REPLACE FUNCTION public.get_usage_comparison(
  p_current_start DATE DEFAULT (CURRENT_DATE - INTERVAL '30 days')::DATE,
  p_current_end DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  metric_type usage_metric_type,
  current_period_usage DECIMAL,
  previous_period_usage DECIMAL,
  change_amount DECIMAL,
  change_percentage DECIMAL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_period_length INTEGER;
  v_prev_start DATE;
  v_prev_end DATE;
BEGIN
  -- Authorization: Only super admins can access system-wide analytics
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied: Super admin privileges required';
  END IF;

  -- Calculate period length
  v_period_length := p_current_end - p_current_start;
  v_prev_start := p_current_start - v_period_length;
  v_prev_end := p_current_start - 1;

  RETURN QUERY
  WITH current_usage AS (
    SELECT
      metric_type,
      SUM(quantity) as total_usage
    FROM usage_tracking
    WHERE period_start >= p_current_start
      AND period_start <= p_current_end
    GROUP BY metric_type
  ),
  previous_usage AS (
    SELECT
      metric_type,
      SUM(quantity) as total_usage
    FROM usage_tracking
    WHERE period_start >= v_prev_start
      AND period_start <= v_prev_end
    GROUP BY metric_type
  )
  SELECT
    COALESCE(c.metric_type, p.metric_type),
    COALESCE(c.total_usage, 0),
    COALESCE(p.total_usage, 0),
    COALESCE(c.total_usage, 0) - COALESCE(p.total_usage, 0),
    CASE
      WHEN COALESCE(p.total_usage, 0) > 0
      THEN ((COALESCE(c.total_usage, 0) - COALESCE(p.total_usage, 0)) / p.total_usage * 100)
      ELSE 100
    END
  FROM current_usage c
  FULL OUTER JOIN previous_usage p USING (metric_type);
END;
$$;

-- Function to get revenue analytics (SECURED)
-- Added authorization check at the start to ensure only super admins can access
CREATE OR REPLACE FUNCTION public.get_revenue_analytics(
  p_start_date DATE DEFAULT (CURRENT_DATE - INTERVAL '12 months')::DATE,
  p_end_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  month DATE,
  mrr DECIMAL, -- Monthly Recurring Revenue
  arr DECIMAL, -- Annual Recurring Revenue
  new_mrr DECIMAL,
  churned_mrr DECIMAL,
  expansion_mrr DECIMAL,
  active_subscriptions BIGINT,
  average_revenue_per_account DECIMAL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Authorization: Only super admins can access system-wide analytics
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Access denied: Super admin privileges required';
  END IF;

  RETURN QUERY
  WITH monthly_data AS (
    SELECT
      DATE_TRUNC('month', bc.period_start)::DATE as month,
      SUM(bc.base_amount) as base_revenue,
      SUM(bc.overage_amount) as overage_revenue,
      COUNT(DISTINCT bc.account_id) as account_count,
      COUNT(DISTINCT bc.id) as cycle_count
    FROM billing_cycles bc
    WHERE bc.period_start >= p_start_date
      AND bc.period_start <= p_end_date
      AND bc.status IN ('active', 'completed', 'paid')
    GROUP BY DATE_TRUNC('month', bc.period_start)
  ),
  subscription_changes AS (
    SELECT
      DATE_TRUNC('month', s.created_at)::DATE as month,
      SUM(CASE WHEN s.status = 'active' THEN pt.monthly_price ELSE 0 END) as new_mrr,
      SUM(CASE WHEN s.status = 'canceled' THEN pt.monthly_price ELSE 0 END) as churned_mrr
    FROM subscriptions s
    JOIN subscription_items si ON si.subscription_id = s.id
    JOIN pricing_tiers pt ON pt.id = si.variant_id
    WHERE s.created_at >= p_start_date
      AND s.created_at <= p_end_date
    GROUP BY DATE_TRUNC('month', s.created_at)
  )
  SELECT
    md.month,
    md.base_revenue + md.overage_revenue as mrr,
    (md.base_revenue + md.overage_revenue) * 12 as arr,
    COALESCE(sc.new_mrr, 0),
    COALESCE(sc.churned_mrr, 0),
    md.overage_revenue as expansion_mrr,
    md.account_count,
    CASE
      WHEN md.account_count > 0
      THEN (md.base_revenue + md.overage_revenue) / md.account_count
      ELSE 0
    END
  FROM monthly_data md
  LEFT JOIN subscription_changes sc ON sc.month = md.month
  ORDER BY md.month;
END;
$$;

-- Re-grant permissions (function self-authorizes so grant to authenticated is safe)
GRANT EXECUTE ON FUNCTION public.get_usage_analytics(DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_usage_comparison(DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_revenue_analytics(DATE, DATE) TO authenticated;

-- Update comments to reflect security changes
COMMENT ON FUNCTION public.get_usage_analytics IS 'Get comprehensive usage analytics for admin dashboard. Requires super admin privileges.';
COMMENT ON FUNCTION public.get_usage_comparison IS 'Compare usage between two periods. Requires super admin privileges.';
COMMENT ON FUNCTION public.get_revenue_analytics IS 'Get revenue analytics and MRR/ARR metrics. Requires super admin privileges.';
