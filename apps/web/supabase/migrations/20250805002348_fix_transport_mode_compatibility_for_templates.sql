-- Fix transport mode compatibility for charge templates
-- The issue is that lane pairs with NULL transport_mode_id are not being updated
-- because the transport mode compatibility check fails

-- 1. Fix apply_template_to_draft_rate_card function to handle NULL transport_mode_id
DROP FUNCTION IF EXISTS public.apply_template_to_draft_rate_card(UUID, UUID, UUID);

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
    v_template_snapshot JSONB;
    v_transport_mode_id UUID;
BEGIN
    -- Verify rate card exists and is draft
    SELECT * INTO v_rate_card
    FROM public.rate_cards
    WHERE id = p_rate_card_id
    AND approval_status = 'draft';
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card not found or not in draft status'
        );
    END IF;
    
    -- Get template details with charge name
    SELECT 
        ct.id,
        ct.template_code,
        ct.name,
        ct.charge_code,
        ct.charge_code_id,
        ct.amount,
        ct.currency,
        ct.charge_segment,
        ct.uom,
        ct.transport_mode,
        ct.container_type_id,
        ct.container_size_id,
        ct.lsp_account_id,
        cc.charge_name
    INTO v_template
    FROM public.charge_templates ct
    LEFT JOIN public.charge_codes cc ON ct.charge_code_id = cc.id
    WHERE ct.id = p_template_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Template not found'
        );
    END IF;
    
    -- Get transport mode ID if template has transport mode
    IF v_template.transport_mode IS NOT NULL THEN
        SELECT id INTO v_transport_mode_id
        FROM public.transport_modes
        WHERE transport_mode = v_template.transport_mode;
    END IF;
    
    -- Create template snapshot
    v_template_snapshot := jsonb_build_object(
        'template_id', v_template.id,
        'template_code', v_template.template_code,
        'name', v_template.name,
        'transport_mode', v_template.transport_mode,
        'container_size_id', v_template.container_size_id,
        'container_type_id', v_template.container_type_id,
        'charge_code', v_template.charge_code,
        'charge_code_id', v_template.charge_code_id,
        'charge_segment', v_template.charge_segment,
        'uom', v_template.uom,
        'description', v_template.name,
        'currency', v_template.currency,
        'amount', v_template.amount,
        'created_at', NOW(),
        'updated_at', NOW()
    );
    
    -- First, update lane pairs to set transport_mode_id if it's NULL and template has transport mode
    IF v_transport_mode_id IS NOT NULL THEN
        UPDATE public.rate_card_lane_pairs
        SET 
            transport_mode_id = v_transport_mode_id,
            updated_at = NOW(),
            updated_by = p_user_id
        WHERE rate_card_id = p_rate_card_id
        AND transport_mode_id IS NULL;
    END IF;
    
    -- Update existing charges that match the template's charge code
    UPDATE public.rate_card_charges rcc
    SET 
        charge_amount = v_template.amount,
        charge_currency = v_template.currency,
        charge_code = v_template.charge_code,
        charge_segment = v_template.charge_segment,
        uom = v_template.uom,
        charge_template_id = v_template.id,
        is_template_linked = true,
        template_snapshot = v_template_snapshot,
        charge_description = v_template.name,
        updated_by = p_user_id,
        updated_at = NOW()
    FROM public.rate_card_lane_pairs rclp
    WHERE rcc.lane_pair_id = rclp.id
    AND rclp.rate_card_id = p_rate_card_id
    AND rcc.charge_code = v_template.charge_code
    AND (
        -- Check transport mode compatibility - FIXED: handle NULL transport_mode_id
        v_template.transport_mode IS NULL 
        OR rclp.transport_mode_id IS NULL  -- Allow NULL transport_mode_id
        OR EXISTS (
            SELECT 1 FROM public.transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode
        )
    )
    AND (
        -- Check container compatibility
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (rclp.container_type_id = v_template.container_type_id 
            AND (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id))
    );
    
    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    
    -- Insert new charges for lane pairs that don't have this charge code yet
    INSERT INTO public.rate_card_charges (
        account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency,
        unit_of_measurement_id, charge_segment, exchange_rate_to_base,
        base_currency_amount, minimum_charge, maximum_charge, apply_per_container,
        is_active, is_mandatory, sort_order, created_at, updated_at, created_by,
        updated_by, origin_currency, ptp_currency, destination_currency, uom,
        charge_description, charge_template_id, is_template_linked, template_snapshot,
        charge_code
    )
    SELECT 
        rclp.account_id, rclp.id, v_template.charge_code_id, v_template.amount, v_template.currency,
        NULL, v_template.charge_segment, NULL, v_template.amount, NULL, NULL, true,
        true, true, 1, NOW(), NOW(), p_user_id, p_user_id,
        v_template.currency, v_template.currency, v_template.currency, v_template.uom,
        v_template.name, v_template.id, true, v_template_snapshot,
        v_template.charge_code
    FROM public.rate_card_lane_pairs rclp
    WHERE rclp.rate_card_id = p_rate_card_id
    AND NOT EXISTS (
        SELECT 1 FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = rclp.id
        AND rcc.charge_code = v_template.charge_code
    )
    AND (
        -- Check transport mode compatibility - FIXED: handle NULL transport_mode_id
        v_template.transport_mode IS NULL 
        OR rclp.transport_mode_id IS NULL  -- Allow NULL transport_mode_id
        OR EXISTS (
            SELECT 1 FROM public.transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode
        )
    )
    AND (
        -- Check container compatibility
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (rclp.container_type_id = v_template.container_type_id 
            AND (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id))
    );
    
    GET DIAGNOSTICS v_inserted_count = ROW_COUNT;
    
    RETURN jsonb_build_object(
        'success', true,
        'updated_count', v_updated_count,
        'inserted_count', v_inserted_count,
        'total_affected', v_updated_count + v_inserted_count,
        'transport_mode_id_set', v_transport_mode_id
    );
    
EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', SQLERRM,
            'updated_count', 0,
            'inserted_count', 0
        );
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) IS 'Applies a charge template to a draft rate card, updating existing charges and adding new ones with proper template linking and transport mode handling';

-- 2. Fix create_rate_card_version_from_template_update function to handle NULL transport_mode_id
-- Drop both function signatures to avoid conflicts
DROP FUNCTION IF EXISTS public.create_rate_card_version_from_template_update(UUID, UUID);
DROP FUNCTION IF EXISTS public.create_rate_card_version_from_template_update(UUID, UUID, UUID, TEXT);

CREATE OR REPLACE FUNCTION public.create_rate_card_version_from_template_update(
    p_template_id UUID,
    p_rate_card_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_template RECORD;
    v_rate_card RECORD;
    v_new_version_id TEXT;
    v_new_rate_card_id UUID;
    v_template_snapshot JSONB;
    v_updated_count INTEGER := 0;
    v_versions_created INTEGER := 0;
    v_transport_mode_id UUID;
BEGIN
    -- Get template details
    SELECT 
        ct.id,
        ct.template_code,
        ct.name,
        ct.charge_code,
        ct.charge_code_id,
        ct.amount,
        ct.currency,
        ct.charge_segment,
        ct.uom,
        ct.transport_mode,
        ct.container_type_id,
        ct.container_size_id,
        ct.lsp_account_id,
        cc.charge_name
    INTO v_template 
    FROM public.charge_templates ct
    LEFT JOIN public.charge_codes cc ON ct.charge_code_id = cc.id
    WHERE ct.id = p_template_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Template not found: %', p_template_id;
    END IF;
    
    -- Get rate card details
    SELECT * INTO v_rate_card 
    FROM public.rate_cards 
    WHERE id = p_rate_card_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Rate card not found: %', p_rate_card_id;
    END IF;
    
    -- Get transport mode ID if template has transport mode
    IF v_template.transport_mode IS NOT NULL THEN
        SELECT id INTO v_transport_mode_id
        FROM public.transport_modes
        WHERE transport_mode = v_template.transport_mode;
    END IF;
    
    -- Create template snapshot with correct column names
    v_template_snapshot := jsonb_build_object(
        'template_id', v_template.id,
        'template_code', v_template.template_code,
        'name', v_template.name,
        'transport_mode', v_template.transport_mode,
        'container_size_id', v_template.container_size_id,
        'container_type_id', v_template.container_type_id,
        'charge_code', v_template.charge_code,
        'charge_code_id', v_template.charge_code_id,
        'charge_segment', v_template.charge_segment,
        'uom', v_template.uom,
        'description', v_template.name,
        'currency', v_template.currency,
        'amount', v_template.amount,
        'created_at', NOW(),
        'updated_at', NOW()
    );
    
    -- If rate card is approved, create a new version
    IF v_rate_card.approval_status = 'approved' THEN
        -- Generate new version ID
        v_new_version_id := public.generate_rate_card_version_id(v_rate_card.rate_card_id, v_rate_card.version_number + 1);
        
        -- Create new version with only existing columns
        INSERT INTO public.rate_cards (
            id, account_id, vendor_account_id, rate_card_id, rate_card_name,
            supplier_code, forwarder_name, effective_from, effective_to,
            is_active, base_currency, vendor_relationship_id, approval_status,
            version_number, parent_rate_card_id, version_reason,
            transport_mode_id, vendor_name, approval_metadata, approval_type,
            is_latest_version, version_notes, created_at, created_by, updated_by,
            carrier_id, comments, vendor_data, is_subcontractor_rate,
            source_subcontractor_id, source_rate_card_id, applied_markup_percentage,
            applied_markup_type, has_local_modifications, created_from_template_update
        )
        SELECT 
            gen_random_uuid(), account_id, vendor_account_id, v_new_version_id, rate_card_name,
            supplier_code, forwarder_name, effective_from, effective_to,
            false, base_currency, vendor_relationship_id, 'draft',
            version_number + 1, id, 'Template update applied',
            transport_mode_id, vendor_name, approval_metadata, 'submitted',
            true, 'Version created from template update', NOW(), created_by, updated_by,
            carrier_id, comments, vendor_data, is_subcontractor_rate,
            source_subcontractor_id, source_rate_card_id, applied_markup_percentage,
            applied_markup_type, has_local_modifications, true
        FROM public.rate_cards 
        WHERE id = p_rate_card_id
        RETURNING id INTO v_new_rate_card_id;
        
        -- Copy lane pairs to the new rate card with transport mode inheritance
        INSERT INTO public.rate_card_lane_pairs (
            account_id, rate_card_id, service_scope, origin_location_code,
            port_of_loading_code, port_of_discharge_code, delivery_location_code,
            carrier_id, service_type_id, transport_mode_id, container_type_id,
            container_size_id, effective_from, effective_to, transit_time_days,
            cutoff_time, frequency, demurrage_origin_days, detention_origin_days,
            demurrage_destination_days, detention_destination_days, is_active,
            notes, created_at, updated_at, created_by, updated_by, incoterms_id,
            supplier_code, forwarder_name, agreement_type, yearly_volume,
            direct_or_transhipment, lane_valid_from, lane_valid_to, lane_type,
            customer_account_id, spot_reference, spot_notes, original_lane_pair_id
        )
        SELECT 
            account_id, v_new_rate_card_id, service_scope, origin_location_code,
            port_of_loading_code, port_of_discharge_code, delivery_location_code,
            carrier_id, service_type_id, 
            COALESCE(transport_mode_id, v_transport_mode_id, v_rate_card.transport_mode_id) as transport_mode_id,  -- Inherit from template, then rate card
            container_type_id, container_size_id, effective_from, effective_to, transit_time_days,
            cutoff_time, frequency, demurrage_origin_days, detention_origin_days,
            demurrage_destination_days, detention_destination_days, is_active,
            notes, created_at, updated_at, created_by, updated_by, incoterms_id,
            supplier_code, forwarder_name, agreement_type, yearly_volume,
            direct_or_transhipment, lane_valid_from, lane_valid_to, lane_type,
            customer_account_id, spot_reference, spot_notes, id
        FROM public.rate_card_lane_pairs 
        WHERE rate_card_id = p_rate_card_id;
        
        -- Copy ALL existing charges from original rate card to new version with ALL metadata preserved
        INSERT INTO public.rate_card_charges (
            account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency,
            unit_of_measurement_id, charge_segment, exchange_rate_to_base,
            base_currency_amount, minimum_charge, maximum_charge, apply_per_container,
            is_active, is_mandatory, sort_order, created_at, updated_at, created_by,
            updated_by, origin_currency, ptp_currency, destination_currency, uom,
            charge_description, charge_template_id, is_template_linked, template_snapshot,
            charge_code
        )
        SELECT 
            rcc.account_id, new_lp.id, rcc.charge_code_id, rcc.charge_amount, rcc.charge_currency,
            rcc.unit_of_measurement_id, rcc.charge_segment, rcc.exchange_rate_to_base,
            rcc.base_currency_amount, rcc.minimum_charge, rcc.maximum_charge, rcc.apply_per_container,
            rcc.is_active, rcc.is_mandatory, rcc.sort_order, rcc.created_at, rcc.updated_at, rcc.created_by,
            rcc.updated_by, rcc.origin_currency, rcc.ptp_currency, rcc.destination_currency, rcc.uom,
            rcc.charge_description, rcc.charge_template_id, rcc.is_template_linked, rcc.template_snapshot,
            rcc.charge_code
        FROM public.rate_card_charges rcc
        JOIN public.rate_card_lane_pairs old_lp ON old_lp.id = rcc.lane_pair_id
        JOIN public.rate_card_lane_pairs new_lp ON new_lp.original_lane_pair_id = old_lp.id
        WHERE old_lp.rate_card_id = p_rate_card_id
        AND new_lp.rate_card_id = v_new_rate_card_id;
        
        -- First, update existing charges that match the template's charge code
        UPDATE public.rate_card_charges rcc
        SET 
            charge_amount = v_template.amount,
            charge_currency = v_template.currency,
            charge_code = v_template.charge_code,
            charge_segment = v_template.charge_segment,
            uom = v_template.uom,
            charge_template_id = v_template.id,
            is_template_linked = true,
            template_snapshot = v_template_snapshot,
            charge_description = v_template.name,
            updated_at = NOW(),
            updated_by = (SELECT auth.uid())
        FROM public.rate_card_lane_pairs lp
        WHERE rcc.lane_pair_id = lp.id
        AND lp.rate_card_id = v_new_rate_card_id
        AND rcc.charge_code = v_template.charge_code
        AND lp.transport_mode_id = (
            SELECT id FROM public.transport_modes 
            WHERE transport_mode = v_template.transport_mode
        )
        AND (v_template.container_type_id IS NULL OR lp.container_type_id = v_template.container_type_id)
        AND (v_template.container_size_id IS NULL OR lp.container_size_id = v_template.container_size_id);
        
        -- Then, add template charge to lane pairs that don't have this charge code yet
        INSERT INTO public.rate_card_charges (
            account_id, lane_pair_id, charge_code_id, charge_amount, charge_currency,
            unit_of_measurement_id, charge_segment, exchange_rate_to_base,
            base_currency_amount, minimum_charge, maximum_charge, apply_per_container,
            is_active, is_mandatory, sort_order, created_at, updated_at, created_by,
            updated_by, origin_currency, ptp_currency, destination_currency, uom,
            charge_description, charge_template_id, is_template_linked, template_snapshot,
            charge_code
        )
        SELECT 
            lp.account_id, lp.id, v_template.charge_code_id, v_template.amount, v_template.currency,
            NULL, v_template.charge_segment, NULL, v_template.amount, NULL, NULL, true,
            true, true, 1, NOW(), NOW(), (SELECT auth.uid()), (SELECT auth.uid()),
            v_template.currency, v_template.currency, v_template.currency, v_template.uom,
            v_template.name, v_template.id, true, v_template_snapshot,
            v_template.charge_code
        FROM public.rate_card_lane_pairs lp
        WHERE lp.rate_card_id = v_new_rate_card_id
        AND NOT EXISTS (
            SELECT 1 FROM public.rate_card_charges rcc 
            WHERE rcc.lane_pair_id = lp.id 
            AND rcc.charge_code = v_template.charge_code
        )
        AND lp.transport_mode_id = (
            SELECT id FROM public.transport_modes 
            WHERE transport_mode = v_template.transport_mode
        )
        AND (v_template.container_type_id IS NULL OR lp.container_type_id = v_template.container_type_id)
        AND (v_template.container_size_id IS NULL OR lp.container_size_id = v_template.container_size_id);
        
        v_versions_created := 1;
        
        -- Update original rate card to not be latest
        UPDATE public.rate_cards 
        SET is_latest_version = false 
        WHERE id = p_rate_card_id;
        
    ELSE
        -- Update existing draft rate card charges
        UPDATE public.rate_card_charges rcc
        SET 
            charge_code_id = v_template.charge_code_id,
            charge_amount = v_template.amount,
            charge_currency = v_template.currency,
            charge_segment = v_template.charge_segment,
            uom = v_template.uom,
            charge_description = v_template.name,
            charge_template_id = v_template.id,
            is_template_linked = true,
            template_snapshot = v_template_snapshot,
            charge_code = v_template.charge_code,
            updated_at = NOW(),
            updated_by = (SELECT auth.uid())
        FROM public.rate_card_lane_pairs rclp
        WHERE rcc.lane_pair_id = rclp.id
        AND rclp.rate_card_id = p_rate_card_id
        AND rclp.transport_mode_id = (
            SELECT id FROM public.transport_modes 
            WHERE transport_mode = v_template.transport_mode
        )
        AND (v_template.container_type_id IS NULL OR rclp.container_type_id = v_template.container_type_id)
        AND (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id);
        
        GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    END IF;
    
    RETURN jsonb_build_object(
        'success', true,
        'draftUpdatedCount', v_updated_count,
        'versionsCreatedCount', v_versions_created,
        'template_snapshot', v_template_snapshot
    );
    
EXCEPTION
    WHEN OTHERS THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', SQLERRM,
            'draftUpdatedCount', 0,
            'versionsCreatedCount', 0
        );
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.create_rate_card_version_from_template_update(UUID, UUID) TO authenticated, service_role;

-- Add comment
COMMENT ON FUNCTION public.create_rate_card_version_from_template_update(UUID, UUID) IS 'Creates a new rate card version from template update with proper template linking and transport mode handling';
