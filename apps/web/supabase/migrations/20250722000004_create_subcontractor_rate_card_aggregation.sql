-- =====================================================
-- SUBCONTRACTOR RATE CARD AGGREGATION
-- =====================================================
-- This migration creates the infrastructure for aggregating subcontractor
-- rate cards with markup applied, allowing primary LSPs to view and use
-- subcontractor rates in their own pricing.

-- 1. Add fields to track subcontractor source on rate cards
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS is_subcontractor_rate BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS source_subcontractor_id UUID REFERENCES public.accounts(id),
ADD COLUMN IF NOT EXISTS source_rate_card_id UUID REFERENCES public.rate_cards(id),
ADD COLUMN IF NOT EXISTS applied_markup_percentage DECIMAL(5,4),
ADD COLUMN IF NOT EXISTS applied_markup_type TEXT CHECK (applied_markup_type IN ('percentage', 'fixed'));

-- Add index for faster subcontractor rate lookups
CREATE INDEX IF NOT EXISTS idx_rate_cards_subcontractor_source 
ON public.rate_cards(source_subcontractor_id) 
WHERE is_subcontractor_rate = true;

-- 2. Create view for aggregated rate cards with markup
CREATE OR REPLACE VIEW public.subcontractor_rate_cards_aggregated AS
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
  -- Get lane pairs and their charges with markup applied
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
    -- Charges with markup
    ch.id as charge_id,
    ch.charge_code_id,
    ch.charge_amount as original_amount,
    ch.charge_currency,
    -- Apply markup based on type
    CASE 
      WHEN sr.markup_type = 'percentage' THEN
        ch.charge_amount * (1 + sr.markup_percentage)
      WHEN sr.markup_type = 'fixed' THEN
        ch.charge_amount + sr.markup_percentage
      ELSE ch.charge_amount
    END as marked_up_amount,
    ch.unit_of_measurement_id,
    ch.uom,
    ch.charge_segment,
    ch.minimum_charge,
    ch.maximum_charge,
    ch.apply_per_container,
    ch.is_mandatory,
    ch.sort_order
  FROM subcontractor_rates sr
  INNER JOIN public.rate_card_lane_pairs lp ON lp.rate_card_id = sr.rate_card_id
  INNER JOIN public.rate_card_charges ch ON ch.lane_pair_id = lp.id
  WHERE lp.is_active = true
    AND ch.is_active = true
)
SELECT 
  relationship_id,
  primary_lsp_account_id,
  subcontractor_account_id,
  subcontractor_name,
  subcontractor_slug,
  markup_percentage,
  markup_type,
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
  uom,
  charge_segment,
  minimum_charge,
  maximum_charge,
  apply_per_container,
  is_mandatory,
  sort_order
FROM lane_pair_charges;

-- 3. Create function to import subcontractor rate card as primary LSP's rate card
CREATE OR REPLACE FUNCTION public.import_subcontractor_rate_card(
  p_primary_lsp_account_id UUID,
  p_source_rate_card_id UUID,
  p_new_rate_card_name TEXT DEFAULT NULL
) RETURNS UUID AS $$
DECLARE
  v_new_rate_card_id UUID;
  v_subcontractor_relationship RECORD;
  v_source_rate_card RECORD;
  v_lane_pair RECORD;
  v_new_lane_pair_id UUID;
