-- Fix rate card version creation by removing non-existent columns
-- This fixes two errors:
-- 1. column "incoterm_id" of relation "rate_cards" does not exist
-- 2. column "charge_name" and "charge_description" of relation "rate_card_charges" do not exist

DROP FUNCTION IF EXISTS public.create_rate_card_version(uuid, text);

CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id uuid,
  p_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_rate_card_id uuid;
  v_current_version integer;
  v_new_version integer;
  v_account_id uuid;
  v_vendor_account_id uuid;
  v_result jsonb;
  v_has_permission boolean := false;
BEGIN
  -- Get current rate card details
  SELECT version_number, account_id, vendor_account_id
  INTO v_current_version, v_account_id, v_vendor_account_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check if user has permission
  -- Allow if user has permission on either the account or vendor account (for LSP)
  IF public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  ELSIF v_vendor_account_id IS NOT NULL 
    AND public.has_permission(auth.uid(), v_vendor_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  END IF;

  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to create versions of this rate card';
  END IF;

  -- Calculate new version number
  v_new_version := v_current_version + 1;

  -- Generate new ID for the version
  v_new_rate_card_id := gen_random_uuid();

  -- Create new rate card as a copy (excluding non-existent columns)
  INSERT INTO public.rate_cards (
    id,
    account_id,
    vendor_account_id,
    rate_card_id,
    rate_card_name,
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    version_number,
    parent_rate_card_id,
    version_reason,
    is_active,
    approval_status,
    created_by,
    updated_by,
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    is_latest_version,
    version_notes,
    vendor_name,
    approval_metadata,
    approval_type
  )
  SELECT 
    v_new_rate_card_id,
    account_id,
    vendor_account_id,
    rate_card_id || '-V' || v_new_version,
    rate_card_name || ' (Version ' || v_new_version || ')',
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    v_new_version,
    COALESCE(parent_rate_card_id, id), -- If this is first version, parent is current
    p_reason,
    false, -- New version starts inactive
    'draft', -- New version starts as draft
    auth.uid(),
    auth.uid(),
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    true, -- New version is latest
    p_reason,
    vendor_name,
    '{}'::jsonb, -- Reset approval metadata
    'submitted' -- Reset approval type
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  -- Mark current version as not latest
  UPDATE public.rate_cards
  SET is_latest_version = false
  WHERE id = p_rate_card_id;

  -- Copy lane pairs with ALL fields
  INSERT INTO public.rate_card_lane_pairs (
    id,
    account_id,
    rate_card_id,
    origin_location_code,
    port_of_loading_code,
    port_of_discharge_code,
    delivery_location_code,
    supplier_code,
    forwarder_name,
    agreement_type,
    yearly_volume,
    direct_or_transhipment,
    service_scope,
    transit_time_days,
    effective_from,
    effective_to,
    lane_valid_from,
    lane_valid_to,
    is_active,
    created_at,
    created_by,
    updated_by,
    -- Additional fields
    carrier_id,
    service_type_id,
    transport_mode_id,
    container_type_id,
    container_size_id,
    cutoff_time,
    frequency,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    notes,
    incoterms_id -- This column exists in lane_pairs table
  )
  SELECT 
    gen_random_uuid(),
    lp.account_id,
    v_new_rate_card_id,
    lp.origin_location_code,
    lp.port_of_loading_code,
    lp.port_of_discharge_code,
    lp.delivery_location_code,
    lp.supplier_code,
    lp.forwarder_name,
    lp.agreement_type,
    lp.yearly_volume,
    lp.direct_or_transhipment,
    lp.service_scope,
    lp.transit_time_days,
    lp.effective_from,
    lp.effective_to,
    lp.lane_valid_from,
    lp.lane_valid_to,
    lp.is_active,
    now(),
    auth.uid(),
    auth.uid(),
    -- Additional fields
    lp.carrier_id,
    lp.service_type_id,
    lp.transport_mode_id,
    lp.container_type_id,
    lp.container_size_id,
    lp.cutoff_time,
    lp.frequency,
    lp.demurrage_origin_days,
    lp.detention_origin_days,
    lp.demurrage_destination_days,
    lp.detention_destination_days,
    lp.notes,
    lp.incoterms_id -- This column exists in lane_pairs table
  FROM public.rate_card_lane_pairs lp
  WHERE lp.rate_card_id = p_rate_card_id;

  -- Copy charges with lane pair mapping
  INSERT INTO public.rate_card_charges (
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
    created_at,
    created_by,
    updated_by,
    origin_currency,
    ptp_currency,
    destination_currency,
    uom
  )
  SELECT 
    gen_random_uuid(),
    rcc.account_id,
    new_lp.id,
    rcc.charge_code_id,
    rcc.charge_amount,
    rcc.charge_currency,
    rcc.unit_of_measurement_id,
    rcc.charge_segment,
    rcc.exchange_rate_to_base,
    rcc.base_currency_amount,
    rcc.minimum_charge,
    rcc.maximum_charge,
    rcc.apply_per_container,
    rcc.is_active,
    rcc.is_mandatory,
    rcc.sort_order,
    now(),
    auth.uid(),
    auth.uid(),
    rcc.origin_currency,
    rcc.ptp_currency,
    rcc.destination_currency,
    rcc.uom
  FROM public.rate_card_charges rcc
  JOIN public.rate_card_lane_pairs old_lp ON old_lp.id = rcc.lane_pair_id
  JOIN public.rate_card_lane_pairs new_lp ON 
    new_lp.rate_card_id = v_new_rate_card_id
    -- Match lane pairs by their location codes and characteristics
    AND COALESCE(new_lp.origin_location_code, '') = COALESCE(old_lp.origin_location_code, '')
    AND COALESCE(new_lp.port_of_loading_code, '') = COALESCE(old_lp.port_of_loading_code, '')
    AND COALESCE(new_lp.port_of_discharge_code, '') = COALESCE(old_lp.port_of_discharge_code, '')
    AND COALESCE(new_lp.delivery_location_code, '') = COALESCE(old_lp.delivery_location_code, '')
    -- Also match by container type and size for accurate charge mapping
    AND COALESCE(new_lp.container_type_id::text, '') = COALESCE(old_lp.container_type_id::text, '')
    AND COALESCE(new_lp.container_size_id::text, '') = COALESCE(old_lp.container_size_id::text, '')
  WHERE old_lp.rate_card_id = p_rate_card_id;

  -- Return result
  v_result := jsonb_build_object(
    'success', true,
    'new_rate_card_id', v_new_rate_card_id,
    'new_version', v_new_version,
    'message', 'Rate card version created successfully'
  );

  RETURN v_result;

EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(uuid, text) TO authenticated;

-- Update the comment
COMMENT ON FUNCTION public.create_rate_card_version IS 'Creates a new version of a rate card, copying all lane pairs, charges, and related data (fixed to remove non-existent incoterm_id from rate_cards table and non-existent charge_name/charge_description from rate_card_charges table)';