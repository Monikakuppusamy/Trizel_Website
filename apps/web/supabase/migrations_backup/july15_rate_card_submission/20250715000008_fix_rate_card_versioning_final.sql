-- Comprehensive fix for rate card versioning function
-- This migration fixes all issues with the create_rate_card_version function

-- Drop the existing function
DROP FUNCTION IF EXISTS public.create_rate_card_version(uuid, text);

-- Create the corrected versioning function
CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id UUID,
  p_version_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_new_rate_card_id UUID;
  v_old_rate_card RECORD;
  v_new_version_number INTEGER;
BEGIN
  -- Get the current rate card details
  SELECT * INTO v_old_rate_card
  FROM rate_cards
  WHERE id = p_rate_card_id;
  
  IF v_old_rate_card IS NULL THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;
  
  -- Check if rate card is approved
  IF v_old_rate_card.approval_status != 'approved' THEN
    RAISE EXCEPTION 'Only approved rate cards can be versioned';
  END IF;
  
  -- Calculate new version number
  v_new_version_number := COALESCE(v_old_rate_card.version_number, 1) + 1;
  
  -- Generate new rate card ID
  v_new_rate_card_id := gen_random_uuid();
  
  -- Create new rate card with incremented version
  -- Note: Excluding generated columns (rate_card_prefix, rate_card_date) and auto-generated fields
  INSERT INTO rate_cards (
    id,
    account_id,
    rate_card_id,
    rate_card_name,
    transit_time_days,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    comments,
    carrier_id,
    charge_code_id,
    effective_from,
    effective_to,
    is_active,
    base_currency,
    is_shared,
    provider_name,
    provider_code,
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    approval_status,
    version_number,
    parent_rate_card_id,
    is_latest_version,
    version_notes,
    vendor_account_id,
    transport_mode_id,
    template_id,
    is_template_based,
    template_version,
    customer_overrides,
    vendor_name,
    created_by,
    updated_by
  )
  VALUES (
    v_new_rate_card_id,
    v_old_rate_card.account_id,
    v_old_rate_card.rate_card_id || '_V' || v_new_version_number,
    v_old_rate_card.rate_card_name || ' (Version ' || v_new_version_number || ')',
    v_old_rate_card.transit_time_days,
    v_old_rate_card.demurrage_origin_days,
    v_old_rate_card.detention_origin_days,
    v_old_rate_card.demurrage_destination_days,
    v_old_rate_card.detention_destination_days,
    v_old_rate_card.comments,
    v_old_rate_card.carrier_id,
    v_old_rate_card.charge_code_id,
    v_old_rate_card.effective_from,
    v_old_rate_card.effective_to,
    v_old_rate_card.is_active,
    v_old_rate_card.base_currency,
    v_old_rate_card.is_shared,
    v_old_rate_card.provider_name,
    v_old_rate_card.provider_code,
    v_old_rate_card.vendor_relationship_id,
    v_old_rate_card.supplier_code,
    v_old_rate_card.forwarder_name,
    'draft', -- New version starts as draft
    v_new_version_number,
    CASE 
      WHEN v_old_rate_card.parent_rate_card_id IS NOT NULL THEN v_old_rate_card.parent_rate_card_id
      ELSE p_rate_card_id
    END,
    true, -- New version is the latest
    p_version_notes,
    v_old_rate_card.vendor_account_id,
    v_old_rate_card.transport_mode_id,
    v_old_rate_card.template_id,
    v_old_rate_card.is_template_based,
    v_old_rate_card.template_version,
    v_old_rate_card.customer_overrides,
    v_old_rate_card.vendor_name,
    auth.uid(),
    auth.uid()
  );
  
  -- Update the old rate card to not be the latest version
  UPDATE rate_cards
  SET is_latest_version = false,
      versioned_at = CURRENT_TIMESTAMP
  WHERE id = p_rate_card_id;
  
  -- Copy lane pairs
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
    incoterms_id,
    supplier_code,
    forwarder_name,
    agreement_type,
    yearly_volume,
    direct_or_transhipment,
    lane_valid_from,
    lane_valid_to,
    lane_type,
    customer_account_id,
    spot_reference,
    spot_notes
  )
  SELECT
    gen_random_uuid(),
    account_id,
    v_new_rate_card_id,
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
    auth.uid(),
    auth.uid(),
    incoterms_id,
    supplier_code,
    forwarder_name,
    agreement_type,
    yearly_volume,
    direct_or_transhipment,
    COALESCE(lane_valid_from, effective_from, v_old_rate_card.effective_from, CURRENT_DATE),
    COALESCE(lane_valid_to, effective_to, v_old_rate_card.effective_to, CURRENT_DATE + INTERVAL '1 year'),
    lane_type,
    customer_account_id,
    spot_reference,
    spot_notes
  FROM rate_card_lane_pairs
  WHERE rate_card_id = p_rate_card_id;
  
  -- Copy charges with correct column mappings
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
    origin_currency,
    ptp_currency,
    destination_currency,
    uom
  )
  SELECT
    gen_random_uuid(),
    c.account_id,
    nlp.id, -- New lane pair ID
    c.charge_code_id,
    c.charge_amount,
    c.charge_currency,
    c.unit_of_measurement_id,
    c.charge_segment,
    c.exchange_rate_to_base,
    c.base_currency_amount,
    c.minimum_charge,
    c.maximum_charge,
    c.apply_per_container,
    c.is_active,
    c.is_mandatory,
    c.sort_order,
    auth.uid(),
    auth.uid(),
    c.origin_currency,
    c.ptp_currency,
    c.destination_currency,
    c.uom
  FROM rate_card_charges c
  JOIN rate_card_lane_pairs olp ON c.lane_pair_id = olp.id
  JOIN rate_card_lane_pairs nlp ON nlp.rate_card_id = v_new_rate_card_id
    AND nlp.origin_location_code IS NOT DISTINCT FROM olp.origin_location_code
    AND nlp.port_of_loading_code = olp.port_of_loading_code
    AND nlp.port_of_discharge_code = olp.port_of_discharge_code
    AND nlp.delivery_location_code IS NOT DISTINCT FROM olp.delivery_location_code
    AND nlp.container_type_id IS NOT DISTINCT FROM olp.container_type_id
    AND nlp.container_size_id IS NOT DISTINCT FROM olp.container_size_id
    AND nlp.service_type_id IS NOT DISTINCT FROM olp.service_type_id
  WHERE olp.rate_card_id = p_rate_card_id;
  
  RETURN v_new_rate_card_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(UUID, TEXT) TO authenticated;

-- Add helpful comment
COMMENT ON FUNCTION public.create_rate_card_version(UUID, TEXT) IS 'Creates a new version of an approved rate card, copying all lane pairs and charges';

-- Drop all previous fix attempts to clean up
DROP FUNCTION IF EXISTS public.create_rate_card_version_old(uuid, text);

-- Clean up any test versions that might have been created with wrong data
-- (Optional - uncomment if needed)
-- DELETE FROM rate_cards WHERE rate_card_id LIKE '%_V%' AND approval_status = 'draft' AND created_at > CURRENT_DATE - INTERVAL '1 day';