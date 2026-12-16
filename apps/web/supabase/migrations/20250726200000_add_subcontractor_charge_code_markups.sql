-- =====================================================
-- SUBCONTRACTOR CHARGE CODE MARKUPS MIGRATION
-- =====================================================
-- This migration implements charge code specific markups for subcontractors,
-- replacing the blanket markup approach with granular pricing control.

-- 1. Create subcontractor charge code markups table
CREATE TABLE IF NOT EXISTS public.subcontractor_charge_code_markups (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    
    -- Reference to the subcontractor relationship
    subcontractor_relationship_id UUID NOT NULL REFERENCES public.subcontractor_relationships(id) ON DELETE CASCADE,
    
    -- Reference to the charge code
    charge_code_id UUID NOT NULL REFERENCES public.charge_codes(id) ON DELETE CASCADE,
    
    -- Markup configuration for this specific charge code
    markup_percentage NUMERIC(5,2) NOT NULL DEFAULT 0.00 CHECK (markup_percentage >= -100 AND markup_percentage <= 1000),
    markup_type TEXT NOT NULL DEFAULT 'percentage' CHECK (markup_type IN ('percentage', 'fixed', 'none')),
    
    -- Fixed amount for fixed markup type (in base currency)
    fixed_markup_amount NUMERIC(12,2) DEFAULT 0.00,
    
    -- Minimum and maximum markup limits
    minimum_markup_amount NUMERIC(12,2),
    maximum_markup_amount NUMERIC(12,2),
    
    -- Enable/disable this markup rule
    is_active BOOLEAN DEFAULT true,
    
    -- Priority for conflicting rules (lower number = higher priority)
    priority INTEGER DEFAULT 100,
    
    -- Effective date range
    effective_from TIMESTAMPTZ DEFAULT NOW(),
    effective_to TIMESTAMPTZ,
    
    -- Optional conditions
    conditions JSONB DEFAULT '{}', -- For future use (e.g., volume-based markups)
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    created_by UUID REFERENCES auth.users(id),
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_by UUID REFERENCES auth.users(id),
    
    -- Ensure unique markup per charge code per relationship
    CONSTRAINT unique_subcontractor_charge_markup 
        UNIQUE (subcontractor_relationship_id, charge_code_id, effective_from)
);

-- 2. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_relationship_id 
    ON public.subcontractor_charge_code_markups(subcontractor_relationship_id);

CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_charge_code_id 
    ON public.subcontractor_charge_code_markups(charge_code_id);

CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_active 
    ON public.subcontractor_charge_code_markups(subcontractor_relationship_id, is_active) 
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_effective 
    ON public.subcontractor_charge_code_markups(effective_from, effective_to) 
    WHERE is_active = true;

-- 3. Create function to get effective markup for a charge code
CREATE OR REPLACE FUNCTION public.get_subcontractor_charge_markup(
    p_subcontractor_relationship_id UUID,
    p_charge_code_id UUID,
    p_effective_date TIMESTAMPTZ DEFAULT NOW()
) RETURNS TABLE (
    markup_percentage NUMERIC(7,4),
    markup_type TEXT,
    fixed_markup_amount NUMERIC(12,2),
    minimum_markup_amount NUMERIC(12,2),
    maximum_markup_amount NUMERIC(12,2)
) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- First try to find a specific charge code markup
    RETURN QUERY
    SELECT 
        sccm.markup_percentage,
        sccm.markup_type,
        sccm.fixed_markup_amount,
        sccm.minimum_markup_amount,
        sccm.maximum_markup_amount
    FROM public.subcontractor_charge_code_markups sccm
    WHERE sccm.subcontractor_relationship_id = p_subcontractor_relationship_id
        AND sccm.charge_code_id = p_charge_code_id
        AND sccm.is_active = true
        AND sccm.effective_from <= p_effective_date
        AND (sccm.effective_to IS NULL OR sccm.effective_to > p_effective_date)
    ORDER BY sccm.priority ASC, sccm.effective_from DESC
    LIMIT 1;
    
    -- If no specific markup found, check if there's a default markup for this relationship
    IF NOT FOUND THEN
        RETURN QUERY
        SELECT 
            sr.markup_percentage::NUMERIC(7,4),
            sr.markup_type,
            0.00::NUMERIC(12,2), -- No fixed amount for relationship-level markup
            NULL::NUMERIC(12,2), -- No minimum
            NULL::NUMERIC(12,2)  -- No maximum
        FROM public.subcontractor_relationships sr
        WHERE sr.id = p_subcontractor_relationship_id
            AND sr.status = 'active';
    END IF;
END;
$$;

