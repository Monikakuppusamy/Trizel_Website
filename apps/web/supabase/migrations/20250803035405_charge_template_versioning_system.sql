-- Migration: Charge Template Versioning System
-- Date: August 3, 2025
-- Purpose: Implement versioning for approved rate cards when charge templates update

-- 1. Add has_local_modifications column to rate_cards table
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS has_local_modifications BOOLEAN DEFAULT false;

COMMENT ON COLUMN public.rate_cards.has_local_modifications IS 'Indicates if the rate card has been manually modified after template assignment';

-- 2. Create table for batch processing template updates
CREATE TABLE IF NOT EXISTS public.template_update_batches (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    template_id UUID NOT NULL REFERENCES public.charge_templates(id),
    update_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    created_by UUID REFERENCES auth.users(id),
    processed_at TIMESTAMPTZ,
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'completed', 'failed'))
);

CREATE INDEX IF NOT EXISTS idx_template_update_batches_status ON public.template_update_batches(status);
CREATE INDEX IF NOT EXISTS idx_template_update_batches_template_id ON public.template_update_batches(template_id);

-- 3. Create table to track rate cards affected by template updates
CREATE TABLE IF NOT EXISTS public.template_update_affected_cards (
    id UUID PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    batch_id UUID NOT NULL REFERENCES public.template_update_batches(id) ON DELETE CASCADE,
    rate_card_id UUID NOT NULL REFERENCES public.rate_cards(id),
    original_version_id UUID REFERENCES public.rate_cards(id),
    new_version_id UUID REFERENCES public.rate_cards(id),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'versioned', 'updated', 'skipped', 'failed')),
    skip_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_template_update_affected_cards_batch_id ON public.template_update_affected_cards(batch_id);
CREATE INDEX IF NOT EXISTS idx_template_update_affected_cards_rate_card_id ON public.template_update_affected_cards(rate_card_id);

-- 4. Function to create rate card version from template update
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
        lsp_account_id,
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
        has_local_modifications
    )
    SELECT
        rate_card_name,
        p_rate_card_id, -- Set parent to original rate card
        v_new_version_number,
        true, -- This is the latest version
        COALESCE(p_update_notes, 'Auto-generated version from charge template update: ' || v_template.name),
        'draft', -- New version starts as draft
        account_id,
        lsp_account_id,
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
        false -- New version starts without local modifications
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

