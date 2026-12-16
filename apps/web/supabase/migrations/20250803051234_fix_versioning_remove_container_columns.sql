-- Fix the versioning function by removing references to non-existent container columns in rate_card_charges

DROP FUNCTION IF EXISTS public.create_rate_card_version_from_template_update(UUID, UUID, UUID, TEXT);

CREATE OR REPLACE FUNCTION public.create_rate_card_version_from_template_update(
    p_rate_card_id UUID,
    p_template_id UUID,
    p_user_id UUID,
    p_update_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_new_version_id UUID;
    v_rate_card RECORD;
    v_new_version_number INTEGER;
    v_template RECORD;
BEGIN
    -- Get the original rate card
    SELECT * INTO v_rate_card
    FROM public.rate_cards
    WHERE id = p_rate_card_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Rate card not found: %', p_rate_card_id;
    END IF;
    
    -- Get template info for version notes
    SELECT * INTO v_template
    FROM public.charge_templates
    WHERE id = p_template_id;
    
    -- Get the next version number
    SELECT COALESCE(MAX(version_number), 0) + 1 INTO v_new_version_number
    FROM public.rate_cards
    WHERE parent_rate_card_id = p_rate_card_id OR id = p_rate_card_id;
    
    -- Mark previous versions as not latest
    UPDATE public.rate_cards
    SET is_latest_version = false
    WHERE (parent_rate_card_id = p_rate_card_id OR id = p_rate_card_id)
    AND is_latest_version = true;
    
    -- Create the new version (only copying columns that exist)
    INSERT INTO public.rate_cards (
        rate_card_id,
        rate_card_name,
        parent_rate_card_id,
        version_number,
        is_latest_version,
        version_notes,
        approval_status,
        account_id,
        vendor_account_id,
        vendor_relationship_id,
        transport_mode_id,
        agreement_type,
        base_currency,
        effective_from,
        effective_to,
        comments,
        created_by,
        updated_by,
        has_local_modifications,
        -- Copy all other fields that exist
        supplier_code,
        forwarder_name,
        vendor_name,
        vendor_data,
        transit_time_days,
        demurrage_origin_days,
        detention_origin_days,
        demurrage_destination_days,
        detention_destination_days,
        carrier_id,
        charge_code_id,
        -- Additional fields from rate_cards
        approval_metadata,
        approval_type,
        is_subcontractor_rate,
        source_subcontractor_id,
        source_rate_card_id,
        applied_markup_percentage,
        applied_markup_type
    )
    SELECT
        rate_card_id || '-V' || v_new_version_number, -- Generate new rate_card_id
        rate_card_name,
        p_rate_card_id, -- Set parent to original rate card
        v_new_version_number,
        true, -- This is the latest version
        COALESCE(p_update_notes, 'Auto-generated version from charge template update: ' || v_template.name),
        'draft', -- New version starts as draft
        account_id,
        vendor_account_id,
        vendor_relationship_id,
        transport_mode_id,
        agreement_type,
        base_currency,
        effective_from,
        effective_to,
        comments,
        p_user_id,
        p_user_id,
        false, -- New version starts without local modifications
        -- Copy all other fields
        supplier_code,
        forwarder_name,
        vendor_name,
        vendor_data,
        transit_time_days,
        demurrage_origin_days,
        detention_origin_days,
        demurrage_destination_days,
        detention_destination_days,
        carrier_id,
        charge_code_id,
        -- Additional fields
        approval_metadata,
        approval_type,
        is_subcontractor_rate,
        source_subcontractor_id,
        source_rate_card_id,
        applied_markup_percentage,
        applied_markup_type
    FROM public.rate_cards
    WHERE id = p_rate_card_id
    RETURNING id INTO v_new_version_id;
    
    -- Copy lane pairs with correct column names and proper matching
    WITH copied_lane_pairs AS (
        INSERT INTO public.rate_card_lane_pairs (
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
            account_id,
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
            spot_notes,
            original_lane_pair_id
        )
        SELECT
            v_new_version_id,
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
            account_id,
            p_user_id,
            p_user_id,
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
            spot_notes,
            id -- Reference to original lane pair
        FROM public.rate_card_lane_pairs
        WHERE rate_card_id = p_rate_card_id
        RETURNING id, rate_card_id, original_lane_pair_id
    )
    -- Copy charges with updated template values, matching by original lane pair ID
    -- Note: container_type_id and container_size_id are NOT in rate_card_charges table
    INSERT INTO public.rate_card_charges (
        lane_pair_id,
        charge_code_id,
        charge_amount,
        charge_currency,
        charge_segment,
        uom,
        is_active,
        charge_template_id,
        is_template_linked,
        account_id,
        created_by,
        updated_by,
        -- Include all other charge fields that actually exist
        unit_of_measurement_id,
        exchange_rate_to_base,
        base_currency_amount,
        minimum_charge,
        maximum_charge,
        apply_per_container,
        is_mandatory,
        sort_order,
        origin_currency,
        ptp_currency,
        destination_currency,
        charge_description,
        template_snapshot,
        charge_code
    )
    SELECT
        clp.id as lane_pair_id, -- New lane pair ID
        c.charge_code_id,
        CASE 
            WHEN c.charge_template_id = p_template_id AND c.is_template_linked = true 
            THEN ct.amount 
            ELSE c.charge_amount 
        END,
        COALESCE(ct.currency, c.charge_currency),
        c.charge_segment,
        c.uom,
        c.is_active,
        c.charge_template_id,
        c.is_template_linked,
        c.account_id,
        p_user_id,
        p_user_id,
        -- Copy all other charge fields
        c.unit_of_measurement_id,
        c.exchange_rate_to_base,
        c.base_currency_amount,
        c.minimum_charge,
        c.maximum_charge,
        c.apply_per_container,
        c.is_mandatory,
        c.sort_order,
        c.origin_currency,
        c.ptp_currency,
        c.destination_currency,
        c.charge_description,
        c.template_snapshot,
        c.charge_code
    FROM public.rate_card_charges c
    INNER JOIN public.rate_card_lane_pairs olp ON olp.id = c.lane_pair_id
    INNER JOIN copied_lane_pairs clp ON clp.original_lane_pair_id = olp.id
    LEFT JOIN public.charge_templates ct ON ct.id = c.charge_template_id
    WHERE olp.rate_card_id = p_rate_card_id;
    
    RETURN v_new_version_id;
END;
$$;

-- Grant execute permission again on the recreated function
GRANT EXECUTE ON FUNCTION public.create_rate_card_version_from_template_update(UUID, UUID, UUID, TEXT) TO authenticated;