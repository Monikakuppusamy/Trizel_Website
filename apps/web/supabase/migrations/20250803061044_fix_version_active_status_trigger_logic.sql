-- Fix the version active status trigger to prevent reactivation of old versions
-- The trigger should only change is_active during approval status transitions

DROP FUNCTION IF EXISTS public.manage_rate_card_version_active_status() CASCADE;

CREATE OR REPLACE FUNCTION public.manage_rate_card_version_active_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_parent_id UUID;
    v_original_id UUID;
BEGIN
    -- Only manage active status when approval_status actually changes
    -- This prevents reactivation of old versions on unrelated updates
    IF (OLD IS NULL AND NEW.approval_status = 'approved') OR 
       (OLD IS NOT NULL AND OLD.approval_status != NEW.approval_status) THEN
        
        -- Handle approval
        IF NEW.approval_status = 'approved' THEN
            -- Ensure the current rate card is active
            NEW.is_active := true;
            
            -- Get the parent rate card ID (for versions) or use current ID (for original)
            v_parent_id := COALESCE(NEW.parent_rate_card_id, NEW.id);
            
            -- Find the original rate card ID (the one without parent)
            IF NEW.parent_rate_card_id IS NULL THEN
                v_original_id := NEW.id;
            ELSE
                -- Find the original by traversing up the parent chain
                WITH RECURSIVE rate_card_tree AS (
                    SELECT id, parent_rate_card_id
                    FROM public.rate_cards
                    WHERE id = NEW.parent_rate_card_id
                    
                    UNION ALL
                    
                    SELECT rc.id, rc.parent_rate_card_id
                    FROM public.rate_cards rc
                    INNER JOIN rate_card_tree rct ON rc.id = rct.parent_rate_card_id
                )
                SELECT id INTO v_original_id
                FROM rate_card_tree
                WHERE parent_rate_card_id IS NULL;
            END IF;
            
            -- Deactivate all other versions of this rate card
            UPDATE public.rate_cards
            SET is_active = false
            WHERE id != NEW.id  -- Don't deactivate the current one
            AND (
                -- Same parent (sibling versions)
                (parent_rate_card_id = v_parent_id AND parent_rate_card_id IS NOT NULL)
                OR 
                -- Parent itself (if this is a version)
                (id = v_parent_id AND NEW.parent_rate_card_id IS NOT NULL)
                OR
                -- Original rate card (if found)
                (id = v_original_id)
                OR
                -- Any other version of the original
                (parent_rate_card_id = v_original_id)
            )
            AND approval_status = 'approved';  -- Only deactivate approved versions
            
        -- Handle rejection
        ELSIF NEW.approval_status = 'rejected' THEN
            NEW.is_active := false;
            
        -- Handle going back to draft/pending (e.g., for re-submission)
        ELSIF NEW.approval_status IN ('draft', 'submitted', 'pending_approval', 'under_review') THEN
            NEW.is_active := false;
        END IF;
        
    END IF;
    
    -- IMPORTANT: Don't change is_active if approval_status didn't change
    -- This prevents old versions from reactivating on unrelated updates
    
    RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER auto_manage_rate_card_version_active_status
BEFORE INSERT OR UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.manage_rate_card_version_active_status();

-- Add a safety check function to prevent accidental reactivation
CREATE OR REPLACE FUNCTION public.check_rate_card_version_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_active_version_count INTEGER;
    v_rate_card_group UUID;
BEGIN
    -- Only check on UPDATE when trying to activate
    IF TG_OP = 'UPDATE' AND NEW.is_active = true AND OLD.is_active = false THEN
        -- Get the rate card group
        v_rate_card_group := COALESCE(NEW.parent_rate_card_id, NEW.id);
        
        -- Count how many versions are already active
        SELECT COUNT(*) INTO v_active_version_count
        FROM public.rate_cards
        WHERE (id = v_rate_card_group OR parent_rate_card_id = v_rate_card_group)
        AND approval_status = 'approved'
        AND is_active = true
        AND id != NEW.id;
        
        -- If there's already an active version and we're not changing approval status
        -- then prevent activation
        IF v_active_version_count > 0 AND 
           (OLD.approval_status = NEW.approval_status) AND 
           NEW.approval_status = 'approved' THEN
            RAISE NOTICE 'Cannot activate rate card % - another version is already active', NEW.id;
            NEW.is_active := false;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create this as an AFTER trigger to catch any issues
CREATE TRIGGER check_rate_card_version_consistency_trigger
BEFORE UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.check_rate_card_version_consistency();

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.check_rate_card_version_consistency() TO authenticated;

-- Update the comment
COMMENT ON FUNCTION public.manage_rate_card_version_active_status IS 
'Manages rate card active status only during approval status transitions. When a new version is approved, it becomes active and all other versions become inactive. Prevents reactivation of old versions on unrelated updates.';

COMMENT ON FUNCTION public.check_rate_card_version_consistency IS 
'Safety check to prevent multiple versions from being active simultaneously. Blocks activation attempts if another version is already active.';