BEGIN
  -- Verify the primary LSP has access to this subcontractor rate card
  SELECT sr.*, rc.*
  INTO v_subcontractor_relationship
  FROM public.subcontractor_relationships sr
  INNER JOIN public.rate_cards rc ON rc.account_id = sr.subcontractor_account_id
  WHERE sr.primary_lsp_account_id = p_primary_lsp_account_id
    AND sr.status = 'active'
    AND rc.id = p_source_rate_card_id
    AND rc.approval_status = 'approved';
    
  IF v_subcontractor_relationship IS NULL THEN
    RAISE EXCEPTION 'Rate card not found or not accessible';
  END IF;
  
  -- Get source rate card details
  SELECT * INTO v_source_rate_card
  FROM public.rate_cards
  WHERE id = p_source_rate_card_id;
  
  -- Create new rate card for primary LSP
  INSERT INTO public.rate_cards (
    account_id,
    rate_card_id,
    rate_card_name,
    effective_from,
    effective_to,
    is_active,
    base_currency,
    approval_status,
    is_subcontractor_rate,
    source_subcontractor_id,
    source_rate_card_id,
    applied_markup_percentage,
    applied_markup_type,
    created_by,
    vendor_account_id
  ) VALUES (
    p_primary_lsp_account_id,
    'SUB-' || v_source_rate_card.rate_card_id,
    COALESCE(p_new_rate_card_name, v_source_rate_card.rate_card_name || ' (via ' || v_subcontractor_relationship.subcontractor_name || ')'),
    CURRENT_DATE,
    NULL,
    true,
    v_source_rate_card.base_currency,
    'draft',
    true,
    v_subcontractor_relationship.subcontractor_account_id,
    p_source_rate_card_id,
    v_subcontractor_relationship.markup_percentage,
    v_subcontractor_relationship.markup_type,
    auth.uid(),
    NULL -- Primary LSP's rate card
  ) RETURNING id INTO v_new_rate_card_id;
  
  -- Copy lane pairs with updated account_id
  FOR v_lane_pair IN 
    SELECT * FROM public.rate_card_lane_pairs 
    WHERE rate_card_id = p_source_rate_card_id
      AND is_active = true
  LOOP
    INSERT INTO public.rate_card_lane_pairs (
      account_id,
      rate_card_id,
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
      effective_from,
      effective_to,
      transit_time_days,
      cutoff_time,
      frequency,
      demurrage_origin_days,
      detention_origin_days,
      demurrage_destination_days,
      detention_destination_days,
      is_active,
      notes,
      created_by
    ) VALUES (
      p_primary_lsp_account_id,
      v_new_rate_card_id,
      v_lane_pair.service_scope,
      v_lane_pair.origin_location_code,
      v_lane_pair.port_of_loading_code,
      v_lane_pair.port_of_discharge_code,
      v_lane_pair.delivery_location_code,
      v_lane_pair.carrier_id,
      v_lane_pair.service_type_id,
      v_lane_pair.transport_mode_id,
      v_lane_pair.container_type_id,
      v_lane_pair.container_size_id,
      v_lane_pair.effective_from,
      v_lane_pair.effective_to,
      v_lane_pair.transit_time_days,
      v_lane_pair.cutoff_time,
      v_lane_pair.frequency,
      v_lane_pair.demurrage_origin_days,
      v_lane_pair.detention_origin_days,
      v_lane_pair.demurrage_destination_days,
      v_lane_pair.detention_destination_days,
      v_lane_pair.is_active,
      v_lane_pair.notes || ' (Imported from ' || v_subcontractor_relationship.subcontractor_name || ')',
      auth.uid()
    ) RETURNING id INTO v_new_lane_pair_id;
    
    -- Copy charges with markup applied
    INSERT INTO public.rate_card_charges (
      account_id,
      lane_pair_id,
      charge_code_id,
      charge_amount,
      charge_currency,
      unit_of_measurement_id,
      charge_segment,
      exchange_rate_to_base,
      base_currency_amount,
      minimum_charge,
      maximum_charge,
      apply_per_container,
      is_active,
      is_mandatory,
      sort_order,
      uom,
      created_by
    )
    SELECT 
      p_primary_lsp_account_id,
      v_new_lane_pair_id,
      charge_code_id,
      -- Apply markup
      CASE 
        WHEN v_subcontractor_relationship.markup_type = 'percentage' THEN
          charge_amount * (1 + v_subcontractor_relationship.markup_percentage)
        WHEN v_subcontractor_relationship.markup_type = 'fixed' THEN
          charge_amount + v_subcontractor_relationship.markup_percentage
        ELSE charge_amount
      END,
      charge_currency,
      unit_of_measurement_id,
      charge_segment,
      exchange_rate_to_base,
      -- Recalculate base currency amount with markup
      CASE 
        WHEN v_subcontractor_relationship.markup_type = 'percentage' THEN
          base_currency_amount * (1 + v_subcontractor_relationship.markup_percentage)
        WHEN v_subcontractor_relationship.markup_type = 'fixed' THEN
          base_currency_amount + v_subcontractor_relationship.markup_percentage
        ELSE base_currency_amount
      END,
      minimum_charge,
      maximum_charge,
      apply_per_container,
      is_active,
      is_mandatory,
      sort_order,
      uom,
      auth.uid()
    FROM public.rate_card_charges
    WHERE lane_pair_id = v_lane_pair.id
      AND is_active = true;
  END LOOP;
  
  RETURN v_new_rate_card_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.import_subcontractor_rate_card(UUID, UUID, TEXT) TO authenticated;

-- 4. RLS policies for aggregated view access
-- Primary LSPs can see their subcontractors' aggregated rates
CREATE POLICY "primary_lsp_view_aggregated_rates" ON public.rate_cards
FOR SELECT TO authenticated
USING (
  -- Can view if they're the primary LSP for this subcontractor rate
  (is_subcontractor_rate = true AND account_id = auth.uid())
  OR
  -- Can view original rates if they're in a subcontractor relationship
  EXISTS (
    SELECT 1 FROM public.subcontractor_relationships sr
    WHERE sr.primary_lsp_account_id = auth.uid()
      AND sr.subcontractor_account_id = rate_cards.account_id
      AND sr.status = 'active'
  )
);

-- Add comment
COMMENT ON VIEW public.subcontractor_rate_cards_aggregated IS 'Aggregated view of subcontractor rate cards with markup applied for primary LSPs';