-- Add vendor tracking to invoices and lane pair validity periods
-- This enables matching invoices to the correct vendor's rate card
-- and supports multiple vendors for same route with different validity periods

-- 1. Add vendor tracking to invoices
ALTER TABLE public.invoices 
ADD COLUMN IF NOT EXISTS vendor_account_id uuid REFERENCES public.accounts(id);

-- Add index for performance
CREATE INDEX IF NOT EXISTS idx_invoices_vendor_account ON public.invoices(vendor_account_id);

-- Add constraint to ensure vendor is an LSP account
-- Note: Using a trigger instead of CHECK constraint since PostgreSQL doesn't support subqueries in CHECK
CREATE OR REPLACE FUNCTION public.check_vendor_is_lsp()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.vendor_account_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.accounts 
      WHERE id = NEW.vendor_account_id 
      AND account_type = 'lsp'
    ) THEN
      RAISE EXCEPTION 'Vendor account must be an LSP account';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ensure_vendor_is_lsp
  BEFORE INSERT OR UPDATE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.check_vendor_is_lsp();

-- 2. Add validity periods to lane pairs
ALTER TABLE public.rate_card_lane_pairs
ADD COLUMN IF NOT EXISTS lane_valid_from DATE,
ADD COLUMN IF NOT EXISTS lane_valid_to DATE;

-- Add constraint to ensure lane validity is within rate card validity
-- Lane validity MUST be within rate card validity period
CREATE OR REPLACE FUNCTION public.check_lane_validity_within_rate_card()
RETURNS TRIGGER AS $$
DECLARE
  rate_card_from DATE;
  rate_card_to DATE;
BEGIN
  -- If both lane dates are NULL, no constraint needed
  IF NEW.lane_valid_from IS NULL AND NEW.lane_valid_to IS NULL THEN
    RETURN NEW;
  END IF;
  
  -- Get rate card dates
  SELECT effective_from, effective_to 
  INTO rate_card_from, rate_card_to
  FROM public.rate_cards 
  WHERE id = NEW.rate_card_id;
  
  -- Check lane_valid_from
  IF NEW.lane_valid_from IS NOT NULL AND NEW.lane_valid_from < rate_card_from THEN
    RAISE EXCEPTION 'Lane valid from date cannot be before rate card effective from date';
  END IF;
  
  -- Check lane_valid_to
  IF NEW.lane_valid_to IS NOT NULL AND rate_card_to IS NOT NULL AND NEW.lane_valid_to > rate_card_to THEN
    RAISE EXCEPTION 'Lane valid to date cannot be after rate card effective to date';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ensure_lane_validity_within_rate_card
  BEFORE INSERT OR UPDATE ON public.rate_card_lane_pairs
  FOR EACH ROW
  EXECUTE FUNCTION public.check_lane_validity_within_rate_card();

-- Add indexes for lane pair validity queries
CREATE INDEX IF NOT EXISTS idx_lane_pairs_validity ON public.rate_card_lane_pairs(lane_valid_from, lane_valid_to);
CREATE INDEX IF NOT EXISTS idx_lane_pairs_valid_from ON public.rate_card_lane_pairs(lane_valid_from) WHERE lane_valid_from IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lane_pairs_valid_to ON public.rate_card_lane_pairs(lane_valid_to) WHERE lane_valid_to IS NOT NULL;

-- 3. Update validation views to include vendor information
DROP VIEW IF EXISTS public.invoices_with_validation CASCADE;

CREATE VIEW public.invoices_with_validation AS
SELECT 
    i.*,
    v.name as vendor_name,
    vr.vendor_code,
    vr.id as vendor_relationship_id,
    vr.shipper_account_id,
    ivr.validation_status,
    ivr.total_discrepancies,
    ivr.total_savings_amount,
    ivr.overall_confidence_score,
    ivr.validation_completed_at
FROM public.invoices i
LEFT JOIN public.accounts v ON i.vendor_account_id = v.id
LEFT JOIN public.vendor_relationships vr ON 
    vr.vendor_account_id = i.vendor_account_id AND 
    vr.shipper_account_id = i.account_id
