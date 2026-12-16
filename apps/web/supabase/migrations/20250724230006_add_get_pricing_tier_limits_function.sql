-- Create function to get pricing tier limits with limit definitions
CREATE OR REPLACE FUNCTION public.get_pricing_tier_limits(p_pricing_tier_id UUID)
RETURNS TABLE (
  limit_key TEXT,
  display_name TEXT,
  limit_value INTEGER,
  unit_name TEXT,
  has_overage_pricing BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT
    pld.limit_key,
    pld.display_name,
    COALESCE(ptdl.limit_value, 0) AS limit_value,
    pld.unit_name,
    EXISTS (
      SELECT 1 
      FROM public.metered_pricing_rules mpr 
      WHERE mpr.metric_type = pld.limit_key
    ) AS has_overage_pricing
  FROM public.pricing_limit_definitions pld
  LEFT JOIN public.pricing_tier_dynamic_limits ptdl
    ON pld.limit_key = ptdl.limit_key
    AND ptdl.pricing_tier_id = p_pricing_tier_id
  WHERE (
    SELECT pt.account_type 
    FROM public.pricing_tiers pt 
    WHERE pt.id = p_pricing_tier_id
  ) = ANY(pld.account_types)
  ORDER BY pld.sort_order, pld.display_name;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_pricing_tier_limits(UUID) TO authenticated;