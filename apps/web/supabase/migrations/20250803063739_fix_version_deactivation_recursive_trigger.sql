-- Fix recursive trigger issue when deactivating old versions
-- The problem: When we UPDATE other versions to set is_active=false, 
-- the trigger fires on those rows and sees approval_status='approved' and reactivates them

-- Drop existing triggers and functions
DROP TRIGGER IF EXISTS auto_manage_rate_card_version_active_status ON public.rate_cards;
DROP TRIGGER IF EXISTS check_rate_card_version_consistency_trigger ON public.rate_cards;
DROP FUNCTION IF EXISTS public.manage_rate_card_version_active_status() CASCADE;
DROP FUNCTION IF EXISTS public.check_rate_card_version_consistency() CASCADE;

-- Create a new approach using a configuration variable to prevent recursion
CREATE OR REPLACE FUNCTION public.manage_rate_card_version_active_status()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_parent_id UUID;
    v_original_id UUID;
    v_skip_trigger TEXT;
BEGIN
    -- Check if we should skip this trigger (to prevent recursion)
    v_skip_trigger := current_setting('app.skip_version_trigger', true);
    IF v_skip_trigger = 'true' THEN
        RETURN NEW;
    END IF;
    
    -- Only manage active status when approval_status actually changes
    IF (OLD IS NULL AND NEW.approval_status = 'approved') OR 
       (OLD IS NOT NULL AND OLD.approval_status != NEW.approval_status) THEN
        
        -- Handle approval
        IF NEW.approval_status = 'approved' THEN
            -- Ensure the current rate card is active
            NEW.is_active := true;
            
            -- Set flag to prevent recursive trigger calls
            PERFORM set_config('app.skip_version_trigger', 'true', true);
            
            -- Get the parent rate card ID (for versions) or use current ID (for original)
            v_parent_id := COALESCE(NEW.parent_rate_card_id, NEW.id);
            
            -- Find the original rate card ID
            IF NEW.parent_rate_card_id IS NULL THEN
                v_original_id := NEW.id;
            ELSE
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
            WHERE id != NEW.id
            AND (
                (parent_rate_card_id = v_parent_id AND parent_rate_card_id IS NOT NULL)
                OR (id = v_parent_id AND NEW.parent_rate_card_id IS NOT NULL)
                OR (id = v_original_id)
                OR (parent_rate_card_id = v_original_id)
            )
            AND approval_status = 'approved';
            
            -- Reset the flag
            PERFORM set_config('app.skip_version_trigger', 'false', true);
            
        -- Handle rejection
        ELSIF NEW.approval_status = 'rejected' THEN
            NEW.is_active := false;
            
        -- Handle going back to draft/pending
        ELSIF NEW.approval_status IN ('draft', 'submitted', 'pending_approval', 'under_review') THEN
            NEW.is_active := false;
        END IF;
        
    -- If approval_status didn't change but we're trying to activate an approved card
    ELSIF OLD IS NOT NULL AND 
          OLD.approval_status = NEW.approval_status AND 
          NEW.approval_status = 'approved' AND 
          OLD.is_active = false AND 
          NEW.is_active = true THEN
        -- This is likely an improper reactivation attempt - block it
        NEW.is_active := OLD.is_active;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Alternative approach: Create a separate function for deactivating versions
CREATE OR REPLACE FUNCTION public.deactivate_other_rate_card_versions(
    p_active_version_id UUID,
    p_parent_id UUID,
    p_original_id UUID
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Use a direct SQL command that bypasses triggers
    -- This is safer than trying to manage trigger recursion
    
    -- First approach: Try using the skip flag
    PERFORM set_config('app.skip_version_trigger', 'true', true);
    
    UPDATE public.rate_cards
    SET is_active = false
    WHERE id != p_active_version_id
    AND (
        (parent_rate_card_id = p_parent_id AND parent_rate_card_id IS NOT NULL)
        OR (id = p_parent_id)
        OR (id = p_original_id)
        OR (parent_rate_card_id = p_original_id)
    )
    AND approval_status = 'approved'
    AND is_active = true;  -- Only update if currently active
    
    PERFORM set_config('app.skip_version_trigger', 'false', true);
END;
$$;

-- Create the main trigger
CREATE TRIGGER auto_manage_rate_card_version_active_status
BEFORE INSERT OR UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.manage_rate_card_version_active_status();

-- Create an AFTER trigger to handle deactivation separately
CREATE OR REPLACE FUNCTION public.deactivate_versions_after_approval()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_parent_id UUID;
    v_original_id UUID;
BEGIN
    -- Only run after an approval
    IF NEW.approval_status = 'approved' AND 
       NEW.is_active = true AND
       (OLD IS NULL OR OLD.approval_status != 'approved') THEN
        
        v_parent_id := COALESCE(NEW.parent_rate_card_id, NEW.id);
        
        -- Find original
        IF NEW.parent_rate_card_id IS NULL THEN
            v_original_id := NEW.id;
        ELSE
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
        
        -- Deactivate others using the separate function
        PERFORM public.deactivate_other_rate_card_versions(NEW.id, v_parent_id, v_original_id);
    END IF;
    
    RETURN NEW;
END;
$$;

CREATE TRIGGER deactivate_versions_after_approval_trigger
AFTER UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.deactivate_versions_after_approval();

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.deactivate_other_rate_card_versions(UUID, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.deactivate_versions_after_approval() TO authenticated;

-- Add helpful comments
COMMENT ON FUNCTION public.manage_rate_card_version_active_status IS 
'Manages rate card active status during approval transitions. Uses app.skip_version_trigger flag to prevent recursive updates.';

COMMENT ON FUNCTION public.deactivate_other_rate_card_versions IS 
'Safely deactivates other versions of a rate card without triggering recursive updates.';

COMMENT ON FUNCTION public.deactivate_versions_after_approval IS 
'After trigger that deactivates other versions when a new version is approved.';