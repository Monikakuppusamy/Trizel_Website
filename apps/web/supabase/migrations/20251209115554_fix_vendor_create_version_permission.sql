-- Fix vendor create version permission check
-- The issue: Personal accounts don't have accounts_memberships records,
-- so the permission check for vendors fails when vendor_account_id is a personal account.
--
-- Solution: Add check for vendor_relationship where user is the primary_owner of the vendor account

DROP FUNCTION IF EXISTS public.create_rate_card_version(uuid, text);

CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id uuid,
  p_reason text DEFAULT NULL::text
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
  v_vendor_relationship_id uuid;
  v_partner_relationship_id uuid;
  v_result jsonb;
  v_has_permission boolean := false;
  v_new_version_id_text text;
  v_old_lp_id uuid;
  v_new_lp_id uuid;
BEGIN
  -- Get current rate card details
  SELECT version_number, account_id, vendor_account_id, rate_card_id, partner_relationship_id, vendor_relationship_id
  INTO v_current_version, v_account_id, v_vendor_account_id, v_new_version_id_text, v_partner_relationship_id, v_vendor_relationship_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check if user has permission
  -- Allow if user has permission on the account (shipper/LSP)
  IF public.has_permission(auth.uid(), v_account_id, 'rate_cards.manage'::public.app_permissions) THEN
    v_has_permission := true;

  -- Allow if user has permission on vendor account (for LSP team accounts)
  ELSIF v_vendor_account_id IS NOT NULL
    AND public.has_permission(auth.uid(), v_vendor_account_id, 'rate_cards.manage'::public.app_permissions) THEN
    v_has_permission := true;

  -- Allow if this is a partner rate card and the user is the partner
  ELSIF v_partner_relationship_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.partner_relationships pr
      WHERE pr.id = v_partner_relationship_id
      AND pr.partner_user_id = auth.uid()
      AND pr.status = 'active'
    ) INTO v_has_permission;

  -- FIXED: Allow if user is the vendor (check both team and personal accounts)
  ELSIF v_vendor_relationship_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1
      FROM public.vendor_relationships vr
      LEFT JOIN public.accounts_memberships am ON am.account_id = vr.vendor_account_id
      LEFT JOIN public.accounts a ON a.id = vr.vendor_account_id
      WHERE vr.id = v_vendor_relationship_id
      AND (
        -- Either user is a member of the vendor account (team accounts)
        am.user_id = auth.uid()
        OR
        -- Or user is the primary owner of the vendor account (personal accounts)
        a.primary_owner_user_id = auth.uid()
      )
    ) INTO v_has_permission;

  -- FIXED: Allow if user is assigned to this rate card via vendor_account_id (for LSP-assigned cards)
  ELSIF v_vendor_account_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.accounts a
      LEFT JOIN public.accounts_memberships am ON am.account_id = a.id
      WHERE a.id = v_vendor_account_id
      AND (
        am.user_id = auth.uid()
        OR
        a.primary_owner_user_id = auth.uid()
      )
    ) INTO v_has_permission;
  END IF;

  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to create versions of this rate card';
  END IF;

  -- Calculate new version number - find MAX across all versions in the family
  SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_new_version
  FROM public.rate_cards
  WHERE id = p_rate_card_id
     OR parent_rate_card_id = p_rate_card_id
     OR parent_rate_card_id = (
       SELECT parent_rate_card_id FROM public.rate_cards WHERE id = p_rate_card_id
     );

  -- Generate new ID for the version
  v_new_rate_card_id := gen_random_uuid();

  -- Generate new rate_card_id using the improved function
  v_new_version_id_text := public.generate_rate_card_version_id(v_new_version_id_text, v_new_version);

  -- Mark previous versions as not latest
  UPDATE public.rate_cards
  SET is_latest_version = false
  WHERE (parent_rate_card_id = p_rate_card_id OR id = p_rate_card_id)
  AND is_latest_version = true;

  -- Create new rate card as a copy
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
    approval_type,
    transit_time_days,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    charge_code_id,
    is_subcontractor_rate,
    source_subcontractor_id,
    source_rate_card_id,
    applied_markup_percentage,
    applied_markup_type,
    has_local_modifications,
    created_from_template_update,
    agreement_type,
    vendor_data,
    partner_relationship_id
  )
  SELECT
    v_new_rate_card_id,
    account_id,
    vendor_account_id,
    v_new_version_id_text,
    rate_card_name,
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    v_new_version,
    p_rate_card_id,
    p_reason,
    false, -- New versions start as inactive
    'draft', -- New versions start as draft
    auth.uid(),
    auth.uid(),
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    true, -- This is the latest version
    p_reason,
    vendor_name,
    approval_metadata,
    approval_type,
    transit_time_days,
    demurrage_origin_days,
    detention_origin_days,
    demurrage_destination_days,
    detention_destination_days,
    charge_code_id,
    is_subcontractor_rate,
    source_subcontractor_id,
    source_rate_card_id,
    applied_markup_percentage,
    applied_markup_type,
    has_local_modifications,
    created_from_template_update,
    agreement_type,
    vendor_data,
    partner_relationship_id
  FROM public.rate_cards
  WHERE id = p_rate_card_id;

  -- Copy lane pairs and store the mapping of old ID to new ID via original_lane_pair_id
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
    lane_valid_from,
    lane_valid_to,
    incoterms_id,
    lane_type,
    direct_or_transhipment,
    yearly_volume,
    supplier_code,
    forwarder_name,
    agreement_type,
    spot_reference,
    spot_notes,
    customer_account_id,
    original_lane_pair_id,
    created_by,
    updated_by
  )
  SELECT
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
    lane_valid_from,
    lane_valid_to,
    incoterms_id,
    lane_type,
    direct_or_transhipment,
    yearly_volume,
    supplier_code,
    forwarder_name,
    agreement_type,
    spot_reference,
    spot_notes,
    customer_account_id,
    id,  -- Store the OLD lane pair ID as original_lane_pair_id for mapping
    auth.uid(),
    auth.uid()
  FROM public.rate_card_lane_pairs
  WHERE rate_card_id = p_rate_card_id;

  -- Copy charges using original_lane_pair_id for unique 1:1 mapping
  INSERT INTO public.rate_card_charges (
    account_id,
    lane_pair_id,
    charge_code_id,
    charge_code,
    charge_description,
    charge_amount,
    charge_currency,
    uom,
    charge_segment,
    is_mandatory,
    minimum_charge,
    maximum_charge,
    unit_of_measurement_id,
    charge_template_id,
    template_version_id,
    template_snapshot,
    original_template_id,
    is_template_linked,
    apply_per_container,
    sort_order,
    is_active,
    origin_currency,
    destination_currency,
    ptp_currency,
    base_currency_amount,
    exchange_rate_to_base,
    created_by,
    updated_by
  )
  SELECT
    c.account_id,
    new_lp.id,  -- The new lane pair ID
    c.charge_code_id,
    c.charge_code,
    c.charge_description,
    c.charge_amount,
    c.charge_currency,
    c.uom,
    c.charge_segment,
    c.is_mandatory,
    c.minimum_charge,
    c.maximum_charge,
    c.unit_of_measurement_id,
    c.charge_template_id,
    c.template_version_id,
    c.template_snapshot,
    c.original_template_id,
    c.is_template_linked,
    c.apply_per_container,
    c.sort_order,
    c.is_active,
    c.origin_currency,
    c.destination_currency,
    c.ptp_currency,
    c.base_currency_amount,
    c.exchange_rate_to_base,
    auth.uid(),
    auth.uid()
  FROM public.rate_card_charges c
  -- Join to get the new lane pair by matching on original_lane_pair_id
  JOIN public.rate_card_lane_pairs new_lp
    ON new_lp.original_lane_pair_id = c.lane_pair_id
    AND new_lp.rate_card_id = v_new_rate_card_id;

  -- Return the new rate card ID
  v_result := jsonb_build_object(
    'new_rate_card_id', v_new_rate_card_id,
    'version_number', v_new_version,
    'rate_card_id', v_new_version_id_text
  );

  RETURN v_result;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(uuid, text) TO authenticated;

COMMENT ON FUNCTION public.create_rate_card_version IS 'Creates a new version of a rate card. Fixed to handle both team and personal vendor accounts.';
