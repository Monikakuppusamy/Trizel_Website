-- =====================================================
-- UPDATE SUBCONTRACTOR AGGREGATION WITH CHARGE CODE MARKUPS
-- =====================================================
-- This migration updates the subcontractor rate card aggregation
-- to use charge code specific markups instead of blanket markups.

-- 1. Update the subcontractor rate cards aggregated view to use charge code markups
CREATE OR REPLACE VIEW public.subcontractor_rate_cards_aggregated AS
WITH subcontractor_rates AS (
  -- Get all active subcontractor relationships with rate cards
  SELECT 
    sr.id as relationship_id,
    sr.primary_lsp_account_id,
    sr.subcontractor_account_id,
    sr.markup_percentage as default_markup_percentage,
    sr.markup_type as default_markup_type,
    sub_acc.name as subcontractor_name,
    sub_acc.slug as subcontractor_slug,
    rc.id as rate_card_id,
    rc.rate_card_code,
    rc.rate_card_name,
    rc.effective_from,
    rc.effective_to,
    rc.base_currency
  FROM public.subcontractor_relationships sr
  INNER JOIN public.accounts sub_acc ON sub_acc.id = sr.subcontractor_account_id
  INNER JOIN public.rate_cards rc ON rc.account_id = sr.subcontractor_account_id
  WHERE sr.status = 'active'
    AND rc.is_active = true
    AND rc.approval_status = 'approved'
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
    COALESCE(ccm.markup_percentage, sr.default_markup_percentage) as effective_markup_percentage,
    COALESCE(ccm.markup_type, sr.default_markup_type) as effective_markup_type,
    COALESCE(ccm.fixed_markup_amount, 0.00) as effective_fixed_markup_amount,
    ccm.minimum_markup_amount,
    ccm.maximum_markup_amount,
    -- Apply markup using the new calculation function
    public.calculate_subcontractor_markup_amount(
      ch.charge_amount,
      COALESCE(ccm.markup_percentage, sr.default_markup_percentage),
      COALESCE(ccm.markup_type, sr.default_markup_type),
      COALESCE(ccm.fixed_markup_amount, 0.00),
      ccm.minimum_markup_amount,
      ccm.maximum_markup_amount
    ) as marked_up_amount,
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
  uom,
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

-- 2. Update the import function to use charge code specific markups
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
  v_charge RECORD;
  v_new_lane_pair_id UUID;
  v_markup_info RECORD;
BEGIN
  -- Get the subcontractor relationship
  SELECT sr.*, sub_acc.name as subcontractor_name
  INTO v_subcontractor_relationship
  FROM public.subcontractor_relationships sr
  JOIN public.accounts sub_acc ON sub_acc.id = sr.subcontractor_account_id
  WHERE sr.primary_lsp_account_id = p_primary_lsp_account_id
    AND sr.subcontractor_account_id = (
      SELECT account_id FROM public.rate_cards 
      WHERE id = p_source_rate_card_id
    )
    AND sr.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active subcontractor relationship found for this rate card';
  END IF;

  -- Get source rate card details
  SELECT * INTO v_source_rate_card
  FROM public.rate_cards 
  WHERE id = p_source_rate_card_id
    AND is_active = true
    AND approval_status = 'approved';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source rate card not found or not approved';
  END IF;

  -- Create new rate card for primary LSP
  INSERT INTO public.rate_cards (
    account_id,
    rate_card_name,
    rate_card_code,
    base_currency,
    effective_from,
    effective_to,
    origin_location_code,
    destination_location_code,
    carrier_id,
    service_type_id,
    transport_mode_id,
    is_active,
    is_subcontractor_rate,
    source_subcontractor_id,
    source_rate_card_id,
    approval_status,
    created_by
  ) VALUES (
    p_primary_lsp_account_id,
    COALESCE(p_new_rate_card_name, v_source_rate_card.rate_card_name || ' (From ' || v_subcontractor_relationship.subcontractor_name || ')'),
    v_source_rate_card.rate_card_code || '-SUB',
    v_source_rate_card.base_currency,
    v_source_rate_card.effective_from,
    v_source_rate_card.effective_to,
    v_source_rate_card.origin_location_code,
    v_source_rate_card.destination_location_code,
    v_source_rate_card.carrier_id,
    v_source_rate_card.service_type_id,
    v_source_rate_card.transport_mode_id,
    true,
    true, -- Mark as subcontractor rate
    v_subcontractor_relationship.subcontractor_account_id,
    p_source_rate_card_id,
    'approved',
    auth.uid()
  ) RETURNING id INTO v_new_rate_card_id;

  -- Copy lane pairs and charges with charge code specific markup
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
    
    -- Copy charges with charge code specific markup applied
    FOR v_charge IN 
      SELECT * FROM public.rate_card_charges
      WHERE lane_pair_id = v_lane_pair.id
        AND is_active = true
    LOOP
      -- Get effective markup for this charge code
      SELECT * INTO v_markup_info
      FROM public.get_subcontractor_charge_markup(
        v_subcontractor_relationship.id,
        v_charge.charge_code_id,
        NOW()
      );

      -- Insert charge with markup applied
      INSERT INTO public.rate_card_charges (
        account_id,
        lane_pair_id,
        charge_code_id,
        charge_name,
        charge_description,
        charge_amount,
        charge_currency,
        unit_of_measurement_id,
        charge_segment,
        charge_category,
        charge_sub_category,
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
      ) VALUES (
        p_primary_lsp_account_id,
        v_new_lane_pair_id,
        v_charge.charge_code_id,
        v_charge.charge_name,
        v_charge.charge_description || ' (Markup: ' || COALESCE(v_markup_info.markup_percentage, 0) || '%)',
        -- Apply charge code specific markup
        public.calculate_subcontractor_markup_amount(
          v_charge.charge_amount,
          COALESCE(v_markup_info.markup_percentage, 0),
          COALESCE(v_markup_info.markup_type, 'percentage'),
          COALESCE(v_markup_info.fixed_markup_amount, 0.00),
          v_markup_info.minimum_markup_amount,
          v_markup_info.maximum_markup_amount
        ),
        v_charge.charge_currency,
        v_charge.unit_of_measurement_id,
        v_charge.charge_segment,
        v_charge.charge_category,
        v_charge.charge_sub_category,
        v_charge.exchange_rate_to_base,
        -- Recalculate base currency amount with markup
        public.calculate_subcontractor_markup_amount(
          v_charge.base_currency_amount,
          COALESCE(v_markup_info.markup_percentage, 0),
          COALESCE(v_markup_info.markup_type, 'percentage'),
          COALESCE(v_markup_info.fixed_markup_amount, 0.00),
          v_markup_info.minimum_markup_amount,
          v_markup_info.maximum_markup_amount
        ),
        v_charge.minimum_charge,
        v_charge.maximum_charge,
        v_charge.apply_per_container,
        v_charge.is_active,
        v_charge.is_mandatory,
        v_charge.sort_order,
        v_charge.uom,
        auth.uid()
      );
    END LOOP;
  END LOOP;
  
  RETURN v_new_rate_card_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Create function to bulk set charge code markups for a subcontractor
CREATE OR REPLACE FUNCTION public.set_subcontractor_charge_code_markups(
  p_subcontractor_relationship_id UUID,
  p_markups JSONB -- Array of {charge_code_id, markup_percentage, markup_type, fixed_markup_amount}
) RETURNS INTEGER AS $$
DECLARE
  v_markup JSONB;
  v_count INTEGER := 0;
  v_charge_code_id UUID;
  v_markup_percentage NUMERIC(7,4);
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

-- 4. Grant permissions
GRANT EXECUTE ON FUNCTION public.set_subcontractor_charge_code_markups(UUID, JSONB) TO authenticated;

-- 5. Comments
COMMENT ON FUNCTION public.set_subcontractor_charge_code_markups(UUID, JSONB) IS 'Bulk sets charge code specific markups for a subcontractor relationship'; 