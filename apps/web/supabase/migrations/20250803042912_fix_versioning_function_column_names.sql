-- Fix the create_rate_card_version_from_template_update function to use correct column names

-- Drop the existing function
DROP FUNCTION IF EXISTS public.create_rate_card_version_from_template_update(UUID, UUID, UUID, TEXT);

-- Recreate with correct column names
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
    
    -- Create the new version
    INSERT INTO public.rate_cards (
        rate_card_name,
        parent_rate_card_id,
        version_number,
        is_latest_version,
        version_notes,
        approval_status,
        account_id,
        vendor_account_id,  -- Fixed: was lsp_account_id
        assigned_customer_id,
        customer_account_id,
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
        detention_destination_days
    )
    SELECT
        rate_card_name,
        p_rate_card_id, -- Set parent to original rate card
        v_new_version_number,
        true, -- This is the latest version
        COALESCE(p_update_notes, 'Auto-generated version from charge template update: ' || v_template.name),
        'draft', -- New version starts as draft
        account_id,
        vendor_account_id,  -- Fixed: was lsp_account_id
        assigned_customer_id,
        customer_account_id,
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
        detention_destination_days
    FROM public.rate_cards
    WHERE id = p_rate_card_id
    RETURNING id INTO v_new_version_id;
    
    -- Copy lane pairs and charges
    WITH copied_lane_pairs AS (
        INSERT INTO public.rate_card_lane_pairs (
            rate_card_id,
            origin_location_id,
            destination_location_id,
            origin_location_code,
            destination_location_code,
            lane_valid_from,
            lane_valid_to,
            status,
            account_id,
            created_by,
            updated_by
        )
        SELECT
            v_new_version_id,
            origin_location_id,
            destination_location_id,
            origin_location_code,
            destination_location_code,
            lane_valid_from,
            lane_valid_to,
            status,
            account_id,
            p_user_id,
            p_user_id
        FROM public.rate_card_lane_pairs
        WHERE rate_card_id = p_rate_card_id
        RETURNING id, origin_location_code, destination_location_code
    )
    -- Copy charges with updated template values
    INSERT INTO public.rate_card_charges (
        lane_pair_id,
        charge_code_id,
        container_type_id,
        container_size_id,
        charge_amount,
        charge_currency,
        charge_segment,
        uom,
        is_active,
        charge_template_id,
        is_template_linked,
        account_id,
        created_by,
        updated_by
    )
    SELECT
        clp.id,
        c.charge_code_id,
        c.container_type_id,
        c.container_size_id,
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
        p_user_id
    FROM public.rate_card_charges c
    INNER JOIN public.rate_card_lane_pairs olp ON olp.id = c.lane_pair_id
    INNER JOIN copied_lane_pairs clp ON clp.origin_location_code = olp.origin_location_code 
        AND clp.destination_location_code = olp.destination_location_code
    LEFT JOIN public.charge_templates ct ON ct.id = c.charge_template_id
    WHERE olp.rate_card_id = p_rate_card_id;
    
    RETURN v_new_version_id;
END;
$$;

-- Also check if there are any other columns that don't exist
-- Update rate cards to ensure all have the has_local_modifications column with default
UPDATE public.rate_cards 
SET has_local_modifications = false 
WHERE has_local_modifications IS NULL;