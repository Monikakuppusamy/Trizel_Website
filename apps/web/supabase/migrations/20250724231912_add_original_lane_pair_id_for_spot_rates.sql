-- Add original_lane_pair_id to track which regular lane pair a spot rate is based on
ALTER TABLE public.rate_card_lane_pairs
ADD COLUMN IF NOT EXISTS original_lane_pair_id UUID REFERENCES public.rate_card_lane_pairs(id);

-- Create index for efficient lookups
CREATE INDEX IF NOT EXISTS idx_lane_pairs_original_lane_pair 
ON public.rate_card_lane_pairs(original_lane_pair_id)
WHERE lane_type = 'spot';

-- Add comment
COMMENT ON COLUMN public.rate_card_lane_pairs.original_lane_pair_id IS 'For spot rates: reference to the original regular lane pair this spot rate is based on';

-- Create a function to validate invoice rates with spot rate priority
CREATE OR REPLACE FUNCTION public.get_applicable_rate_for_invoice(
  p_lane_pair_id UUID,
  p_customer_account_id UUID,
  p_invoice_date DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  lane_pair_id UUID,
  rate_card_id UUID,
  lane_type VARCHAR(20),
  is_spot_rate BOOLEAN,
  spot_reference VARCHAR(100),
  charges JSONB
) 
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  -- First, try to find an active spot rate for this customer
  RETURN QUERY
  SELECT 
    lp.id as lane_pair_id,
    lp.rate_card_id,
    lp.lane_type,
    true as is_spot_rate,
    lp.spot_reference,
    jsonb_agg(
      jsonb_build_object(
        'id', rc.id,
        'charge_code_id', rc.charge_code_id,
        'charge_name', rc.charge_name,
        'charge_amount', rc.charge_amount,
        'charge_currency', rc.charge_currency,
        'uom', rc.uom
      )
    ) as charges
  FROM public.rate_card_lane_pairs lp
  JOIN public.rate_card_charges rc ON rc.lane_pair_id = lp.id
  WHERE lp.original_lane_pair_id = p_lane_pair_id
    AND lp.lane_type = 'spot'
    AND lp.customer_account_id = p_customer_account_id
    AND p_invoice_date BETWEEN lp.lane_valid_from AND lp.lane_valid_to
  GROUP BY lp.id, lp.rate_card_id, lp.lane_type, lp.spot_reference
  ORDER BY lp.created_at DESC
  LIMIT 1;
  
  -- If no spot rate found, return the regular rate
  IF NOT FOUND THEN
    RETURN QUERY
    SELECT 
      lp.id as lane_pair_id,
      lp.rate_card_id,
      lp.lane_type,
      false as is_spot_rate,
      NULL::VARCHAR(100) as spot_reference,
      jsonb_agg(
        jsonb_build_object(
          'id', rc.id,
          'charge_code_id', rc.charge_code_id,
          'charge_name', rc.charge_name,
          'charge_amount', rc.charge_amount,
          'charge_currency', rc.charge_currency,
          'uom', rc.uom
        )
      ) as charges
    FROM public.rate_card_lane_pairs lp
    JOIN public.rate_card_charges rc ON rc.lane_pair_id = lp.id
    WHERE lp.id = p_lane_pair_id
      AND lp.lane_type = 'regular'
      AND p_invoice_date BETWEEN lp.lane_valid_from AND lp.lane_valid_to
    GROUP BY lp.id, lp.rate_card_id, lp.lane_type;
  END IF;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_applicable_rate_for_invoice(UUID, UUID, DATE) TO authenticated;

-- Create view for active spot rates
CREATE OR REPLACE VIEW public.active_spot_rates AS
SELECT 
  sp.id,
  sp.rate_card_id,
  sp.original_lane_pair_id,
  sp.customer_account_id,
  sp.spot_reference,
  sp.spot_notes,
  sp.lane_valid_from,
  sp.lane_valid_to,
  c.name as customer_name,
  rc.rate_card_name,
  rc.rate_card_id as rate_card_code,
  orig.port_of_loading_code,
  orig.port_of_discharge_code,
  orig.origin_location_code,
  orig.delivery_location_code
FROM public.rate_card_lane_pairs sp
JOIN public.accounts c ON c.id = sp.customer_account_id
JOIN public.rate_cards rc ON rc.id = sp.rate_card_id
JOIN public.rate_card_lane_pairs orig ON orig.id = sp.original_lane_pair_id
WHERE sp.lane_type = 'spot'
  AND sp.lane_valid_to >= CURRENT_DATE;

-- Grant select permission on the view
GRANT SELECT ON public.active_spot_rates TO authenticated;

-- Add RLS policy for spot rates
CREATE POLICY "spot_rates_view_policy" ON public.rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
  lane_type = 'spot'::varchar AND (
    -- Users can see spot rates for their own account
    auth.uid() IN (
      SELECT user_id FROM public.accounts_memberships 
      WHERE account_id = rate_card_lane_pairs.customer_account_id
    )
    OR
    -- Users can see spot rates they created (from their LSP account)
    auth.uid() IN (
      SELECT user_id FROM public.accounts_memberships 
      WHERE account_id = (
        SELECT account_id FROM public.rate_cards 
        WHERE id = rate_card_lane_pairs.rate_card_id
      )
    )
  )
);

-- Add comment on the view
COMMENT ON VIEW public.active_spot_rates IS 'View of currently active spot rates with customer and rate card details';