-- 4. Create function to calculate marked up amount
CREATE OR REPLACE FUNCTION public.calculate_subcontractor_markup_amount(
    p_original_amount NUMERIC(12,2),
    p_markup_percentage NUMERIC(5,2),
    p_markup_type TEXT,
    p_fixed_markup_amount NUMERIC(12,2) DEFAULT 0.00,
    p_minimum_markup_amount NUMERIC(12,2) DEFAULT NULL,
    p_maximum_markup_amount NUMERIC(12,2) DEFAULT NULL
) RETURNS NUMERIC(12,2)
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_markup_amount NUMERIC(12,2);
    v_total_amount NUMERIC(12,2);
BEGIN
    -- Calculate markup amount based on type
    CASE p_markup_type
        WHEN 'percentage' THEN
            v_markup_amount := p_original_amount * (p_markup_percentage / 100.0);
        WHEN 'fixed' THEN
            v_markup_amount := p_fixed_markup_amount;
        WHEN 'none' THEN
            v_markup_amount := 0.00;
        ELSE
            v_markup_amount := 0.00;
    END CASE;
    
    -- Apply minimum/maximum limits if specified
    IF p_minimum_markup_amount IS NOT NULL AND v_markup_amount < p_minimum_markup_amount THEN
        v_markup_amount := p_minimum_markup_amount;
    END IF;
    
    IF p_maximum_markup_amount IS NOT NULL AND v_markup_amount > p_maximum_markup_amount THEN
        v_markup_amount := p_maximum_markup_amount;
    END IF;
    
    v_total_amount := p_original_amount + v_markup_amount;
    
    RETURN v_total_amount;
END;
$$;

-- 5. Create view for charge code markups with details
CREATE OR REPLACE VIEW public.subcontractor_charge_markups_view AS
SELECT 
    sccm.id,
    sccm.subcontractor_relationship_id,
    sccm.charge_code_id,
    sccm.markup_percentage,
    sccm.markup_type,
    sccm.fixed_markup_amount,
    sccm.minimum_markup_amount,
    sccm.maximum_markup_amount,
    sccm.is_active,
    sccm.priority,
    sccm.effective_from,
    sccm.effective_to,
    sccm.conditions,
    sccm.created_at,
    sccm.updated_at,
    -- Charge code details
    cc.charge_code,
    cc.charge_name,
    cc.description as charge_description,
    cc.category as charge_category,
    cc.segment as charge_segment,
    -- Subcontractor relationship details
    sr.primary_lsp_account_id,
    sr.subcontractor_account_id,
    sr.subcontractor_code,
    sr.status as relationship_status,
    -- Primary LSP account details
    lsp_acc.name as primary_lsp_name,
    lsp_acc.slug as primary_lsp_slug,
    -- Subcontractor account details
    sub_acc.name as subcontractor_name,
    sub_acc.slug as subcontractor_slug
FROM public.subcontractor_charge_code_markups sccm
JOIN public.charge_codes cc ON cc.id = sccm.charge_code_id
JOIN public.subcontractor_relationships sr ON sr.id = sccm.subcontractor_relationship_id
JOIN public.accounts lsp_acc ON lsp_acc.id = sr.primary_lsp_account_id
JOIN public.accounts sub_acc ON sub_acc.id = sr.subcontractor_account_id;

-- 6. Create function to bulk set charge code markups for a subcontractor
CREATE OR REPLACE FUNCTION public.set_subcontractor_charge_code_markups(
  p_subcontractor_relationship_id UUID,
  p_markups JSONB -- Array of {charge_code_id, markup_percentage, markup_type, fixed_markup_amount}
) RETURNS INTEGER AS $$
DECLARE
  v_markup JSONB;
  v_count INTEGER := 0;
  v_charge_code_id UUID;
  v_markup_percentage NUMERIC(5,2);
  v_markup_type TEXT;
  v_fixed_markup_amount NUMERIC(12,2);
