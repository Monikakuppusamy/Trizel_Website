-- Fix charge_code and template matching issues
-- 1. Populate missing charge_code values from charge_codes table
-- 2. Update the template matching logic to handle multiple scenarios

-- Step 1: Populate missing charge_code values in rate_card_charges
UPDATE rate_card_charges rcc
SET charge_code = cc.charge_code
FROM charge_codes cc
WHERE rcc.charge_code_id = cc.id
AND rcc.charge_code IS NULL;

-- Step 2: Create an improved template matching function that handles multiple scenarios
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
    
    -- Update existing charges that match the template
    -- Match by charge_code OR charge_code_id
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
    AND (
        -- Match by charge_code
        (rcc.charge_code = v_template.charge_code AND v_template.charge_code IS NOT NULL)
        OR 
        -- Match by charge_code_id
        (rcc.charge_code_id = v_template.charge_code_id AND v_template.charge_code_id IS NOT NULL)
    )
    AND (
        -- Check transport mode compatibility
        -- If template has no transport mode specified, apply to all
        v_template.transport_mode IS NULL 
        OR
        -- If lane pair has no transport mode, allow template to apply
        rclp.transport_mode_id IS NULL
        OR
        -- Check if transport modes match
        EXISTS (
            SELECT 1 FROM public.transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode
        )
    )
    AND (
        -- Check container compatibility
        -- If template has no container specified, apply to all
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR
        -- If template specifies container, check match
        (
            (v_template.container_type_id IS NULL OR rclp.container_type_id = v_template.container_type_id)
            AND 
            (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id)
        )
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
        -- Check transport mode compatibility (same logic as above)
        v_template.transport_mode IS NULL 
        OR rclp.transport_mode_id IS NULL
        OR EXISTS (
            SELECT 1 FROM public.transport_modes tm
            WHERE tm.id = rclp.transport_mode_id
            AND tm.transport_mode = v_template.transport_mode
        )
    )
    AND (
        -- Check container compatibility (same logic as above)
        (v_template.container_type_id IS NULL AND v_template.container_size_id IS NULL)
        OR (
            (v_template.container_type_id IS NULL OR rclp.container_type_id = v_template.container_type_id)
            AND 
            (v_template.container_size_id IS NULL OR rclp.container_size_id = v_template.container_size_id)
        )
    )
    AND NOT EXISTS (
        -- Don't insert if charge already exists
        SELECT 1 FROM public.rate_card_charges rcc
        WHERE rcc.lane_pair_id = rclp.id
        AND (
            (rcc.charge_code = v_template.charge_code AND v_template.charge_code IS NOT NULL)
            OR 
            (rcc.charge_code_id = v_template.charge_code_id AND v_template.charge_code_id IS NOT NULL)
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

-- Step 3: Also update the versioning function to properly copy charge_code
-- Update the charge copying part of create_rate_card_version_from_template_update
-- to ensure charge_code is copied
CREATE OR REPLACE FUNCTION public.ensure_charge_code_populated()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- If charge_code is null but charge_code_id exists, populate it
    IF NEW.charge_code IS NULL AND NEW.charge_code_id IS NOT NULL THEN
        SELECT charge_code INTO NEW.charge_code
        FROM public.charge_codes
        WHERE id = NEW.charge_code_id;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger to ensure charge_code is always populated
DROP TRIGGER IF EXISTS ensure_charge_code_populated_trigger ON public.rate_card_charges;
CREATE TRIGGER ensure_charge_code_populated_trigger
BEFORE INSERT OR UPDATE ON public.rate_card_charges
FOR EACH ROW
EXECUTE FUNCTION public.ensure_charge_code_populated();

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_charge_code_populated() TO authenticated;

-- Add helpful comments
COMMENT ON FUNCTION public.apply_template_to_draft_rate_card IS 
'Applies a charge template to a draft rate card. Updated to handle missing transport_mode_id and match by both charge_code and charge_code_id.';

COMMENT ON FUNCTION public.ensure_charge_code_populated IS 
'Ensures charge_code is populated from charge_codes table when charge_code_id is present.';

-- Step 4: Add default transport mode for sea freight if not set
-- This helps with existing data that has no transport mode
DO $$
DECLARE
    v_sea_transport_mode_id UUID;
BEGIN
    -- Get the sea transport mode ID
    SELECT id INTO v_sea_transport_mode_id
    FROM public.transport_modes
    WHERE transport_mode = 'sea';
    
    -- Update lane pairs that have container info but no transport mode
    -- (These are likely sea freight)
    UPDATE public.rate_card_lane_pairs
    SET transport_mode_id = v_sea_transport_mode_id
    WHERE transport_mode_id IS NULL
    AND container_type_id IS NOT NULL
    AND v_sea_transport_mode_id IS NOT NULL;
    
    RAISE NOTICE 'Updated lane pairs with sea transport mode where appropriate';
END;
$$;