-- Populate usage_limits table based on pricing_tiers data
-- This ensures usage tracking shows proper limits instead of NULL

-- First, let's insert usage limits for all active pricing tiers
INSERT INTO public.usage_limits (pricing_tier_id, metric_type, limit_value, overage_allowed, overage_rate)
SELECT 
  pt.id as pricing_tier_id,
  metric.metric_type,
  CASE 
    -- Map metric types to pricing tier columns
    WHEN metric.metric_type = 'users_active' THEN pt.included_users
    WHEN metric.metric_type = 'invoices_processed' THEN pt.included_monthly_invoices
    -- LSP specific metrics
    WHEN metric.metric_type = 'rate_cards_active' AND pt.account_type = 'lsp' THEN pt.included_customer_accounts
    -- Shipper specific metrics
    WHEN metric.metric_type = 'rate_cards_active' AND pt.account_type = 'shipper' THEN pt.included_lsp_connections
    -- Storage defaults (can be customized per tier later)
    WHEN metric.metric_type = 'storage_gb' THEN 
      CASE 
        WHEN pt.tier_name LIKE '%starter%' THEN 10
        WHEN pt.tier_name LIKE '%professional%' OR pt.tier_name LIKE '%growth%' THEN 50
        WHEN pt.tier_name LIKE '%enterprise%' THEN 500
        ELSE 10
      END
    ELSE NULL
  END as limit_value,
  -- Allow overage for certain metrics
  CASE 
    WHEN metric.metric_type IN ('invoices_processed', 'storage_gb') THEN true
    ELSE false
  END as overage_allowed,
  -- Overage rates (per unit over limit)
  CASE 
    WHEN metric.metric_type = 'invoices_processed' THEN 0.10 -- $0.10 per invoice over limit
    WHEN metric.metric_type = 'storage_gb' THEN 1.00 -- $1.00 per GB over limit
    ELSE NULL
  END as overage_rate
FROM public.pricing_tiers pt
CROSS JOIN (
  SELECT DISTINCT unnest(enum_range(NULL::usage_metric_type)) as metric_type
) metric
WHERE pt.is_active = true
ON CONFLICT (pricing_tier_id, metric_type) DO UPDATE
SET 
  limit_value = EXCLUDED.limit_value,
  overage_allowed = EXCLUDED.overage_allowed,
  overage_rate = EXCLUDED.overage_rate;

-- Update billing cycles to ensure they have the correct pricing tier
-- This is needed for accounts that were created before pricing tiers were properly set
UPDATE public.billing_cycles bc
SET pricing_tier_id = (
  SELECT pt.id 
  FROM public.pricing_tiers pt
  WHERE pt.account_type = (
    SELECT a.account_type 
    FROM public.accounts a 
    WHERE a.id = bc.account_id
  )
  AND pt.tier_name = 'starter' -- Default to starter tier
  AND pt.is_active = true
  LIMIT 1
)
WHERE bc.pricing_tier_id IS NULL
  AND bc.status = 'active';

-- Create a function to get usage limits with pricing tier info
CREATE OR REPLACE FUNCTION public.get_account_usage_limits(p_account_id UUID)
RETURNS TABLE (
  metric_type usage_metric_type,
  limit_value NUMERIC,
  overage_allowed BOOLEAN,
  overage_rate NUMERIC,
  tier_name TEXT,
  tier_display_name TEXT
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 
    ul.metric_type,
    ul.limit_value,
    ul.overage_allowed,
    ul.overage_rate,
    pt.tier_name,
    pt.display_name as tier_display_name
  FROM billing_cycles bc
  JOIN pricing_tiers pt ON pt.id = bc.pricing_tier_id
  LEFT JOIN usage_limits ul ON ul.pricing_tier_id = bc.pricing_tier_id
  WHERE bc.account_id = p_account_id
    AND bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_account_usage_limits(UUID) TO authenticated;