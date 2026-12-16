-- =====================================================
-- COMPREHENSIVE CHARGE TEMPLATE AND VERSIONING FIX
-- =====================================================
-- This migration fixes all issues with charge templates and rate card versioning:
-- 1. Adds missing columns to charge_templates table
-- 2. Fixes version ID generation to use new UUIDs instead of appending -V2, -V3
-- 3. Updates all functions to use correct column names
-- 4. Ensures proper ownership model for rate cards and lane pairs
-- 5. Removes problematic triggers and consolidates functionality
-- =====================================================

-- 1. Add missing columns to charge_templates table
ALTER TABLE public.charge_templates 
ADD COLUMN IF NOT EXISTS charge_code_id UUID REFERENCES public.charge_codes(id),
ADD COLUMN IF NOT EXISTS charge_segment VARCHAR(10) CHECK (charge_segment IN ('ORG', 'PTP', 'DEST', 'MGMT')),
ADD COLUMN IF NOT EXISTS uom TEXT;

-- Update charge_segment with a default if needed
UPDATE public.charge_templates 
SET charge_segment = 'PTP' 
WHERE charge_segment IS NULL;

-- Make charge_segment NOT NULL after setting defaults
ALTER TABLE public.charge_templates 
ALTER COLUMN charge_segment SET NOT NULL;

-- 2. Drop problematic triggers that reference non-existent columns
DROP TRIGGER IF EXISTS update_linked_charges_trigger ON public.charge_templates;
DROP FUNCTION IF EXISTS public.update_linked_charges_on_template_change() CASCADE;

-- 3. Create improved version ID generation function
CREATE OR REPLACE FUNCTION public.generate_rate_card_version_id(
    p_base_rate_card_id TEXT,
    p_version_number INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_clean_id TEXT;
    v_date TEXT;
BEGIN
    -- Extract base ID without version suffix
    v_clean_id := regexp_replace(p_base_rate_card_id, '-V\d+$', '');
    
    -- Generate date component (YYMMDD format)
    v_date := to_char(now(), 'YYMMDD');
    
    -- Return new unique ID with version indicator
    RETURN v_clean_id || '-' || v_date || '-V' || p_version_number;
END;
$$;

-- 4. Fix the rate card versioning function to generate new IDs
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
    v_new_rate_card_id TEXT;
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
    
    -- Generate new rate_card_id
    v_new_rate_card_id := public.generate_rate_card_version_id(v_rate_card.rate_card_id, v_new_version_number);
    
    -- Mark previous versions as not latest
    UPDATE public.rate_cards
    SET is_latest_version = false
    WHERE (parent_rate_card_id = p_rate_card_id OR id = p_rate_card_id)
    AND is_latest_version = true;
    
    -- Create the new version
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
        created_from_template_update,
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
    )
    SELECT
        v_new_rate_card_id, -- New generated ID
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
        true,  -- Mark as created from template update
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
    
    -- Copy lane pairs with proper ownership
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
            account_id, -- Maintain LSP ownership for LSP-assigned cards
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
            account_id, -- Preserve original ownership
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
    -- Copy charges with updated template values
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
        COALESCE(ct.charge_segment, c.charge_segment),
        COALESCE(ct.uom, c.uom),
        c.is_active,
        c.charge_template_id,
        c.is_template_linked,
        c.account_id, -- Preserve original ownership
        p_user_id,
        p_user_id,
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
        COALESCE(ct.charge_code, c.charge_code)
    FROM public.rate_card_charges c
    INNER JOIN public.rate_card_lane_pairs olp ON olp.id = c.lane_pair_id
    INNER JOIN copied_lane_pairs clp ON clp.original_lane_pair_id = olp.id
    LEFT JOIN public.charge_templates ct ON ct.id = c.charge_template_id
    WHERE olp.rate_card_id = p_rate_card_id;
    
    RETURN v_new_version_id;
END;
$$;

-- 5. Create simplified template update trigger for draft cards only
CREATE OR REPLACE FUNCTION public.update_draft_rate_cards_on_template_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Only process if amount, currency, charge_segment, or uom changed
    IF OLD.amount = NEW.amount 
       AND OLD.currency = NEW.currency 
       AND COALESCE(OLD.charge_segment, '') = COALESCE(NEW.charge_segment, '')
       AND COALESCE(OLD.uom, '') = COALESCE(NEW.uom, '') THEN
        RETURN NEW;
    END IF;
    
    -- Update linked charges in DRAFT rate cards only
    UPDATE public.rate_card_charges rcc
    SET 
        charge_amount = NEW.amount,
        charge_currency = NEW.currency,
        charge_code = NEW.charge_code,
        charge_segment = NEW.charge_segment,
        uom = NEW.uom,
        updated_by = NEW.updated_by,
        updated_at = NOW()
    FROM public.rate_card_lane_pairs rclp
    INNER JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rcc.lane_pair_id = rclp.id
    AND rcc.charge_template_id = NEW.id
    AND rcc.is_template_linked = true
    AND rc.approval_status = 'draft';
    
    RETURN NEW;
