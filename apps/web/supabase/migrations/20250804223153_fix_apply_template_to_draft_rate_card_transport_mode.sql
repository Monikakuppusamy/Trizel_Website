-- Fix the apply_template_to_draft_rate_card function
-- The function was trying to access tm.mode_name which doesn't exist
-- It should be tm.transport_mode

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
    
    -- Update existing charges that match the template's charge code
    UPDATE public.rate_card_charges rcc
    SET 
        charge_amount = v_template.amount,
        charge_currency = v_template.currency,
        charge_code = v_template.charge_code,
        charge_name = v_template.charge_name,
        charge_segment = v_template.charge_segment,
        uom = v_template.uom,
        charge_template_id = v_template.id,
        is_template_linked = true,
        updated_by = p_user_id,
        updated_at = NOW()
    FROM public.rate_card_lane_pairs rclp
    WHERE rcc.lane_pair_id = rclp.id
    AND rclp.rate_card_id = p_rate_card_id
    AND rcc.charge_code = v_template.charge_code
    AND (
        -- Check transport mode compatibility - FIXED: use transport_mode instead of mode_name
        v_template.transport_mode IS NULL 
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
        charge_code, charge_name
    )
    SELECT 
        rclp.account_id, rclp.id, v_template.charge_code_id, v_template.amount, v_template.currency,
        NULL, v_template.charge_segment, NULL, v_template.amount, NULL, NULL, true,
        true, true, 1, NOW(), NOW(), p_user_id, p_user_id,
        v_template.currency, v_template.currency, v_template.currency, v_template.uom,
        v_template.name, v_template.id, true,
        jsonb_build_object(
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
        ),
        v_template.charge_code, v_template.charge_name
    FROM public.rate_card_lane_pairs rclp
    WHERE rclp.rate_card_id = p_rate_card_id
    AND NOT EXISTS (
        SELECT 1 FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = rclp.id
        AND rcc.charge_code = v_template.charge_code
    )
    AND (
        -- Check transport mode compatibility - FIXED: use transport_mode instead of mode_name
        v_template.transport_mode IS NULL 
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
        'total_affected', v_updated_count + v_inserted_count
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

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) IS 'Applies a charge template to a draft rate card, updating existing charges and adding new ones with proper charge names';