BEGIN
  -- Validate that the relationship exists and user has access
  IF NOT EXISTS (
    SELECT 1 FROM public.subcontractor_relationships sr
    WHERE sr.id = p_subcontractor_relationship_id
      AND public.has_role_on_account(sr.primary_lsp_account_id)
  ) THEN
    RAISE EXCEPTION 'Subcontractor relationship not found or access denied';
  END IF;

  -- Process each markup entry
  FOR v_markup IN SELECT jsonb_array_elements(p_markups)
  LOOP
    v_charge_code_id := (v_markup->>'charge_code_id')::UUID;
    v_markup_percentage := (v_markup->>'markup_percentage')::NUMERIC(7,4);
    v_markup_type := COALESCE(v_markup->>'markup_type', 'percentage');
    v_fixed_markup_amount := COALESCE((v_markup->>'fixed_markup_amount')::NUMERIC(12,2), 0.00);

    -- Upsert the markup
    INSERT INTO public.subcontractor_charge_code_markups (
      subcontractor_relationship_id,
      charge_code_id,
      markup_percentage,
      markup_type,
      fixed_markup_amount,
      is_active,
      effective_from
    ) VALUES (
      p_subcontractor_relationship_id,
      v_charge_code_id,
      v_markup_percentage,
      v_markup_type,
      v_fixed_markup_amount,
      true,
      NOW()
    )
    ON CONFLICT (subcontractor_relationship_id, charge_code_id, effective_from)
    DO UPDATE SET
      markup_percentage = EXCLUDED.markup_percentage,
      markup_type = EXCLUDED.markup_type,
      fixed_markup_amount = EXCLUDED.fixed_markup_amount,
      updated_at = NOW(),
      updated_by = auth.uid();

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 7. Drop and recreate the subcontractor rate cards aggregated view to use charge code markups
DROP VIEW IF EXISTS public.subcontractor_rate_cards_aggregated;

CREATE VIEW public.subcontractor_rate_cards_aggregated AS
WITH subcontractor_rates AS (
  -- Get all active subcontractor relationships
  SELECT 
    sr.id as relationship_id,
    sr.primary_lsp_account_id,
    sr.subcontractor_account_id,
    sr.markup_percentage,
    sr.markup_type,
    sr.status as relationship_status,
    -- Subcontractor's rate cards
    rc.id as rate_card_id,
    rc.rate_card_id as rate_card_code,
    rc.rate_card_name,
    rc.effective_from,
    rc.effective_to,
    rc.is_active,
    rc.base_currency,
    rc.approval_status as rate_card_status,
    -- Subcontractor account info
    sa.name as subcontractor_name,
    sa.slug as subcontractor_slug
  FROM public.subcontractor_relationships sr
  INNER JOIN public.accounts sa ON sa.id = sr.subcontractor_account_id
  INNER JOIN public.rate_cards rc ON rc.account_id = sr.subcontractor_account_id
  WHERE sr.status = 'active'
    AND rc.is_active = true
    AND rc.approval_status = 'approved'
    AND (rc.effective_to IS NULL OR rc.effective_to >= CURRENT_DATE)
),
lane_pair_charges AS (
  -- Get lane pairs and their charges with charge code specific markup applied
  SELECT 
    sr.*,
    lp.id as lane_pair_id,
    lp.service_scope,
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code,
    lp.carrier_id,
    lp.service_type_id,
    lp.transport_mode_id,
    lp.container_type_id,
    lp.container_size_id,
    lp.transit_time_days,
    lp.demurrage_origin_days,
    lp.detention_origin_days,
    lp.demurrage_destination_days,
    lp.detention_destination_days,
    -- Charges with charge code specific markup
    ch.id as charge_id,
    ch.charge_code_id,
    ch.charge_amount as original_amount,
    ch.charge_currency,
    -- Get charge code specific markup or fall back to relationship default
    COALESCE(ccm.markup_percentage, sr.markup_percentage) as effective_markup_percentage,
    COALESCE(ccm.markup_type, sr.markup_type) as effective_markup_type,
    COALESCE(ccm.fixed_markup_amount, 0.00) as effective_fixed_markup_amount,
    ccm.minimum_markup_amount,
    ccm.maximum_markup_amount,
    -- Apply markup using the new calculation function
    public.calculate_subcontractor_markup_amount(
      ch.charge_amount,
      COALESCE(ccm.markup_percentage, sr.markup_percentage),
      COALESCE(ccm.markup_type, sr.markup_type),
      COALESCE(ccm.fixed_markup_amount, 0.00),
      ccm.minimum_markup_amount,
      ccm.maximum_markup_amount
    ) as marked_up_amount,
    ch.unit_of_measurement_id,
    ch.charge_segment,
    ch.minimum_charge,
    ch.maximum_charge,
    ch.apply_per_container,
    ch.is_mandatory,
    ch.sort_order
  FROM subcontractor_rates sr
  INNER JOIN public.rate_card_lane_pairs lp ON lp.rate_card_id = sr.rate_card_id
  INNER JOIN public.rate_card_charges ch ON ch.lane_pair_id = lp.id
  -- LEFT JOIN to get charge code specific markup (if exists)
  LEFT JOIN public.subcontractor_charge_code_markups ccm ON (
    ccm.subcontractor_relationship_id = sr.relationship_id
    AND ccm.charge_code_id = ch.charge_code_id
    AND ccm.is_active = true
    AND ccm.effective_from <= NOW()
    AND (ccm.effective_to IS NULL OR ccm.effective_to > NOW())
  )
  WHERE lp.is_active = true
    AND ch.is_active = true
)
SELECT 
  relationship_id,
  primary_lsp_account_id,
  subcontractor_account_id,
  subcontractor_name,
  subcontractor_slug,
  effective_markup_percentage as markup_percentage,
  effective_markup_type as markup_type,
  rate_card_id as source_rate_card_id,
  rate_card_code as source_rate_card_code,
  rate_card_name,
  effective_from,
  effective_to,
  base_currency,
  lane_pair_id,
  service_scope,
  origin_location_code,
  port_of_loading_code,
  port_of_discharge_code,
  delivery_location_code,
  carrier_id,
  service_type_id,
  transport_mode_id,
  container_type_id,
  container_size_id,
  transit_time_days,
  demurrage_origin_days,
  detention_origin_days,
  demurrage_destination_days,
  detention_destination_days,
  charge_id,
  charge_code_id,
  original_amount,
  marked_up_amount,
  charge_currency,
  unit_of_measurement_id,
  charge_segment,
  minimum_charge,
  maximum_charge,
  apply_per_container,
  is_mandatory,
  sort_order,
  -- Additional markup information for debugging/display
  effective_fixed_markup_amount,
  minimum_markup_amount,
  maximum_markup_amount