-- 5. Function to handle batch template updates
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
            
            -- Create new version
            v_new_version_id := public.create_rate_card_version_from_template_update(
                v_affected_card.rate_card_id,
                v_template_id,
                v_user_id,
                'Automatic version from charge template update'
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

-- 6. Replace the existing trigger with versioning-aware trigger
DROP TRIGGER IF EXISTS update_linked_charges_trigger ON public.charge_templates;

CREATE OR REPLACE FUNCTION public.update_linked_charges_on_template_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_batch_id UUID;
    v_affected_count INTEGER := 0;
BEGIN
    -- Update draft rate cards immediately
    UPDATE public.rate_card_charges rcc
    SET 
        charge_amount = NEW.amount,
        charge_currency = NEW.currency,
        updated_at = now()
    FROM public.rate_card_lane_pairs rclp
    INNER JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rcc.lane_pair_id = rclp.id
    AND rcc.charge_template_id = NEW.id
    AND rcc.is_template_linked = true
    AND rc.approval_status = 'draft';
    
    -- Check if there are approved rate cards that need versioning
    SELECT COUNT(DISTINCT rc.id) INTO v_affected_count
    FROM public.rate_card_charges rcc
    INNER JOIN public.rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
    INNER JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
    WHERE rcc.charge_template_id = NEW.id
    AND rcc.is_template_linked = true
    AND rc.approval_status = 'approved'
    AND rc.is_latest_version = true;
    
    -- If there are approved rate cards, create a batch for versioning
    IF v_affected_count > 0 THEN
        -- Create batch record
        INSERT INTO public.template_update_batches (
            template_id,
            update_notes,
            created_by
        ) VALUES (
            NEW.id,
            'Template update: ' || OLD.name || ' from ' || OLD.amount || ' to ' || NEW.amount,
            NEW.updated_by
        ) RETURNING id INTO v_batch_id;
        
        -- Add affected rate cards to batch
        INSERT INTO public.template_update_affected_cards (
            batch_id,
            rate_card_id
        )
        SELECT DISTINCT
            v_batch_id,
            rc.id
        FROM public.rate_card_charges rcc
        INNER JOIN public.rate_card_lane_pairs rclp ON rclp.id = rcc.lane_pair_id
        INNER JOIN public.rate_cards rc ON rc.id = rclp.rate_card_id
        WHERE rcc.charge_template_id = NEW.id
        AND rcc.is_template_linked = true
        AND rc.approval_status = 'approved'
        AND rc.is_latest_version = true;
        
        -- Process the batch (could be done asynchronously in production)
        PERFORM public.process_template_update_batch(v_batch_id);
    END IF;
    
    RETURN NEW;
END;
$$;

CREATE TRIGGER update_linked_charges_trigger
AFTER UPDATE ON public.charge_templates
FOR EACH ROW
WHEN (OLD.amount IS DISTINCT FROM NEW.amount OR OLD.currency IS DISTINCT FROM NEW.currency)
EXECUTE FUNCTION public.update_linked_charges_on_template_change();

-- 7. Function to mark rate card as having local modifications
CREATE OR REPLACE FUNCTION public.mark_rate_card_modified()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- Only mark as modified if the change is not from a template update
    IF TG_OP = 'UPDATE' AND OLD.is_template_linked = true AND NEW.is_template_linked = false THEN
        UPDATE public.rate_cards
        SET has_local_modifications = true
        WHERE id = (
            SELECT rc.id 
            FROM public.rate_cards rc
            INNER JOIN public.rate_card_lane_pairs rclp ON rclp.rate_card_id = rc.id
            WHERE rclp.id = NEW.lane_pair_id
        );
    END IF;
    
    RETURN NEW;
END;
$$;

CREATE TRIGGER mark_rate_card_modified_trigger
AFTER UPDATE ON public.rate_card_charges
FOR EACH ROW
WHEN (OLD.is_template_linked = true AND NEW.is_template_linked = false)
EXECUTE FUNCTION public.mark_rate_card_modified();

-- 8. View to show rate cards with local modifications
CREATE OR REPLACE VIEW public.rate_cards_with_local_modifications AS
SELECT 
    rc.id,
    rc.rate_card_name,
    rc.approval_status,
    rc.version_number,
    rc.has_local_modifications,
    acc.name as account_name,
    COUNT(DISTINCT rcc.id) as modified_charges_count
FROM public.rate_cards rc
LEFT JOIN public.accounts acc ON acc.id = rc.account_id
LEFT JOIN public.rate_card_lane_pairs rclp ON rclp.rate_card_id = rc.id
LEFT JOIN public.rate_card_charges rcc ON rcc.lane_pair_id = rclp.id 
    AND rcc.is_template_linked = false 
    AND rcc.charge_template_id IS NOT NULL
WHERE rc.has_local_modifications = true
GROUP BY rc.id, rc.rate_card_name, rc.approval_status, rc.version_number, rc.has_local_modifications, acc.name;

-- 9. View to show template update history
CREATE OR REPLACE VIEW public.template_update_history AS
SELECT 
    tub.id as batch_id,
    tub.created_at,
    ct.name as template_name,
    tub.update_notes,
    tub.status as batch_status,
    COUNT(DISTINCT tuac.rate_card_id) as total_affected,
    COUNT(DISTINCT CASE WHEN tuac.status = 'versioned' THEN tuac.rate_card_id END) as versioned_count,
    COUNT(DISTINCT CASE WHEN tuac.status = 'skipped' THEN tuac.rate_card_id END) as skipped_count,
    COUNT(DISTINCT CASE WHEN tuac.status = 'failed' THEN tuac.rate_card_id END) as failed_count
FROM public.template_update_batches tub
INNER JOIN public.charge_templates ct ON ct.id = tub.template_id
LEFT JOIN public.template_update_affected_cards tuac ON tuac.batch_id = tub.id
GROUP BY tub.id, tub.created_at, ct.name, tub.update_notes, tub.status;

-- 10. Grant necessary permissions
GRANT EXECUTE ON FUNCTION public.create_rate_card_version_from_template_update TO authenticated;
GRANT EXECUTE ON FUNCTION public.process_template_update_batch TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_rate_card_modified TO authenticated;

GRANT SELECT ON public.template_update_batches TO authenticated;
GRANT SELECT ON public.template_update_affected_cards TO authenticated;
GRANT SELECT ON public.rate_cards_with_local_modifications TO authenticated;
GRANT SELECT ON public.template_update_history TO authenticated;

-- Add RLS policies for new tables
ALTER TABLE public.template_update_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_update_affected_cards ENABLE ROW LEVEL SECURITY;

-- Allow users to see batches for templates they have access to
CREATE POLICY "Users can view template update batches for their templates"
ON public.template_update_batches
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.charge_templates ct
        WHERE ct.id = template_update_batches.template_id
        AND ct.lsp_account_id IN (
            SELECT account_id FROM public.accounts_memberships
            WHERE user_id = auth.uid()
        )
    )
);

-- Allow users to see affected cards they have access to
CREATE POLICY "Users can view affected cards for their rate cards"
ON public.template_update_affected_cards
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = template_update_affected_cards.rate_card_id
        AND (
            rc.account_id = auth.uid()
            OR rc.account_id IN (
                SELECT account_id FROM public.accounts_memberships
                WHERE user_id = auth.uid()
            )
        )
    )
);

-- Add comment explaining the system
COMMENT ON TABLE public.template_update_batches IS 'Tracks batch updates when charge templates are modified, enabling versioning of approved rate cards';
COMMENT ON TABLE public.template_update_affected_cards IS 'Records which rate cards are affected by each template update batch';
COMMENT ON FUNCTION public.create_rate_card_version_from_template_update IS 'Creates a new version of a rate card when its linked charge template is updated';
COMMENT ON FUNCTION public.process_template_update_batch IS 'Processes a batch of rate cards that need versioning due to template updates';