LEFT JOIN public.invoice_validation_results ivr ON i.id = ivr.invoice_id;

-- 4. Function to migrate existing lane pairs (set validity to rate card dates)
CREATE OR REPLACE FUNCTION public.migrate_lane_pair_validity()
RETURNS void AS $$
BEGIN
  UPDATE public.rate_card_lane_pairs lp
  SET 
    lane_valid_from = COALESCE(lp.lane_valid_from, rc.effective_from),
    lane_valid_to = COALESCE(lp.lane_valid_to, rc.effective_to)
  FROM public.rate_cards rc
  WHERE lp.rate_card_id = rc.id
    AND (lp.lane_valid_from IS NULL OR lp.lane_valid_to IS NULL);
END;
$$ LANGUAGE plpgsql;

-- Run the migration
SELECT public.migrate_lane_pair_validity();

-- Drop the migration function
DROP FUNCTION public.migrate_lane_pair_validity();

-- 5. Update the validation engine to consider vendor and lane validity
CREATE OR REPLACE FUNCTION public.find_applicable_rate_card_lane(
    p_invoice_id UUID,
    p_invoice_date DATE,
    p_vendor_account_id UUID,
    p_origin_code VARCHAR,
    p_pol_code VARCHAR,
    p_pod_code VARCHAR,
    p_delivery_code VARCHAR,
    p_carrier_id UUID,
    p_service_type_id UUID,
    p_transport_mode_id UUID,
    p_container_type_id UUID,
    p_container_size_id UUID
) RETURNS TABLE (
    lane_pair_id UUID,
    rate_card_id UUID,
    confidence_score DECIMAL(3,2)
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        lp.id as lane_pair_id,
        lp.rate_card_id,
        CASE 
            -- Full route match
            WHEN lp.origin_location_code = p_origin_code 
                AND lp.port_of_loading_code = p_pol_code 
                AND lp.port_of_discharge_code = p_pod_code 
                AND lp.delivery_location_code = p_delivery_code THEN 1.0
            -- Port to port match
            WHEN lp.service_scope = 'PORT_TO_PORT' 
                AND lp.port_of_loading_code = p_pol_code 
                AND lp.port_of_discharge_code = p_pod_code THEN 0.8
            -- Partial matches
            ELSE 0.5
        END as confidence_score
    FROM public.rate_card_lane_pairs lp
    JOIN public.rate_cards rc ON lp.rate_card_id = rc.id
    LEFT JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
    WHERE 
        -- Active lanes only
        lp.is_active = true
        AND rc.is_active = true
        -- Match vendor if specified
        AND (p_vendor_account_id IS NULL OR vr.vendor_account_id = p_vendor_account_id)
        -- Check lane pair validity
        AND p_invoice_date BETWEEN COALESCE(lp.lane_valid_from, rc.effective_from, '1900-01-01'::DATE) 
                              AND COALESCE(lp.lane_valid_to, rc.effective_to, '9999-12-31'::DATE)
        -- Route matching based on service scope
        AND (
            (lp.service_scope = 'PORT_TO_PORT' AND 
             lp.port_of_loading_code = p_pol_code AND 
             lp.port_of_discharge_code = p_pod_code)
            OR
            (lp.service_scope = 'DOOR_TO_DOOR' AND 
             lp.origin_location_code = p_origin_code AND
             lp.port_of_loading_code = p_pol_code AND 
             lp.port_of_discharge_code = p_pod_code AND
             lp.delivery_location_code = p_delivery_code)
            OR
            (lp.service_scope = 'DOOR_TO_PORT' AND 
             lp.origin_location_code = p_origin_code AND
             lp.port_of_loading_code = p_pol_code AND 
             lp.port_of_discharge_code = p_pod_code)
            OR
            (lp.service_scope = 'PORT_TO_DOOR' AND 
             lp.port_of_loading_code = p_pol_code AND 
             lp.port_of_discharge_code = p_pod_code AND
             lp.delivery_location_code = p_delivery_code)
        )
        -- Service characteristics (if provided)
        AND (p_carrier_id IS NULL OR lp.carrier_id = p_carrier_id)
        AND (p_service_type_id IS NULL OR lp.service_type_id = p_service_type_id)
        AND (p_transport_mode_id IS NULL OR lp.transport_mode_id = p_transport_mode_id)
        AND (p_container_type_id IS NULL OR lp.container_type_id = p_container_type_id)
        AND (p_container_size_id IS NULL OR lp.container_size_id = p_container_size_id)
    ORDER BY confidence_score DESC
    LIMIT 1;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.find_applicable_rate_card_lane TO authenticated;

-- 6. Add RLS policy for vendors to see their own invoices
CREATE POLICY invoices_vendor_view ON public.invoices
  FOR SELECT
  USING (
    vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- 7. Function to get lane coverage timeline
CREATE OR REPLACE FUNCTION public.get_lane_coverage_timeline(
    p_shipper_account_id UUID,
    p_origin_code VARCHAR DEFAULT NULL,
    p_pol_code VARCHAR DEFAULT NULL,
    p_pod_code VARCHAR DEFAULT NULL,
    p_delivery_code VARCHAR DEFAULT NULL,
    p_start_date DATE DEFAULT CURRENT_DATE,
    p_end_date DATE DEFAULT CURRENT_DATE + INTERVAL '1 year'
) RETURNS TABLE (
    vendor_name VARCHAR,
    vendor_account_id UUID,
    rate_card_name VARCHAR,
    lane_pair_id UUID,
    valid_from DATE,
    valid_to DATE,
    service_scope VARCHAR,
    is_active BOOLEAN
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        v.name as vendor_name,
        vr.vendor_account_id,
        rc.rate_card_name,
        lp.id as lane_pair_id,
        GREATEST(COALESCE(lp.lane_valid_from, rc.effective_from, p_start_date), p_start_date) as valid_from,
        LEAST(COALESCE(lp.lane_valid_to, rc.effective_to, p_end_date), p_end_date) as valid_to,
        lp.service_scope::VARCHAR,
        lp.is_active
    FROM public.rate_card_lane_pairs lp
    JOIN public.rate_cards rc ON lp.rate_card_id = rc.id
    JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
    JOIN public.accounts v ON vr.vendor_account_id = v.id
    WHERE 
        vr.shipper_account_id = p_shipper_account_id
        AND lp.is_active = true
        AND rc.is_active = true
        AND vr.vendor_status = 'active'
        -- Date range overlap
        AND COALESCE(lp.lane_valid_to, rc.effective_to, p_end_date) >= p_start_date
        AND COALESCE(lp.lane_valid_from, rc.effective_from, p_start_date) <= p_end_date
        -- Route filters (if provided)
        AND (p_pol_code IS NULL OR lp.port_of_loading_code = p_pol_code)
        AND (p_pod_code IS NULL OR lp.port_of_discharge_code = p_pod_code)
        AND (p_origin_code IS NULL OR lp.origin_location_code = p_origin_code)
        AND (p_delivery_code IS NULL OR lp.delivery_location_code = p_delivery_code)
    ORDER BY 
        lp.port_of_loading_code,
        lp.port_of_discharge_code,
        valid_from,
        vendor_name;
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_lane_coverage_timeline TO authenticated;

-- Add helpful comments
COMMENT ON COLUMN public.invoices.vendor_account_id IS 'The LSP vendor account that submitted this invoice';
COMMENT ON COLUMN public.rate_card_lane_pairs.lane_valid_from IS 'Start date for this specific lane pair (overrides rate card dates)';
COMMENT ON COLUMN public.rate_card_lane_pairs.lane_valid_to IS 'End date for this specific lane pair (overrides rate card dates)';
COMMENT ON FUNCTION public.find_applicable_rate_card_lane IS 'Finds the best matching rate card lane for invoice validation, considering vendor and validity periods';
COMMENT ON FUNCTION public.get_lane_coverage_timeline IS 'Returns timeline of vendor coverage for specified routes';