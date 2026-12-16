-- Remove auto-approval functionality for template-driven rate card updates
-- We're moving to a manual selection and application approach

-- 1. Drop the auto-submission triggers and functions
DROP TRIGGER IF EXISTS notify_template_driven_approval_trigger ON public.rate_cards;
DROP FUNCTION IF EXISTS public.notify_template_driven_approval() CASCADE;
DROP FUNCTION IF EXISTS public.auto_submit_template_version_for_approval(UUID, UUID, UUID) CASCADE;

-- 2. Drop the old conflicting trigger if it still exists
DROP TRIGGER IF EXISTS auto_manage_rate_card_active_status_trigger ON public.rate_cards;
DROP FUNCTION IF EXISTS public.auto_manage_rate_card_active_status() CASCADE;

-- 3. Update the batch processing function to NOT auto-submit for approval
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
            
            -- Create new version (but don't auto-submit)
            v_new_version_id := public.create_rate_card_version_from_template_update(
                v_affected_card.rate_card_id,
                v_template_id,
                v_user_id,
                'Version created from charge template update'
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

-- 4. Simplify the update trigger to ONLY update draft cards automatically
-- Remove the complex versioning logic for approved cards
CREATE OR REPLACE FUNCTION public.update_linked_charges_on_template_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Only update charges in DRAFT rate cards automatically
    -- Approved cards will be handled through manual UI selection
    UPDATE rate_card_charges rcc
    SET 
        charge_amount = NEW.amount,
        charge_currency = NEW.currency,
        charge_code = NEW.charge_code,
        updated_by = NEW.updated_by,
        last_modified = NOW()
    FROM rate_card_lane_pairs rclp
    JOIN rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rcc.charge_template_id = NEW.id
    AND rcc.is_template_linked = true
    AND rcc.lane_pair_id = rclp.id
    AND rc.approval_status = 'draft';  -- Only update draft cards
    
    RETURN NEW;
END;
$$;

-- Re-create the simplified trigger
DROP TRIGGER IF EXISTS update_linked_charges_trigger ON public.charge_templates;
CREATE TRIGGER update_linked_charges_trigger
AFTER UPDATE ON public.charge_templates
FOR EACH ROW
WHEN (OLD.amount IS DISTINCT FROM NEW.amount 
   OR OLD.currency IS DISTINCT FROM NEW.currency
   OR OLD.charge_code IS DISTINCT FROM NEW.charge_code)
EXECUTE FUNCTION update_linked_charges_on_template_change();

-- 5. Clean up the rate cards table to ensure consistent state
-- Deactivate all but the latest approved version for each rate card group
WITH latest_versions AS (
    SELECT 
        COALESCE(parent_rate_card_id, id) as rate_card_group,
        id,
        version_number,
        approval_status,
        ROW_NUMBER() OVER (
            PARTITION BY COALESCE(parent_rate_card_id, id) 
            ORDER BY version_number DESC
        ) as rn
    FROM public.rate_cards
    WHERE approval_status = 'approved'
)
UPDATE public.rate_cards rc
SET is_active = (lv.rn = 1)
FROM latest_versions lv
WHERE rc.id = lv.id
AND rc.approval_status = 'approved'
AND rc.is_active != (lv.rn = 1);

-- 6. Add helpful comment
COMMENT ON FUNCTION public.update_linked_charges_on_template_change IS 
'Automatically updates charges in DRAFT rate cards when a charge template is modified. 
Approved rate cards must be updated through the manual template application UI.';