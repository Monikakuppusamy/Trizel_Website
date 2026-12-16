-- Drop the old trigger that's conflicting with our version-aware trigger
-- The old trigger blindly sets is_active=true for any approved rate card

-- Drop the old trigger
DROP TRIGGER IF EXISTS auto_manage_rate_card_active_status_trigger ON public.rate_cards;

-- Drop the old function if it's not used elsewhere
DROP FUNCTION IF EXISTS public.auto_manage_rate_card_active_status() CASCADE;

-- Fix existing data where both versions are active
-- Only the latest version should be active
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
AND rc.is_active != (lv.rn = 1);

-- Log what we did
DO $$
DECLARE
    v_deactivated_count INTEGER;
BEGIN
    -- Count how many rate cards we deactivated
    WITH latest_versions AS (
        SELECT 
            COALESCE(parent_rate_card_id, id) as rate_card_group,
            id,
            version_number,
            ROW_NUMBER() OVER (
                PARTITION BY COALESCE(parent_rate_card_id, id) 
                ORDER BY version_number DESC
            ) as rn
        FROM public.rate_cards
        WHERE approval_status = 'approved'
    )
    SELECT COUNT(*) INTO v_deactivated_count
    FROM latest_versions
    WHERE rn > 1;
    
    RAISE NOTICE 'Dropped conflicting trigger auto_manage_rate_card_active_status_trigger';
    RAISE NOTICE 'Deactivated % old versions to ensure only latest versions are active', v_deactivated_count;
END;
$$;