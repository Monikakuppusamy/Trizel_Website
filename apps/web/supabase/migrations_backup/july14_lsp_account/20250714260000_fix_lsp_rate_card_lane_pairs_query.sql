-- =====================================================
-- Fix LSP Rate Card Lane Pairs Query
-- Date: July 14, 2025
-- 
-- Fixes the issue where lane pairs aren't shown for
-- vendor rate cards viewed from LSP accounts
-- =====================================================

-- The issue is in the TypeScript code, but let's create a view to make querying easier

-- Create a view that properly shows rate cards with their lane pairs
CREATE OR REPLACE VIEW public.rate_cards_with_lane_pairs AS
SELECT 
  rc.id as rate_card_id,
  rc.rate_card_name,
  rc.vendor_account_id,
  rc.account_id as shipper_account_id,
  rc.vendor_relationship_id,
  rc.approval_status,
  rc.is_active,
  COUNT(DISTINCT lp.id) as lane_pair_count,
  COALESCE(
    jsonb_agg(
      DISTINCT jsonb_build_object(
        'id', lp.id,
        'service_scope', lp.service_scope,
        'port_of_loading_code', lp.port_of_loading_code,
        'port_of_discharge_code', lp.port_of_discharge_code,
        'transit_time_days', lp.transit_time_days
      )
    ) FILTER (WHERE lp.id IS NOT NULL),
    '[]'::jsonb
  ) as lane_pairs_summary
FROM public.rate_cards rc
LEFT JOIN public.rate_card_lane_pairs lp 
  ON lp.rate_card_id = rc.id
GROUP BY 
  rc.id,
  rc.rate_card_name,
  rc.vendor_account_id,
  rc.account_id,
  rc.vendor_relationship_id,
  rc.approval_status,
  rc.is_active;

-- Grant access
GRANT SELECT ON public.rate_cards_with_lane_pairs TO authenticated;

-- Add RLS
ALTER VIEW public.rate_cards_with_lane_pairs SET (security_invoker = true);

-- Create a function to get rate card lane pairs correctly
CREATE OR REPLACE FUNCTION public.get_rate_card_lane_pairs(
  p_rate_card_id uuid,
  p_requesting_account_id uuid
)
RETURNS TABLE (
  id uuid,
  rate_card_id uuid,
  service_scope text,
  origin_location_code text,
  port_of_loading_code text,
  port_of_discharge_code text,
  delivery_location_code text,
  transit_time_days integer,
  is_active boolean,
  charge_count bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT 
    lp.id,
    lp.rate_card_id,
    lp.service_scope,
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code,
    lp.transit_time_days,
    lp.is_active,
    COUNT(DISTINCT rcc.id) as charge_count
  FROM public.rate_card_lane_pairs lp
  LEFT JOIN public.rate_card_charges rcc ON rcc.lane_pair_id = lp.id
  WHERE lp.rate_card_id = p_rate_card_id
  GROUP BY 
    lp.id,
    lp.rate_card_id,
    lp.service_scope,
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code,
    lp.transit_time_days,
    lp.is_active;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_rate_card_lane_pairs(uuid, uuid) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.get_rate_card_lane_pairs IS 
'Gets lane pairs for a rate card regardless of account ownership. Used to fix LSP viewing vendor rate cards.';

-- Temporary fix: Update getRateCardById in rate-card-actions.ts
-- Change line 292 from:
-- lanePairsQuery = lanePairsQuery.eq('account_id', rateCardData.vendor_account_id);
-- To:
-- lanePairsQuery = lanePairsQuery.eq('account_id', rateCardData.account_id);