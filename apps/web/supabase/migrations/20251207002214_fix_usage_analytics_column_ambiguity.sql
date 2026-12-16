-- Fix column ambiguity in get_usage_analytics function
-- The issue: column names in subqueries conflict with RETURN TABLE column names
-- Solution: Prefix subquery columns with table alias

-- Also includes the fix for is_super_admin to check session table instead of JWT aal claim

-- Fix is_super_admin function to check session table for AAL
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
SET search_path = '' AS $$
DECLARE
    v_is_super_admin boolean;
    v_session_aal text;
BEGIN
    -- Check if user has super-admin role
    SELECT (auth.jwt() ->> 'app_metadata')::jsonb ->> 'role' = 'super-admin'
    INTO v_is_super_admin;

    IF NOT COALESCE(v_is_super_admin, false) THEN
        RETURN false;
    END IF;

    -- Check AAL from session table (more reliable than JWT claim)
    SELECT aal INTO v_session_aal
    FROM auth.sessions
    WHERE user_id = auth.uid()
    ORDER BY created_at DESC
    LIMIT 1;

    RETURN v_session_aal = 'aal2';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Fix get_usage_analytics function with proper column aliasing
CREATE OR REPLACE FUNCTION public.get_usage_analytics(
  p_start_date DATE DEFAULT (CURRENT_DATE - INTERVAL '30 days')::DATE,
  p_end_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  total_accounts BIGINT,
  active_accounts BIGINT,
  total_revenue DECIMAL,
  total_invoices BIGINT,
  total_storage_gb DECIMAL,
  new_accounts_count BIGINT,
  growth_rate DECIMAL,
  shipper_accounts BIGINT,
  lsp_accounts BIGINT,
  vendor_accounts BIGINT,
  subscription_revenue DECIMAL,
  overage_revenue DECIMAL,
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
      'date', daily_data.period_date,
      'invoices', daily_data.invoices_count,
      'storage_gb', daily_data.storage_gb,
      'api_calls', daily_data.api_calls,
      'active_users', daily_data.active_users
    ) ORDER BY daily_data.period_date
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
      'metric', metric_data.metric_type,
      'total_usage', metric_data.total_usage,
      'accounts_using', metric_data.accounts_using,
      'average_per_account', metric_data.avg_usage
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
      'account_id', top_data.acct_id,
      'account_name', top_data.acct_name,
      'account_type', top_data.acct_type,
      'total_invoices', top_data.inv_count,
      'total_charges', top_data.charges,
      'is_overage', top_data.has_overage
    ) ORDER BY top_data.charges DESC
  ) INTO v_top_accounts
  FROM (
    SELECT
      ut.account_id as acct_id,
      a.name as acct_name,
      a.account_type as acct_type,
      SUM(CASE WHEN ut.metric_type = 'invoices_processed' THEN ut.quantity ELSE 0 END) as inv_count,
      SUM(
        CASE
          WHEN ul.overage_allowed AND ut.quantity > ul.limit_value
          THEN (ut.quantity - ul.limit_value) * ul.overage_rate
          ELSE 0
        END
      ) as charges,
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

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_usage_analytics(DATE, DATE) TO authenticated;
