-- Fix SECURITY DEFINER search_path issues causing "relation does not exist" errors
-- When using SET search_path TO '', all table references must be fully qualified

-- 1. Fix delete_rate_card_cascade function
CREATE OR REPLACE FUNCTION public.delete_rate_card_cascade(
  p_rate_card_id UUID,
  p_account_id UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lane_pair_count INTEGER;
  v_charge_count INTEGER;
  v_rate_card RECORD;
BEGIN
  -- Get rate card details
  SELECT * INTO v_rate_card
  FROM rate_cards
  WHERE id = p_rate_card_id;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found: %', p_rate_card_id;
  END IF;
  
  -- Check permissions based on rate card ownership
  IF v_rate_card.vendor_account_id IS NOT NULL THEN
    -- This is an LSP-assigned rate card
    IF p_account_id != v_rate_card.vendor_account_id THEN
      RAISE EXCEPTION 'Unauthorized: Cannot delete rate card assigned by another LSP';
    END IF;
  ELSE
    -- This is a regular rate card
    IF p_account_id != v_rate_card.account_id THEN
      RAISE EXCEPTION 'Unauthorized: Cannot delete rate card from another account';
    END IF;
  END IF;
  
  -- Delete in proper order to avoid FK violations
  -- 1. Delete charges first
  DELETE FROM rate_card_charges
  WHERE lane_pair_id IN (
    SELECT id FROM rate_card_lane_pairs WHERE rate_card_id = p_rate_card_id
  );
  
  GET DIAGNOSTICS v_charge_count = ROW_COUNT;
  
  -- 2. Delete lane pairs
  DELETE FROM rate_card_lane_pairs
  WHERE rate_card_id = p_rate_card_id;
  
  GET DIAGNOSTICS v_lane_pair_count = ROW_COUNT;
  
  -- 3. Delete the rate card itself
  DELETE FROM rate_cards
  WHERE id = p_rate_card_id;
  
  RAISE NOTICE 'Deleted rate card % with % lane pairs and % charges', 
    p_rate_card_id, v_lane_pair_count, v_charge_count;
END;
$$;

-- 2. Fix create_rate_card_version to use proper search_path
CREATE OR REPLACE FUNCTION public.create_rate_card_version(
  p_rate_card_id uuid, 
  p_reason text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_rate_card_id uuid;
  v_current_version integer;
  v_new_version integer;
  v_account_id uuid;
  v_vendor_account_id uuid;
  v_result jsonb;
  v_has_permission boolean := false;
  v_new_version_id_text text;
BEGIN
  -- Get current rate card details
  SELECT version_number, account_id, vendor_account_id, rate_card_id
  INTO v_current_version, v_account_id, v_vendor_account_id, v_new_version_id_text
  FROM rate_cards
  WHERE id = p_rate_card_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rate card not found';
  END IF;

  -- Check if user has permission
  IF has_permission(auth.uid(), v_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  ELSIF v_vendor_account_id IS NOT NULL 
    AND has_permission(auth.uid(), v_vendor_account_id, 'rate_cards.manage') THEN
    v_has_permission := true;
  END IF;

  IF NOT v_has_permission THEN
    RAISE EXCEPTION 'You do not have permission to create versions of this rate card';
  END IF;

  -- Calculate new version number
  v_new_version := v_current_version + 1;

  -- Generate new ID for the version
  v_new_rate_card_id := gen_random_uuid();
  
  -- Generate new rate_card_id using the improved function
  v_new_version_id_text := generate_rate_card_version_id(v_new_version_id_text, v_new_version);

  -- Mark previous versions as not latest
  UPDATE rate_cards
  SET is_latest_version = false
  WHERE (parent_rate_card_id = p_rate_card_id OR id = p_rate_card_id)
  AND is_latest_version = true;

  -- Create new rate card as a copy
  INSERT INTO rate_cards (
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
    vendor_data
  )
  SELECT 
    v_new_rate_card_id,
    account_id,
    vendor_account_id,
    v_new_version_id_text,
    rate_card_name || ' (Version ' || v_new_version || ')',
    carrier_id,
    transport_mode_id,
    base_currency,
    comments,
    v_new_version,
    COALESCE(parent_rate_card_id, id),
    p_reason,
    false,
    'draft',
    auth.uid(),
    auth.uid(),
    vendor_relationship_id,
    supplier_code,
    forwarder_name,
    effective_from,
    effective_to,
    true,
    p_reason,
    vendor_name,
    '{}'::jsonb,
    'submitted',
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
    false,
    false,
    agreement_type,
    vendor_data
  FROM rate_cards
  WHERE id = p_rate_card_id;

  -- Copy lane pairs
  WITH new_lane_pairs AS (
    INSERT INTO rate_card_lane_pairs (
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
      created_by,
      updated_by,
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
      incoterms_id,
      lane_type,
      customer_account_id,
      spot_reference,
      spot_notes,
      original_lane_pair_id
    )
    SELECT 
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
      auth.uid(),
      auth.uid(),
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
      lp.incoterms_id,
      lp.lane_type,
      lp.customer_account_id,
      lp.spot_reference,
      lp.spot_notes,
      lp.id
    FROM rate_card_lane_pairs lp
    WHERE lp.rate_card_id = p_rate_card_id
    RETURNING id, original_lane_pair_id
  )
  -- Copy charges
  INSERT INTO rate_card_charges (
    account_id,
    lane_pair_id,
    charge_code_id,
    charge_code,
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
    uom,
    charge_description,
    charge_template_id,
    is_template_linked,
    template_snapshot
  )
  SELECT 
    rcc.account_id,
    nlp.id,
    rcc.charge_code_id,
    rcc.charge_code,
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
    auth.uid(),
    auth.uid(),
    rcc.origin_currency,
    rcc.ptp_currency,
    rcc.destination_currency,
    rcc.uom,
    rcc.charge_description,
    rcc.charge_template_id,
    rcc.is_template_linked,
    rcc.template_snapshot
  FROM rate_card_charges rcc
  INNER JOIN new_lane_pairs nlp ON nlp.original_lane_pair_id = rcc.lane_pair_id;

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

-- 3. Fix submit_rate_card_for_approval function
CREATE OR REPLACE FUNCTION public.submit_rate_card_for_approval(
    p_rate_card_id UUID,
    p_approvers JSONB DEFAULT '[]'::jsonb
) 
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rate_card RECORD;
    v_result JSONB;
    v_approval_id UUID;
    v_has_permission BOOLEAN;
    v_approver JSONB;
BEGIN
    -- Check if rate card exists
    SELECT * INTO v_rate_card
    FROM rate_cards
    WHERE id = p_rate_card_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card not found'
        );
    END IF;
    
    -- Check if rate card is in draft status
    IF v_rate_card.approval_status != 'draft' THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card must be in draft status to submit for approval'
        );
    END IF;
    
    -- Check permissions
    v_has_permission := has_permission(auth.uid(), v_rate_card.account_id, 'rate_cards.manage');
    
    -- Also check vendor account if applicable
    IF NOT v_has_permission AND v_rate_card.vendor_account_id IS NOT NULL THEN
        v_has_permission := has_permission(auth.uid(), v_rate_card.vendor_account_id, 'rate_cards.manage');
    END IF;
    
    IF NOT v_has_permission THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'You do not have permission to submit this rate card for approval'
        );
    END IF;
    
    -- Update rate card status
    UPDATE rate_cards
    SET 
        approval_status = 'pending_approval',
        submitted_at = now(),
        updated_by = auth.uid()
    WHERE id = p_rate_card_id;
    
    -- Create approval records if approvers provided
    IF jsonb_array_length(p_approvers) > 0 THEN
        FOR v_approver IN SELECT * FROM jsonb_array_elements(p_approvers)
        LOOP
            INSERT INTO rate_card_approvals (
                rate_card_id,
                approver_email,
                approver_name,
                approval_role,
                approval_sequence,
                is_final_approver,
                approval_status,
                created_by
            ) VALUES (
                p_rate_card_id,
                v_approver->>'email',
                v_approver->>'name',
                v_approver->>'role',
                (v_approver->>'sequence')::integer,
                (v_approver->>'is_final')::boolean,
                'pending',
                auth.uid()
            );
        END LOOP;
    END IF;
    
    v_result := jsonb_build_object(
        'success', true,
        'message', 'Rate card submitted for approval successfully',
        'rate_card_id', p_rate_card_id
    );
    
    RETURN v_result;
EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', SQLERRM
        );
END;
$$;

-- 4. Re-add the missing charge code 9999
INSERT INTO public.charge_codes (
    charge_code,
    charge_name,
    description,
    segment,
    category
)
VALUES (
    9999,
    'Miscellaneous Charges',
    'Miscellaneous Charges',
    'MGMT',
    'Other'
)
ON CONFLICT (charge_code) DO NOTHING;

-- 5. Fix the charge uniqueness validation to allow same charge code with different UOM
CREATE OR REPLACE FUNCTION public.validate_charge_code_uniqueness_v2()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_existing_count INTEGER;
BEGIN
    -- Check if this exact combination already exists
    SELECT COUNT(*)
    INTO v_existing_count
    FROM rate_card_charges rcc
    WHERE rcc.lane_pair_id = NEW.lane_pair_id
    AND rcc.charge_code_id = NEW.charge_code_id
    AND rcc.id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
    AND (
        -- Only consider it a duplicate if UOM is also the same
        (rcc.uom = NEW.uom) OR 
        (rcc.uom IS NULL AND NEW.uom IS NULL)
    );
    
    IF v_existing_count > 0 THEN
        RAISE EXCEPTION 'Charge code already exists for this lane pair with the same UOM. Please use a different charge code or UOM.';
    END IF;
    
    RETURN NEW;
