-- Fix the usage tracking initialization function to use correct column names
CREATE OR REPLACE FUNCTION public.initialize_usage_tracking_for_period(
  p_account_id UUID,
  p_period_start DATE,
  p_period_end DATE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Initialize usage tracking records for all metric types
  INSERT INTO public.usage_tracking (
    account_id,
    metric_type,
    quantity,  -- Changed from usage_count to quantity
    unit,      -- Added unit field
    period_start,
    period_end,
    created_at
  )
  SELECT
    p_account_id,
    metric_type,
    0, -- Start with 0 usage
    CASE 
      WHEN metric_type = 'invoices_processed' THEN 'count'
      WHEN metric_type = 'users_active' THEN 'count'
      WHEN metric_type = 'storage_gb' THEN 'GB'
      WHEN metric_type = 'api_calls' THEN 'count'
      WHEN metric_type = 'rate_cards_active' THEN 'count'
      WHEN metric_type = 'custom_integrations' THEN 'count'
    END as unit,
    p_period_start,
    p_period_end,
    NOW()
  FROM unnest(ARRAY[
    'invoices_processed',
    'users_active',
    'storage_gb',
    'api_calls',
    'rate_cards_active',
    'custom_integrations'
  ]::public.usage_metric_type[]) AS metric_type
  ON CONFLICT (account_id, metric_type, period_start, period_end)
  DO NOTHING;
END;
$$;

COMMENT ON FUNCTION public.initialize_usage_tracking_for_period IS 'Initializes usage tracking records for a billing period with correct column names';