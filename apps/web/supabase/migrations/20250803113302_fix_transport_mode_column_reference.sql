-- Fix transport_mode column reference in functions
-- The transport_modes table has 'transport_mode' column, not 'mode_name'

-- 1. Fix the apply_template_to_draft_rate_card function
CREATE OR REPLACE FUNCTION public.apply_template_to_draft_rate_card(
    p_rate_card_id UUID,
    p_template_id UUID,
    p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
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
    FROM public.charge_templates
    WHERE id = p_template_id;
    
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
        -- Check transport mode compatibility
        v_template.transport_mode IS NULL 
        OR EXISTS (
            SELECT 1 FROM public.transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode -- Fixed: was tm.mode_name
        )
    )
    AND (
        -- Check container compatibility
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (rclp.container_type_id = v_template.container_type_id 
            AND (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id))
    );
    
    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    
    -- Insert template charges that don't exist yet
    INSERT INTO public.rate_card_charges (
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
    FROM public.rate_card_lane_pairs rclp
    WHERE rclp.rate_card_id = p_rate_card_id
    AND (
        -- Check transport mode compatibility
        v_template.transport_mode IS NULL 
        OR EXISTS (
            SELECT 1 FROM public.transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode -- Fixed: was tm.mode_name
        )
    )
    AND (
        -- Check container compatibility
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (rclp.container_type_id = v_template.container_type_id 
            AND (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id))
    )
    AND NOT EXISTS (
        -- Don't insert if charge already exists
        SELECT 1 FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = rclp.id
        AND rcc.charge_code = v_template.charge_code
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

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) TO authenticated;

-- Add comment
COMMENT ON FUNCTION public.apply_template_to_draft_rate_card IS 
'Applies a charge template to a draft rate card. Fixed to use correct transport_modes.transport_mode column.';