END;
$$;

-- 6. Update the comprehensive migration functions to use proper search_path
-- Fix apply_template_to_draft_rate_card
CREATE OR REPLACE FUNCTION public.apply_template_to_draft_rate_card(
    p_rate_card_id UUID,
    p_template_id UUID,
    p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_result JSONB;
    v_updated_count INTEGER := 0;
    v_inserted_count INTEGER := 0;
    v_rate_card RECORD;
    v_template RECORD;
BEGIN
    -- Verify rate card exists and is draft
    SELECT * INTO v_rate_card
    FROM rate_cards
    WHERE id = p_rate_card_id
    AND approval_status = 'draft';
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card not found or not in draft status'
        );
    END IF;
    
    -- Get template details
    SELECT 
        id,
        template_code,
        name,
        charge_code,
        charge_code_id,
        amount,
        currency,
        charge_segment,
        uom,
        transport_mode,
        container_type_id,
        container_size_id,
        lsp_account_id
    INTO v_template
    FROM charge_templates
    WHERE id = p_template_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Template not found'
        );
    END IF;
    
    -- Update existing charges that match the template
    UPDATE rate_card_charges rcc
    SET 
        charge_amount = v_template.amount,
        charge_currency = v_template.currency,
        charge_code = v_template.charge_code,
        charge_segment = v_template.charge_segment,
        uom = v_template.uom,
        charge_template_id = v_template.id,
        is_template_linked = true,
        updated_by = p_user_id,
        updated_at = NOW()
    FROM rate_card_lane_pairs rclp
    WHERE rcc.lane_pair_id = rclp.id
    AND rclp.rate_card_id = p_rate_card_id
    AND (
        (rcc.charge_code = v_template.charge_code AND v_template.charge_code IS NOT NULL)
        OR 
        (rcc.charge_code_id = v_template.charge_code_id AND v_template.charge_code_id IS NOT NULL)
    )
    AND (
        v_template.transport_mode IS NULL 
        OR rclp.transport_mode_id IS NULL
        OR EXISTS (
            SELECT 1 FROM transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode
        )
    )
    AND (
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (
            (v_template.container_type_id IS NULL OR rclp.container_type_id = v_template.container_type_id)
            AND 
            (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id)
        )
    );
    
    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    
    -- Insert template charges that don't exist yet
    INSERT INTO rate_card_charges (
        lane_pair_id,
        charge_code_id,
        charge_code,
        charge_amount,
        charge_currency,
        charge_segment,
        uom,
        charge_template_id,
        is_template_linked,
        account_id,
        created_by,
        updated_by
    )
    SELECT 
        rclp.id,
        v_template.charge_code_id,
        v_template.charge_code,
        v_template.amount,
        v_template.currency,
        v_template.charge_segment,
        v_template.uom,
        v_template.id,
        true,
        rclp.account_id,
        p_user_id,
        p_user_id
    FROM rate_card_lane_pairs rclp
    WHERE rclp.rate_card_id = p_rate_card_id
    AND (
        v_template.transport_mode IS NULL 
        OR rclp.transport_mode_id IS NULL
        OR EXISTS (
            SELECT 1 FROM transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode
        )
    )
    AND (
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (
            (v_template.container_type_id IS NULL OR rclp.container_type_id = v_template.container_type_id)
            AND 
            (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id)
        )
    )
    AND NOT EXISTS (
        SELECT 1 FROM rate_card_charges rcc
        WHERE rcc.lane_pair_id = rclp.id
        AND (
            (rcc.charge_code = v_template.charge_code AND v_template.charge_code IS NOT NULL)
            OR 
            (rcc.charge_code_id = v_template.charge_code_id AND v_template.charge_code_id IS NOT NULL)
        )
        AND (
            (rcc.uom = v_template.uom) OR 
            (rcc.uom IS NULL AND v_template.uom IS NULL)
        )
    );
    
    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
    
    v_result := jsonb_build_object(
        'success', true,
        'updated_charges', v_updated_count,
        'inserted_charges', v_inserted_count,
        'rate_card_id', p_rate_card_id,
        'template_name', v_template.name
    );
    
    RETURN v_result;
END;
$$;

-- 7. Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.delete_rate_card_cascade(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_rate_card_version(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.submit_rate_card_for_approval(UUID, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_charge_code_uniqueness_v2() TO authenticated;

-- 8. Add helpful comments
COMMENT ON FUNCTION public.delete_rate_card_cascade IS 'Deletes a rate card and all its associated data with proper permission checks';
COMMENT ON FUNCTION public.create_rate_card_version IS 'Creates a new version of a rate card with improved ID generation';
COMMENT ON FUNCTION public.submit_rate_card_for_approval IS 'Submits a rate card for approval with proper permission checks';
COMMENT ON FUNCTION public.validate_charge_code_uniqueness_v2 IS 'Validates charge code uniqueness allowing different UOM for same charge code';