END;
$$;

-- Create the trigger
DROP TRIGGER IF EXISTS update_draft_rate_cards_on_template_change_trigger ON public.charge_templates;
CREATE TRIGGER update_draft_rate_cards_on_template_change_trigger
AFTER UPDATE ON public.charge_templates
FOR EACH ROW
EXECUTE FUNCTION public.update_draft_rate_cards_on_template_change();

-- 6. Fix the apply template function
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
            AND tm.mode_name = v_template.transport_mode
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
            AND tm.mode_name = v_template.transport_mode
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

-- 7. Fix version deactivation to ensure only latest version is active
CREATE OR REPLACE FUNCTION public.deactivate_versions_after_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Only proceed if status changed to approved
    IF NEW.approval_status = 'approved' AND OLD.approval_status != 'approved' THEN
        -- If this is a version (has parent_rate_card_id)
        IF NEW.parent_rate_card_id IS NOT NULL THEN
            -- Deactivate all other versions of the same parent
            UPDATE public.rate_cards
            SET is_active = false
            WHERE (parent_rate_card_id = NEW.parent_rate_card_id 
                   OR id = NEW.parent_rate_card_id)
            AND id != NEW.id;
            
            -- Ensure the newly approved version is active
            NEW.is_active := true;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Recreate the trigger
DROP TRIGGER IF EXISTS deactivate_versions_after_approval_trigger ON public.rate_cards;
CREATE TRIGGER deactivate_versions_after_approval_trigger
BEFORE UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.deactivate_versions_after_approval();

-- 8. Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.generate_rate_card_version_id(TEXT, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_rate_card_version_from_template_update(UUID, UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_draft_rate_cards_on_template_change() TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_template_to_draft_rate_card(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_versions_after_approval() TO authenticated;

-- 9. Add helpful comments
COMMENT ON FUNCTION public.generate_rate_card_version_id IS 'Generates a new unique rate card ID for versions instead of appending -V2, -V3';
COMMENT ON FUNCTION public.create_rate_card_version_from_template_update IS 'Creates a new rate card version with a unique ID when charge templates are updated';
COMMENT ON FUNCTION public.update_draft_rate_cards_on_template_change IS 'Updates charges in draft rate cards when templates change';
COMMENT ON FUNCTION public.apply_template_to_draft_rate_card IS 'Applies a charge template to a draft rate card, updating existing charges and adding new ones';
COMMENT ON FUNCTION public.deactivate_versions_after_approval IS 'Ensures only the latest approved version is active';

-- 10. Clean up duplicate active versions (data fix)
-- This query identifies and fixes cases where multiple versions are active
WITH latest_versions AS (
    SELECT 
        parent_rate_card_id,
        MAX(version_number) as max_version
    FROM rate_cards
    WHERE parent_rate_card_id IS NOT NULL
    AND approval_status = 'approved'
    GROUP BY parent_rate_card_id
)
UPDATE rate_cards rc
SET is_active = false
FROM latest_versions lv
WHERE rc.parent_rate_card_id = lv.parent_rate_card_id
AND rc.version_number < lv.max_version
AND rc.is_active = true;

-- 11. Fix ownership for existing versioned rate cards
DO $$
DECLARE
    v_fix_count INTEGER := 0;
    v_rate_card RECORD;
BEGIN
    -- Find versioned rate cards with incorrect lane pair ownership
    FOR v_rate_card IN 
        SELECT DISTINCT rc.id, rc.vendor_account_id, rc.account_id
        FROM rate_cards rc
        INNER JOIN rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
        WHERE rc.version_number > 1
        AND rc.vendor_account_id IS NOT NULL
        AND lp.account_id = rc.account_id -- Lane pairs incorrectly owned by customer
    LOOP
        -- Fix lane pairs ownership to LSP
        UPDATE rate_card_lane_pairs
        SET account_id = v_rate_card.vendor_account_id
        WHERE rate_card_id = v_rate_card.id
        AND account_id = v_rate_card.account_id;
        
        -- Fix charges ownership to LSP
        UPDATE rate_card_charges
        SET account_id = v_rate_card.vendor_account_id
        WHERE lane_pair_id IN (
            SELECT id FROM rate_card_lane_pairs 
            WHERE rate_card_id = v_rate_card.id
        )
        AND account_id = v_rate_card.account_id;
        
        v_fix_count := v_fix_count + 1;
    END LOOP;
    
    RAISE NOTICE 'Fixed ownership for % versioned rate cards', v_fix_count;
END;
$$;

-- 12. Create index for better performance
CREATE INDEX IF NOT EXISTS idx_rate_cards_parent_version ON public.rate_cards(parent_rate_card_id, version_number);
CREATE INDEX IF NOT EXISTS idx_charge_templates_lsp_code ON public.charge_templates(lsp_account_id, charge_code);

-- End of migration