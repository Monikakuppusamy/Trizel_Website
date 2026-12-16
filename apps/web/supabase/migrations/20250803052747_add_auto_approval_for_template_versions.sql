-- Add automatic approval submission for template-driven rate card versions
-- This ensures that when templates update, the new versions are automatically submitted for approval
-- to the same approvers who approved the original rate card

-- 1. Add column to track if a version was created from template update
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS created_from_template_update BOOLEAN DEFAULT FALSE;

-- 2. Update the versioning function to mark template-created versions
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
    
    -- Create the new version with created_from_template_update flag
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
        created_from_template_update,  -- Mark as template-created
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
    
    -- Copy lane pairs (same as before)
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

-- 3. Create function to auto-submit template versions for approval
CREATE OR REPLACE FUNCTION public.auto_submit_template_version_for_approval(
    p_new_version_id UUID,
    p_original_rate_card_id UUID,
    p_template_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_approvers JSONB := '[]'::jsonb;
    v_result JSONB;
    v_original_approver RECORD;
    v_template_name TEXT;
    v_account_id UUID;
    v_approver_array JSONB[] := ARRAY[]::JSONB[];
BEGIN
    -- Get template name
    SELECT name INTO v_template_name
    FROM charge_templates
    WHERE id = p_template_id;
    
    -- Get account_id from new rate card
    SELECT account_id INTO v_account_id
    FROM rate_cards
    WHERE id = p_new_version_id;
    
    -- Try to get approvers from the original rate card's approval history
    FOR v_original_approver IN 
        SELECT DISTINCT ON (approver_email) 
            approver_email,
            approver_name,
            approval_role,
            approval_sequence,
            is_final_approver
        FROM rate_card_approvals
        WHERE rate_card_id = p_original_rate_card_id
        AND approval_status = 'approved'
        ORDER BY approver_email, created_at DESC
    LOOP
        v_approver_array := v_approver_array || jsonb_build_object(
            'email', v_original_approver.approver_email,
            'name', v_original_approver.approver_name,
            'role', v_original_approver.approval_role,
            'sequence', v_original_approver.approval_sequence,
            'is_final', v_original_approver.is_final_approver
        );
    END LOOP;
    
    -- If no previous approvers found, use account owners with approval permission
    IF array_length(v_approver_array, 1) IS NULL OR array_length(v_approver_array, 1) = 0 THEN
        FOR v_original_approver IN
            SELECT 
                u.email as approver_email,
                acc.name as approver_name,
                'Account Owner' as approval_role,
                1 as approval_sequence,
                true as is_final_approver
            FROM accounts_memberships am
            JOIN auth.users u ON u.id = am.user_id
            JOIN accounts acc ON acc.id = am.user_id AND acc.is_personal_account = true
            JOIN role_permissions rp ON rp.role = am.account_role
            WHERE am.account_id = v_account_id
            AND rp.permission = 'rate_cards.approve'
            ORDER BY am.created_at
            LIMIT 1
        LOOP
            v_approver_array := v_approver_array || jsonb_build_object(
                'email', v_original_approver.approver_email,
                'name', v_original_approver.approver_name,
                'role', v_original_approver.approval_role,
                'sequence', v_original_approver.approval_sequence,
                'is_final', v_original_approver.is_final_approver
            );
        END LOOP;
    END IF;
    
    -- Convert array to JSONB array
    v_approvers := to_jsonb(v_approver_array);
    
    -- Submit for approval with special note about template update
    UPDATE rate_cards
    SET 
        version_notes = version_notes || E'\n\nThis version was automatically created and submitted for approval due to charge template update: ' || v_template_name,
        approval_metadata = jsonb_build_object(
            'auto_submitted', true,
            'template_update', true,
            'template_id', p_template_id,
            'template_name', v_template_name,
            'original_rate_card_id', p_original_rate_card_id
        )
    WHERE id = p_new_version_id;
    
    -- Call the existing submit_rate_card_for_approval function
    v_result := submit_rate_card_for_approval(p_new_version_id, v_approvers);
    
    RETURN v_result;
END;
$$;

-- 4. Update the batch processing function to auto-submit for approval
CREATE OR REPLACE FUNCTION public.process_template_update_batch(p_batch_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_affected_card RECORD;
    v_result JSONB;
    v_success_count INTEGER := 0;
    v_skip_count INTEGER := 0;
    v_fail_count INTEGER := 0;
    v_new_version_id UUID;
    v_template_id UUID;
    v_user_id UUID;
    v_submit_result JSONB;
BEGIN
    -- Get batch info
    SELECT template_id, created_by 
    INTO v_template_id, v_user_id
    FROM public.template_update_batches
    WHERE id = p_batch_id;
    
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Batch not found: %', p_batch_id;
    END IF;
    
    -- Update batch status
    UPDATE public.template_update_batches
    SET status = 'processing'
    WHERE id = p_batch_id;
    
    -- Process each affected rate card
    FOR v_affected_card IN 
        SELECT * FROM public.template_update_affected_cards
        WHERE batch_id = p_batch_id AND status = 'pending'
    LOOP
        BEGIN
            -- Check if rate card has local modifications
            IF EXISTS (
                SELECT 1 FROM public.rate_cards
                WHERE id = v_affected_card.rate_card_id
                AND has_local_modifications = true
            ) THEN
                -- Skip rate cards with local modifications
                UPDATE public.template_update_affected_cards
                SET status = 'skipped',
                    skip_reason = 'Rate card has local modifications'
                WHERE id = v_affected_card.id;
                
                v_skip_count := v_skip_count + 1;
                CONTINUE;
            END IF;
            
            -- Create new version
            v_new_version_id := public.create_rate_card_version_from_template_update(
                v_affected_card.rate_card_id,
                v_template_id,
                v_user_id,
                'Automatic version from charge template update'
            );
            
            -- Auto-submit the new version for approval
            v_submit_result := public.auto_submit_template_version_for_approval(
                v_new_version_id,
                v_affected_card.rate_card_id,
                v_template_id
            );
            
            -- Update tracking record
            UPDATE public.template_update_affected_cards
            SET status = 'versioned',
                new_version_id = v_new_version_id
            WHERE id = v_affected_card.id;
            
            v_success_count := v_success_count + 1;
            
        EXCEPTION WHEN OTHERS THEN
            -- Log failure
            UPDATE public.template_update_affected_cards
            SET status = 'failed',
                skip_reason = SQLERRM
            WHERE id = v_affected_card.id;
            
            v_fail_count := v_fail_count + 1;
        END;
    END LOOP;
    
    -- Update batch status
    UPDATE public.template_update_batches
    SET status = 'completed',
        processed_at = now()
    WHERE id = p_batch_id;
    
    -- Return summary
    v_result := jsonb_build_object(
        'batch_id', p_batch_id,
        'success_count', v_success_count,
        'skip_count', v_skip_count,
        'fail_count', v_fail_count,
        'total_count', v_success_count + v_skip_count + v_fail_count
    );
    
    RETURN v_result;
END;
$$;

-- 5. Create a notification specifically for template-driven approvals
CREATE OR REPLACE FUNCTION public.notify_template_driven_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_template_info JSONB;
BEGIN
    -- Only trigger for template-driven approvals
    IF NEW.approval_status = 'pending_approval' 
       AND NEW.created_from_template_update = true 
       AND (OLD IS NULL OR OLD.approval_status != 'pending_approval') THEN
        
        -- Extract template info from approval_metadata
        v_template_info := NEW.approval_metadata;
        
        -- Create notification with template-specific message
        INSERT INTO public.notifications (
            account_id,
            user_id,
            type,
            title,
            body,
            related_entity,
            related_entity_id,
            created_at
        )
        SELECT 
            NEW.account_id,
            am.user_id,
            'info',
            'Rate Card Approval Required - Template Update',
            format(
                'Rate card "%s" (Version %s) requires approval. This version was automatically created due to charge template "%s" update.',
                NEW.rate_card_name,
                NEW.version_number,
                v_template_info->>'template_name'
            ),
            'rate_card',
            NEW.id,
            now()
        FROM public.accounts_memberships am
        JOIN public.role_permissions rp ON rp.role = am.account_role
        WHERE am.account_id = NEW.account_id
        AND rp.permission = 'rate_cards.approve';
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger for template-driven approval notifications
DROP TRIGGER IF EXISTS notify_template_driven_approval_trigger ON public.rate_cards;
CREATE TRIGGER notify_template_driven_approval_trigger
AFTER INSERT OR UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.notify_template_driven_approval();

-- 6. Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.auto_submit_template_version_for_approval(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_template_driven_approval() TO authenticated;

-- Add comment explaining the enhancement
COMMENT ON COLUMN public.rate_cards.created_from_template_update IS 'Indicates if this rate card version was automatically created from a charge template update';
COMMENT ON FUNCTION public.auto_submit_template_version_for_approval IS 'Automatically submits template-created rate card versions for approval to original approvers or account owners';