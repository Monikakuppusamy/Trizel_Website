-- Create a view to calculate billable lane pairs per rate card
-- A billable lane pair is unique by route, regardless of carriers
CREATE OR REPLACE VIEW public.billable_lane_pairs_summary AS
SELECT 
  rc.id as rate_card_id,
  rc.rate_card_name,
  rc.account_id,
  COUNT(DISTINCT lp.id) as total_configured_entries,
  COUNT(DISTINCT 
    CONCAT(
      COALESCE(lp.origin_location_code, 'ANY'), '-',
      COALESCE(lp.port_of_loading_code, 'ANY'), '-',
      COALESCE(lp.port_of_discharge_code, 'ANY'), '-',
      COALESCE(lp.delivery_location_code, 'ANY')
    )
  ) as billable_lane_pairs,
  COUNT(DISTINCT lp.id) - COUNT(DISTINCT 
    CONCAT(
      COALESCE(lp.origin_location_code, 'ANY'), '-',
      COALESCE(lp.port_of_loading_code, 'ANY'), '-',
      COALESCE(lp.port_of_discharge_code, 'ANY'), '-',
      COALESCE(lp.delivery_location_code, 'ANY')
    )
  ) as carrier_duplicates
FROM 
  public.rate_cards rc
  LEFT JOIN public.rate_card_lane_pairs lp ON rc.id = lp.rate_card_id
GROUP BY 
  rc.id, rc.rate_card_name, rc.account_id;

-- Create a function to get detailed billable lane pair breakdown
CREATE OR REPLACE FUNCTION public.get_billable_lane_pairs_breakdown(p_rate_card_id uuid)
RETURNS TABLE (
  route_signature text,
  origin_location_code text,
  port_of_loading_code text,
  port_of_discharge_code text,
  delivery_location_code text,
  carrier_count bigint,
  carrier_names text[]
)
LANGUAGE sql
STABLE
AS $$
  SELECT 
    CONCAT(
      COALESCE(lp.origin_location_code, 'ANY'), '-',
      COALESCE(lp.port_of_loading_code, 'ANY'), '-',
      COALESCE(lp.port_of_discharge_code, 'ANY'), '-',
      COALESCE(lp.delivery_location_code, 'ANY')
    ) as route_signature,
    COALESCE(lp.origin_location_code, 'ANY') as origin_location_code,
    COALESCE(lp.port_of_loading_code, 'ANY') as port_of_loading_code,
    COALESCE(lp.port_of_discharge_code, 'ANY') as port_of_discharge_code,
    COALESCE(lp.delivery_location_code, 'ANY') as delivery_location_code,
    COUNT(DISTINCT lp.carrier_id) as carrier_count,
    ARRAY_AGG(DISTINCT c.carrier_name ORDER BY c.carrier_name) as carrier_names
  FROM 
    public.rate_card_lane_pairs lp
    LEFT JOIN public.carriers c ON lp.carrier_id = c.id
  WHERE 
    lp.rate_card_id = p_rate_card_id
  GROUP BY 
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code
  ORDER BY 
    route_signature;
$$;

-- Create a function to calculate account-level billable lane pairs
CREATE OR REPLACE FUNCTION public.get_account_billable_lane_pairs(p_account_id uuid)
RETURNS TABLE (
  total_rate_cards bigint,
  total_configured_entries bigint,
  total_billable_lane_pairs bigint,
  total_carrier_duplicates bigint
)
LANGUAGE sql
STABLE
AS $$
  SELECT 
    COUNT(DISTINCT rc.id) as total_rate_cards,
    COUNT(DISTINCT lp.id) as total_configured_entries,
    COUNT(DISTINCT 
      CONCAT(
        rc.id, '-',
        COALESCE(lp.origin_location_code, 'ANY'), '-',
        COALESCE(lp.port_of_loading_code, 'ANY'), '-',
        COALESCE(lp.port_of_discharge_code, 'ANY'), '-',
        COALESCE(lp.delivery_location_code, 'ANY')
      )
    ) as total_billable_lane_pairs,
    COUNT(DISTINCT lp.id) - COUNT(DISTINCT 
      CONCAT(
        rc.id, '-',
        COALESCE(lp.origin_location_code, 'ANY'), '-',
        COALESCE(lp.port_of_loading_code, 'ANY'), '-',
        COALESCE(lp.port_of_discharge_code, 'ANY'), '-',
        COALESCE(lp.delivery_location_code, 'ANY')
      )
    ) as total_carrier_duplicates
  FROM 
    public.rate_cards rc
    LEFT JOIN public.rate_card_lane_pairs lp ON rc.id = lp.rate_card_id
  WHERE 
    rc.account_id = p_account_id;
$$;

-- Grant permissions
GRANT SELECT ON public.billable_lane_pairs_summary TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_billable_lane_pairs_breakdown(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_account_billable_lane_pairs(uuid) TO authenticated;