FROM lane_pair_charges;

-- 8. Enable RLS
ALTER TABLE public.subcontractor_charge_code_markups ENABLE ROW LEVEL SECURITY;
ALTER VIEW public.subcontractor_charge_markups_view SET (security_invoker = true);

-- 9. Create RLS policies
-- Primary LSPs can manage markups for their subcontractors
CREATE POLICY "primary_lsp_manage_charge_markups" 
ON public.subcontractor_charge_code_markups
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.subcontractor_relationships sr
        WHERE sr.id = subcontractor_relationship_id
        AND public.has_role_on_account(sr.primary_lsp_account_id)
    )
);

-- Subcontractors can view their charge code markups (read-only)
CREATE POLICY "subcontractor_view_charge_markups" 
ON public.subcontractor_charge_code_markups
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.subcontractor_relationships sr
        WHERE sr.id = subcontractor_relationship_id
        AND public.has_role_on_account(sr.subcontractor_account_id)
    )
);

-- 10. Grant permissions
GRANT SELECT ON public.subcontractor_charge_code_markups TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.subcontractor_charge_code_markups TO authenticated;
GRANT SELECT ON public.subcontractor_charge_markups_view TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_subcontractor_charge_markup(UUID, UUID, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_subcontractor_markup_amount(NUMERIC, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_subcontractor_charge_code_markups(UUID, JSONB) TO authenticated;

-- 11. Add triggers for audit
CREATE TRIGGER trigger_set_subcontractor_charge_markups_timestamps
    BEFORE UPDATE ON public.subcontractor_charge_code_markups
    FOR EACH ROW EXECUTE FUNCTION public.trigger_set_timestamps();

CREATE TRIGGER trigger_set_subcontractor_charge_markups_user_tracking
    BEFORE INSERT OR UPDATE ON public.subcontractor_charge_code_markups
    FOR EACH ROW EXECUTE FUNCTION public.trigger_set_user_tracking();

-- 12. Comments
COMMENT ON TABLE public.subcontractor_charge_code_markups IS 'Stores markup percentages for specific charge codes from subcontractors, enabling granular pricing control';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.markup_percentage IS 'Percentage markup to apply to this charge code (e.g., 15.5000 for 15.5%)';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.markup_type IS 'Type of markup: percentage, fixed, or none';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.fixed_markup_amount IS 'Fixed dollar amount to add when markup_type is fixed';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.priority IS 'Priority for conflicting rules (lower number = higher priority)';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.conditions IS 'JSON field for future conditional markup rules (e.g., volume-based)';

COMMENT ON FUNCTION public.get_subcontractor_charge_markup(UUID, UUID, TIMESTAMPTZ) IS 'Gets the effective markup configuration for a specific charge code and subcontractor relationship';
COMMENT ON FUNCTION public.calculate_subcontractor_markup_amount(NUMERIC, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC) IS 'Calculates the final amount after applying markup with min/max limits';
COMMENT ON FUNCTION public.set_subcontractor_charge_code_markups(UUID, JSONB) IS 'Bulk sets charge code specific markups for a subcontractor relationship';

COMMENT ON VIEW public.subcontractor_charge_markups_view IS 'Comprehensive view of charge code markups with related subcontractor and charge code details'; 