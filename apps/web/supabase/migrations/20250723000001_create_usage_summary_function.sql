-- Drop existing function first (it has a different signature)
DROP FUNCTION IF EXISTS public.get_usage_summary(UUID);

-- Create function to get usage summary for billing dashboard
CREATE OR REPLACE FUNCTION public.get_usage_summary(p_account_id UUID)
RETURNS TABLE (
  metric_type usage_metric_type,
  display_name TEXT,
  description TEXT,
  current_usage BIGINT,
  usage_limit BIGINT,
  usage_percentage NUMERIC,
  unit_type TEXT,
  period_start DATE,
  period_end DATE
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_month_start DATE;
  v_current_month_end DATE;
BEGIN
  -- Get current billing period (month)
  v_current_month_start := date_trunc('month', CURRENT_DATE)::DATE;
  v_current_month_end := (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE;
  
  -- Return usage summary for all metrics
  RETURN QUERY
  WITH current_usage AS (
    SELECT 
      ut.metric_type,
      SUM(ut.quantity) as total_usage
    FROM usage_tracking ut
    WHERE ut.account_id = p_account_id
      AND ut.period_start = v_current_month_start
    GROUP BY ut.metric_type
  ),
  metric_limits AS (
    SELECT
      'invoices_processed'::usage_metric_type as metric_type,
      'Invoices Processed' as display_name,
      'Number of invoices processed this month' as description,
      1000::BIGINT as usage_limit,
      'invoices' as unit_type
    UNION ALL
    SELECT
      'rate_cards_active'::usage_metric_type,
      'Active Rate Cards',
      'Number of active rate cards',
      100::BIGINT,
      'rate cards'
    UNION ALL
    SELECT
      'users_active'::usage_metric_type,
      'Active Users',
      'Number of unique users who signed in this month',
      25::BIGINT,
      'users'
    UNION ALL
    SELECT
      'api_calls'::usage_metric_type,
      'API Calls',
      'Number of API calls made this month',
      10000::BIGINT,
      'calls'
    UNION ALL
    SELECT
      'storage_gb'::usage_metric_type,
      'Storage Used',
      'Amount of storage used (GB)',
      50::BIGINT,
      'GB'
    UNION ALL
    SELECT
      'email_notifications'::usage_metric_type,
      'Email Notifications',
      'Number of email notifications sent',
      1000::BIGINT,
      'emails'
    UNION ALL
    SELECT
      'custom_integrations'::usage_metric_type,
      'Custom Integrations',
      'Number of active custom integrations',
      10::BIGINT,
      'integrations'
  )
  SELECT
    ml.metric_type,
    ml.display_name,
    ml.description,
    COALESCE(cu.total_usage, 0) as current_usage,
    ml.usage_limit,
    CASE 
      WHEN ml.usage_limit > 0 THEN 
        ROUND((COALESCE(cu.total_usage, 0)::NUMERIC / ml.usage_limit::NUMERIC) * 100, 2)
      ELSE 0
    END as usage_percentage,
    ml.unit_type,
    v_current_month_start as period_start,
    v_current_month_end as period_end
  FROM metric_limits ml
  LEFT JOIN current_usage cu ON ml.metric_type = cu.metric_type
  ORDER BY ml.metric_type;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.get_usage_summary(UUID) TO authenticated;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_usage_tracking_lookup 
ON usage_tracking(account_id, metric_type, period_start);

-- Add comment
COMMENT ON FUNCTION public.get_usage_summary IS 'Returns usage summary for all tracked metrics for a given account in the current billing period';