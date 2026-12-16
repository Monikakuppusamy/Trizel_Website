-- Add functions to support manual template application

-- 1. Function to apply a template to a draft rate card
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
    SELECT * INTO v_template
    FROM public.charge_templates
    WHERE id = p_template_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Template not found'
        );
    END IF;
    
    -- Update all charges in the rate card that can use this template
    -- This considers transport mode and container compatibility
    UPDATE public.rate_card_charges rcc
    SET 
        charge_amount = v_template.amount,
        charge_currency = v_template.currency,
        charge_code = v_template.charge_code,
        charge_template_id = v_template.id,
        is_template_linked = true,
        updated_by = p_user_id,
        last_modified = NOW()
    FROM public.rate_card_lane_pairs rclp
    WHERE rcc.lane_pair_id = rclp.id
    AND rclp.rate_card_id = p_rate_card_id
    AND rcc.charge_code = v_template.charge_code  -- Match by charge code
    AND (
        -- Check transport mode compatibility
        v_template.transport_mode_id IS NULL 
        OR rclp.transport_mode_id = v_template.transport_mode_id
    )
    AND (
        -- Check container compatibility
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (rclp.container_type_id = v_template.container_type_id 
            AND (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id))
    );
    
    GET DIAGNOSTICS v_updated_count = ROW_COUNT;
    
    -- Also insert template charges that don't exist yet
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
        v_template.transport_mode_id IS NULL 
        OR rclp.transport_mode_id = v_template.transport_mode_id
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
    
    v_result := jsonb_build_object(
        'success', true,
        'updated_charges', v_updated_count,
        'rate_card_id', p_rate_card_id,
        'template_name', v_template.name
    );
    
    RETURN v_result;
END;
$$;

-- 2. Grant execute permission
GRANT EXECUTE ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) TO authenticated;

-- 3. Add comment
COMMENT ON FUNCTION public.apply_template_to_draft_rate_card IS 
'Applies a charge template to a draft rate card. Updates existing charges and adds new ones where applicable based on transport mode and container compatibility.';

-- 4. Create a view to help with template usage statistics
CREATE OR REPLACE VIEW public.charge_template_usage_stats AS
SELECT 
    ct.id as template_id,
    ct.template_code,
    ct.name as template_name,
    ct.lsp_account_id,
    COUNT(DISTINCT rcc.id) as usage_count,
    COUNT(DISTINCT rcc.id) FILTER (WHERE rcc.is_template_linked = true) as linked_count,
    COUNT(DISTINCT rc.id) as rate_card_count,
    COUNT(DISTINCT rc.id) FILTER (WHERE rc.approval_status = 'draft') as draft_rate_card_count,
    COUNT(DISTINCT rc.id) FILTER (WHERE rc.approval_status = 'approved') as approved_rate_card_count
FROM public.charge_templates ct
LEFT JOIN public.rate_card_charges rcc ON rcc.charge_template_id = ct.id
LEFT JOIN public.rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
LEFT JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
GROUP BY ct.id, ct.template_code, ct.name, ct.lsp_account_id;

-- Grant access to the view
GRANT SELECT ON public.charge_template_usage_stats TO authenticated;

-- 5. Update the charge templates API query to use this view
-- This is handled in the application code