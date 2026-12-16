-- Fix version deactivation when new version is approved
-- When a new version is approved, all other versions of the same rate card should become inactive

-- 1. First, let's check the existing trigger
-- The current auto_manage_rate_card_active_status trigger only manages the current rate card

-- 2. Create an enhanced trigger that deactivates other versions when a new version is approved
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
    -- Only proceed if this is an approval (draft/submitted -> approved)
    IF NEW.approval_status = 'approved' AND 
       (OLD IS NULL OR OLD.approval_status != 'approved') THEN
        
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
        
    END IF;
    
    -- Handle rejection - deactivate the card
    IF NEW.approval_status = 'rejected' AND 
       (OLD IS NULL OR OLD.approval_status != 'rejected') THEN
        NEW.is_active := false;
    END IF;
    
    RETURN NEW;
END;
$$;

-- 3. Drop the existing trigger if it exists
DROP TRIGGER IF EXISTS auto_manage_rate_card_active_status ON public.rate_cards;

-- 4. Create the new trigger
CREATE TRIGGER auto_manage_rate_card_version_active_status
BEFORE INSERT OR UPDATE ON public.rate_cards
FOR EACH ROW
EXECUTE FUNCTION public.manage_rate_card_version_active_status();

-- 5. Add a helpful comment
COMMENT ON FUNCTION public.manage_rate_card_version_active_status IS 
'Manages rate card active status on approval/rejection. When a new version is approved, it becomes active and all other versions (including the original) become inactive.';

-- 6. Fix any existing rate cards where multiple versions are active
-- This will ensure only the latest approved version is active
WITH latest_versions AS (
    SELECT 
        COALESCE(parent_rate_card_id, id) as rate_card_group,
        id,
        version_number,
        approval_status,
        is_active,
        ROW_NUMBER() OVER (
            PARTITION BY COALESCE(parent_rate_card_id, id) 
            ORDER BY version_number DESC
        ) as rn
    FROM public.rate_cards
    WHERE approval_status = 'approved'
)
UPDATE public.rate_cards rc
SET is_active = (lv.rn = 1)  -- Only the latest version should be active
FROM latest_versions lv
WHERE rc.id = lv.id
AND rc.approval_status = 'approved'
AND rc.is_active != (lv.rn = 1);  -- Only update if needed

-- 7. Create a view to help debug version status
CREATE OR REPLACE VIEW public.rate_card_version_status AS
WITH version_groups AS (
    SELECT 
        COALESCE(parent_rate_card_id, id) as rate_card_group,
        id,
        rate_card_id,
        rate_card_name,
        version_number,
        parent_rate_card_id,
        is_latest_version,
        approval_status,
        is_active,
        created_at,
        approved_at,
        CASE 
            WHEN parent_rate_card_id IS NULL THEN 'Original'
            ELSE 'Version ' || version_number
        END as version_type,
        ROW_NUMBER() OVER (
            PARTITION BY COALESCE(parent_rate_card_id, id) 
            ORDER BY version_number DESC
        ) as version_rank
    FROM public.rate_cards
)
SELECT 
    *,
    CASE 
        WHEN approval_status = 'approved' AND is_active AND version_rank = 1 THEN 'Current Active Version'
        WHEN approval_status = 'approved' AND is_active AND version_rank > 1 THEN 'ERROR: Old version still active'
        WHEN approval_status = 'approved' AND NOT is_active AND version_rank = 1 THEN 'ERROR: Latest version inactive'
        WHEN approval_status = 'approved' AND NOT is_active THEN 'Superseded Version'
        WHEN approval_status IN ('draft', 'submitted', 'pending_approval') THEN 'Pending Approval'
        WHEN approval_status = 'rejected' THEN 'Rejected'
        ELSE 'Unknown Status'
    END as status_description
FROM version_groups
ORDER BY rate_card_group, version_number DESC;

-- Grant permissions
GRANT SELECT ON public.rate_card_version_status TO authenticated;

-- 8. Create a function to manually fix version active status if needed
CREATE OR REPLACE FUNCTION public.fix_rate_card_version_active_status(p_rate_card_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_result JSONB;
    v_deactivated_count INTEGER := 0;
    v_activated_id UUID;
    v_rate_card_group UUID;
BEGIN
    -- Get the rate card group (original ID)
    SELECT COALESCE(parent_rate_card_id, id) INTO v_rate_card_group
    FROM public.rate_cards
    WHERE id = p_rate_card_id;
    
    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'Rate card not found'
        );
    END IF;
    
    -- Find the latest approved version
    SELECT id INTO v_activated_id
    FROM public.rate_cards
    WHERE (id = v_rate_card_group OR parent_rate_card_id = v_rate_card_group)
    AND approval_status = 'approved'
    ORDER BY version_number DESC
    LIMIT 1;
    
    -- Deactivate all other approved versions
    UPDATE public.rate_cards
    SET is_active = false
    WHERE (id = v_rate_card_group OR parent_rate_card_id = v_rate_card_group)
    AND approval_status = 'approved'
    AND id != v_activated_id
    AND is_active = true;
    
    GET DIAGNOSTICS v_deactivated_count = ROW_COUNT;
    
    -- Activate the latest version
    UPDATE public.rate_cards
    SET is_active = true
    WHERE id = v_activated_id
    AND is_active = false;
    
    -- Get the status after fix
    v_result := jsonb_build_object(
        'success', true,
        'activated_version_id', v_activated_id,
        'deactivated_count', v_deactivated_count,
        'status', (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', id,
                    'version', version_number,
                    'is_active', is_active,
                    'approval_status', approval_status
                ) ORDER BY version_number DESC
            )
            FROM public.rate_cards
            WHERE (id = v_rate_card_group OR parent_rate_card_id = v_rate_card_group)
        )
    );
    
    RETURN v_result;
END;
$$;

-- Grant permission to execute the fix function
GRANT EXECUTE ON FUNCTION public.fix_rate_card_version_active_status(UUID) TO authenticated;

-- Add helpful comments
COMMENT ON VIEW public.rate_card_version_status IS 'Shows the status of all rate card versions and helps identify issues with active status';
COMMENT ON FUNCTION public.fix_rate_card_version_active_status IS 'Manually fixes rate card version active status by ensuring only the latest approved version is active';