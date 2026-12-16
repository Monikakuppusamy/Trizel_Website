-- Fix rate card dates by copying from lane pairs when available
-- and update the assignment function to properly set dates

-- First, update existing rate cards that have null dates but have lane pairs with dates
UPDATE rate_cards rc
SET 
  effective_from = COALESCE(rc.effective_from, lp.min_from),
  effective_to = COALESCE(rc.effective_to, lp.max_to)
FROM (
  SELECT 
    rate_card_id,
    MIN(LEAST(lane_valid_from, effective_from)) as min_from,
    MAX(GREATEST(lane_valid_to, effective_to)) as max_to
  FROM rate_card_lane_pairs
  WHERE (lane_valid_from IS NOT NULL OR effective_from IS NOT NULL)
    AND (lane_valid_to IS NOT NULL OR effective_to IS NOT NULL)
  GROUP BY rate_card_id
) lp
WHERE rc.id = lp.rate_card_id
  AND rc.effective_from IS NULL
  AND rc.effective_to IS NULL;

-- Update the partner assignment function to handle dates properly
CREATE OR REPLACE FUNCTION public.assign_partner_rate_card_to_customer(
  p_rate_card_id uuid,
  p_customer_account_id uuid,
  p_lsp_account_id uuid,
  p_assigned_by uuid DEFAULT auth.uid()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_source_rate_card record;
  v_new_rate_card_id uuid;
  v_new_rate_card_code text;
  v_lane_pair record;
  v_new_lane_pair_id uuid;
  v_charge record;
  v_effective_from date;
  v_effective_to date;
BEGIN
  -- Get source rate card details
  SELECT * INTO v_source_rate_card
  FROM rate_cards
  WHERE id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Rate card not found');
  END IF;
  
  -- Verify this is a partner rate card
  IF v_source_rate_card.partner_relationship_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not a partner rate card');
  END IF;
  
  -- Get effective dates from lane pairs if rate card dates are null
  IF v_source_rate_card.effective_from IS NULL OR v_source_rate_card.effective_to IS NULL THEN
    SELECT 
      MIN(COALESCE(lane_valid_from, effective_from)),
      MAX(COALESCE(lane_valid_to, effective_to))
    INTO v_effective_from, v_effective_to
    FROM rate_card_lane_pairs
    WHERE rate_card_id = p_rate_card_id;
  ELSE
    v_effective_from := v_source_rate_card.effective_from;
    v_effective_to := v_source_rate_card.effective_to;
  END IF;
  
  -- Generate new rate card ID
  v_new_rate_card_id := gen_random_uuid();
  v_new_rate_card_code := 'RC-' || to_char(now(), 'YYYYMMDD') || '-' || substr(v_new_rate_card_id::text, 1, 8);
  
  -- Create new rate card for customer with proper dates
  INSERT INTO rate_cards (
    id,
    rate_card_id,
    rate_card_name,
    account_id,
    vendor_account_id,
    vendor_name,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    base_currency,
    approval_status,
    is_active,
    source_rate_card_id,
    partner_relationship_id,
    parent_rate_card_id,
    created_by,
    updated_by,
    created_at,
    transit_time_days,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    comments,
    carrier_id,
    transport_mode_id,
    agreement_type
  ) VALUES (
    v_new_rate_card_id,
    v_new_rate_card_code,
    v_source_rate_card.rate_card_name,
    p_customer_account_id,
    p_lsp_account_id,
    (SELECT name FROM accounts WHERE id = p_lsp_account_id),
    v_source_rate_card.supplier_code,
    v_source_rate_card.forwarder_name,
    COALESCE(v_effective_from, v_source_rate_card.effective_from),  -- Use computed dates
    COALESCE(v_effective_to, v_source_rate_card.effective_to),      -- Use computed dates
    v_source_rate_card.base_currency,
    'draft',
    false,
    p_rate_card_id,
    NULL,
    NULL,
    p_assigned_by,
    p_assigned_by,
    now(),
    v_source_rate_card.transit_time_days,
    v_source_rate_card.demurrage_origin_days,
    v_source_rate_card.detention_origin_days,
    v_source_rate_card.demurrage_destination_days,
    v_source_rate_card.detention_destination_days,
    v_source_rate_card.comments,
    v_source_rate_card.carrier_id,
    v_source_rate_card.transport_mode_id,
    v_source_rate_card.agreement_type
  );
  
  -- Copy lane pairs and charges (rest of function remains the same)
  FOR v_lane_pair IN 
    SELECT * FROM rate_card_lane_pairs 
    WHERE rate_card_id = p_rate_card_id
  LOOP
    v_new_lane_pair_id := gen_random_uuid();
    
    -- Insert lane pair with correct columns
    INSERT INTO rate_card_lane_pairs (
      id,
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
      created_by,
      updated_by,
      created_at,
      incoterms_id,
      supplier_code,
      forwarder_name,
      agreement_type,
      yearly_volume,
      direct_or_transhipment,
      lane_valid_from,
      lane_valid_to,
      lane_type,
      customer_account_id
    ) VALUES (
      v_new_lane_pair_id,
      p_customer_account_id,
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
      v_lane_pair.notes,
      p_assigned_by,
      p_assigned_by,
      now(),
      v_lane_pair.incoterms_id,
      v_lane_pair.supplier_code,
      v_lane_pair.forwarder_name,
      v_lane_pair.agreement_type,
      v_lane_pair.yearly_volume,
      v_lane_pair.direct_or_transhipment,
      v_lane_pair.lane_valid_from,
      v_lane_pair.lane_valid_to,
      v_lane_pair.lane_type,
      p_customer_account_id
    );
    
    -- Copy charges for this lane pair
    FOR v_charge IN 
      SELECT * FROM rate_card_charges 
      WHERE lane_pair_id = v_lane_pair.id
    LOOP
      INSERT INTO rate_card_charges (
        id,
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
        created_by,
        updated_by,
        created_at,
        origin_currency,
        ptp_currency,
        destination_currency,
        uom,
        charge_description,
        charge_template_id,
        is_template_linked,
        template_snapshot,
        charge_code
      ) VALUES (
        gen_random_uuid(),
        p_customer_account_id,
        v_new_lane_pair_id,
        v_charge.charge_code_id,
        v_charge.charge_amount,
        v_charge.charge_currency,
        v_charge.unit_of_measurement_id,
        v_charge.charge_segment,
        v_charge.exchange_rate_to_base,
        v_charge.base_currency_amount,
        v_charge.minimum_charge,
        v_charge.maximum_charge,
        v_charge.apply_per_container,
        v_charge.is_active,
        v_charge.is_mandatory,
        v_charge.sort_order,
        p_assigned_by,
        p_assigned_by,
        now(),
        v_charge.origin_currency,
        v_charge.ptp_currency,
        v_charge.destination_currency,
        v_charge.uom,
        v_charge.charge_description,
        v_charge.charge_template_id,
        v_charge.is_template_linked,
        v_charge.template_snapshot,
        v_charge.charge_code
      );
    END LOOP;
  END LOOP;
  
  -- Create assignment record
  INSERT INTO rate_card_customer_assignments (
    rate_card_id,
    customer_account_id,
    assigned_by,
    assigned_at,
    is_active
  ) VALUES (
    v_new_rate_card_id,
    p_customer_account_id,
    p_assigned_by,
    now(),
    true
  );
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_card_id', v_new_rate_card_id,
    'rate_card_code', v_new_rate_card_code
  );
EXCEPTION
  WHEN OTHERS THEN
    RAISE LOG 'Error in assign_partner_rate_card_to_customer: %', SQLERRM;
    RETURN jsonb_build_object(
      'success', false,
      'error', SQLERRM
    );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.assign_partner_rate_card_to_customer TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.assign_partner_rate_card_to_customer IS 
'Assigns a partner rate card to a customer, properly handling dates from lane pairs if rate card dates are null';