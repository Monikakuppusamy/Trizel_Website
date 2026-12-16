-- Create a view that provides usage summary in the format expected by the UI
-- This view ensures backward compatibility while using the new pricing tier system

CREATE OR REPLACE VIEW public.usage_summary_view AS
WITH pricing_tier_info AS (
  SELECT 
    bc.account_id,
    bc.pricing_tier_id,
    pt.tier_name
  FROM public.billing_cycles bc
  JOIN public.pricing_tiers pt ON bc.pricing_tier_id = pt.id
  WHERE bc.status = 'active'
    AND bc.period_start <= CURRENT_DATE
    AND bc.period_end >= CURRENT_DATE
)
SELECT 
  pti.account_id,
  us.metric_type,
  us.current_usage,
  us.usage_limit,
  us.percentage_used,
  us.overage_allowed,
  us.overage_rate,
  pti.tier_name,
  -- Additional fields for compatibility
  CASE 
    WHEN us.usage_limit IS NULL OR us.usage_limit = -1 THEN 'unlimited'
    WHEN us.current_usage > us.usage_limit THEN 'overage'
    WHEN us.percentage_used >= 90 THEN 'warning'
    ELSE 'normal'
  END as status,
  -- Calculate estimated charges
  CASE
    WHEN us.current_usage <= us.usage_limit OR NOT us.overage_allowed THEN 0
    ELSE public.calculate_tiered_charge(pti.pricing_tier_id, us.metric_type::usage_metrics, us.current_usage)
  END as estimated_charge
FROM pricing_tier_info pti
CROSS JOIN LATERAL public.get_usage_summary(pti.account_id) us;

-- Grant permissions
GRANT SELECT ON public.usage_summary_view TO authenticated;

-- Add comment
COMMENT ON VIEW public.usage_summary_view IS 'Provides usage summary with pricing tier information and estimated charges';