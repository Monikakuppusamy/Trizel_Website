-- Fix all analytics functions v2
-- Issues fixed:
-- 1. get_usage_analytics: Already fixed in previous migration (column aliasing)
-- 2. get_usage_comparison: "metric_type" column ambiguity between CTE columns and RETURN TABLE
-- 3. get_revenue_analytics: UUID vs VARCHAR type mismatch (pricing_tiers.id is uuid, subscription_items.variant_id is varchar)

-- ============================================================================
-- Fix get_usage_comparison: Column ambiguity in CTEs
-- The RETURN TABLE has "metric_type" which conflicts with CTE column names
-- Solution: Use aliases for CTE columns
-- ============================================================================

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
      ut.metric_type as mt,
      SUM(ut.quantity) as total_usage
    FROM usage_tracking ut
    WHERE ut.period_start >= p_current_start
      AND ut.period_start <= p_current_end
    GROUP BY ut.metric_type
  ),
  previous_usage AS (
    SELECT
      ut.metric_type as mt,
      SUM(ut.quantity) as total_usage
    FROM usage_tracking ut
    WHERE ut.period_start >= v_prev_start
      AND ut.period_start <= v_prev_end
    GROUP BY ut.metric_type
  )
  SELECT
    COALESCE(c.mt, p.mt)::usage_metric_type,
    COALESCE(c.total_usage, 0)::DECIMAL,
    COALESCE(p.total_usage, 0)::DECIMAL,
    (COALESCE(c.total_usage, 0) - COALESCE(p.total_usage, 0))::DECIMAL,
    CASE
      WHEN COALESCE(p.total_usage, 0) > 0
      THEN ((COALESCE(c.total_usage, 0) - COALESCE(p.total_usage, 0)) / p.total_usage * 100)::DECIMAL
      ELSE 100::DECIMAL
    END
  FROM current_usage c
  FULL OUTER JOIN previous_usage p ON c.mt = p.mt;
END;
$$;

-- ============================================================================
-- Fix get_revenue_analytics: UUID vs VARCHAR type mismatch
-- pricing_tiers.id is UUID, subscription_items.variant_id is VARCHAR
-- Solution: Cast variant_id to UUID where appropriate, or use text comparison
-- Note: This function may need adjustment based on your data model
-- If variant_id doesn't actually reference pricing_tiers, we'll skip that join
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_revenue_analytics(
  p_start_date DATE DEFAULT (CURRENT_DATE - INTERVAL '12 months')::DATE,
  p_end_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  month DATE,
  mrr DECIMAL,
  arr DECIMAL,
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
      DATE_TRUNC('month', bc.period_start)::DATE as m_month,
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
      DATE_TRUNC('month', s.created_at)::DATE as s_month,
      SUM(
        CASE
          WHEN s.status = 'active' THEN
            COALESCE(
              -- Try to get price from subscription_items
              (SELECT SUM(si.price_amount) FROM subscription_items si WHERE si.subscription_id = s.id),
              0
            )
          ELSE 0
        END
      ) as calc_new_mrr,
      SUM(
        CASE
          WHEN s.status = 'canceled' THEN
            COALESCE(
              (SELECT SUM(si.price_amount) FROM subscription_items si WHERE si.subscription_id = s.id),
              0
            )
          ELSE 0
        END
      ) as calc_churned_mrr
    FROM subscriptions s
    WHERE s.created_at >= p_start_date
      AND s.created_at <= p_end_date
    GROUP BY DATE_TRUNC('month', s.created_at)
  )
  SELECT
    md.m_month,
    (md.base_revenue + md.overage_revenue)::DECIMAL as mrr,
    ((md.base_revenue + md.overage_revenue) * 12)::DECIMAL as arr,
    COALESCE(sc.calc_new_mrr, 0)::DECIMAL,
    COALESCE(sc.calc_churned_mrr, 0)::DECIMAL,
    md.overage_revenue::DECIMAL as expansion_mrr,
    md.account_count::BIGINT,
    CASE
      WHEN md.account_count > 0
      THEN ((md.base_revenue + md.overage_revenue) / md.account_count)::DECIMAL
      ELSE 0::DECIMAL
    END
  FROM monthly_data md
  LEFT JOIN subscription_changes sc ON sc.s_month = md.m_month
  ORDER BY md.m_month;
END;
$$;

-- ============================================================================
-- Re-grant permissions
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.get_usage_comparison(DATE, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_revenue_analytics(DATE, DATE) TO authenticated;

-- Update comments
COMMENT ON FUNCTION public.get_usage_comparison IS 'Compare usage between two periods. Requires super admin privileges. Fixed column ambiguity.';
COMMENT ON FUNCTION public.get_revenue_analytics IS 'Get revenue analytics and MRR/ARR metrics. Requires super admin privileges. Fixed type casting issues.';
