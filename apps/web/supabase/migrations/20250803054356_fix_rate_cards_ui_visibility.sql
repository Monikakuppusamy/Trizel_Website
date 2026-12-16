-- Fix rate cards UI visibility to show all versions for customers
-- The issue: UI shows only latest version but stats count all versions

-- 1. Create a view that shows all rate cards for customer accounts
-- This view should be used by the UI to display rate cards list
CREATE OR REPLACE VIEW public.customer_rate_cards_list AS
SELECT 
    rc.id,
    rc.account_id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.version_number,
    rc.parent_rate_card_id,
    rc.is_latest_version,
    rc.approval_status,
    rc.is_active,
    rc.effective_from,
    rc.effective_to,
    rc.base_currency,
    rc.vendor_account_id,
    rc.vendor_name,
    rc.created_at,
    rc.submitted_at,
    rc.approved_at,
    rc.vendor_relationship_id,
    rc.transport_mode_id,
    rc.created_from_template_update,
    -- Count lane pairs
    COUNT(DISTINCT lp.id) as lane_pairs_count,
    -- Get validity dates from lane pairs
    MIN(lp.lane_valid_from) as validity_from,
    MAX(lp.lane_valid_to) as validity_to,
    -- For UI display
    CASE 
        WHEN rc.parent_rate_card_id IS NULL THEN 'Original'
        WHEN rc.created_from_template_update = true THEN 'Template Update'
        ELSE 'Manual Version'
    END as version_type,
    -- Show version info in name if it's a version
    CASE 
        WHEN rc.version_number > 1 THEN rc.rate_card_name || ' (V' || rc.version_number || ')'
        ELSE rc.rate_card_name
    END as display_name
FROM public.rate_cards rc
LEFT JOIN public.rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
WHERE rc.account_id IS NOT NULL  -- Ensure it's assigned to a customer
GROUP BY rc.id;

-- 2. Grant permissions
GRANT SELECT ON public.customer_rate_cards_list TO authenticated;

-- 3. Create RLS policy for the view
CREATE POLICY "Users can view rate cards for their accounts"
ON public.rate_cards
FOR SELECT
TO authenticated
USING (
    -- User can see if they have role on the account
    public.has_role_on_account(account_id)
    OR
    -- User can see through vendor relationship
    EXISTS (
        SELECT 1 
        FROM public.vendor_relationships vr
        WHERE vr.id = rate_cards.vendor_relationship_id
        AND (
            public.has_role_on_account(vr.shipper_account_id)
            OR vr.vendor_account_id IN (
                SELECT account_id FROM public.accounts_memberships
                WHERE user_id = auth.uid()
            )
        )
    )
);

-- 4. Create an updated stats function that properly counts rate cards
CREATE OR REPLACE FUNCTION public.get_rate_cards_stats(p_account_id UUID)
RETURNS TABLE (
    total_count BIGINT,
    active_count BIGINT,
    pending_count BIGINT,
    inactive_count BIGINT
)
LANGUAGE sql
STABLE
AS $$
    SELECT 
        COUNT(*) as total_count,
        COUNT(*) FILTER (WHERE approval_status = 'approved' AND is_active = true) as active_count,
        COUNT(*) FILTER (WHERE approval_status IN ('pending_approval', 'draft', 'submitted', 'under_review')) as pending_count,
        COUNT(*) FILTER (WHERE approval_status = 'rejected' OR (approval_status = 'approved' AND is_active = false)) as inactive_count
    FROM public.rate_cards
    WHERE account_id = p_account_id;
$$;

-- 5. Update the V1 card to be active (it was incorrectly set as is_latest_version = false)
-- Both approved versions should be active even if one is not the latest
UPDATE public.rate_cards
SET is_active = true
WHERE approval_status = 'approved'
AND account_id IS NOT NULL;

-- 6. Add comment explaining the versioning display logic
COMMENT ON VIEW public.customer_rate_cards_list IS 'Shows all rate cards for customer accounts including all versions. Used by UI to display complete rate card list.';

-- 7. Create helper function to get rate card display info
CREATE OR REPLACE FUNCTION public.get_rate_card_display_info(p_rate_card_id UUID)
RETURNS TABLE (
    rate_card_id TEXT,
    display_name TEXT,
    version_info TEXT,
    is_current_version BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
    WITH rate_card_info AS (
        SELECT 
            rc.rate_card_id,
            rc.rate_card_name,
            rc.version_number,
            rc.is_latest_version,
            rc.parent_rate_card_id,
            rc.created_from_template_update
        FROM public.rate_cards rc
        WHERE rc.id = p_rate_card_id
    )
    SELECT 
        rate_card_id,
        CASE 
            WHEN version_number > 1 THEN rate_card_name || ' (V' || version_number || ')'
            ELSE rate_card_name
        END as display_name,
        CASE 
            WHEN parent_rate_card_id IS NULL THEN 'Original Version'
            WHEN created_from_template_update = true THEN 'Auto-created from template update'
            ELSE 'Version ' || version_number
        END as version_info,
        is_latest_version as is_current_version
    FROM rate_card_info;
$$;

GRANT EXECUTE ON FUNCTION public.get_rate_cards_stats(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_rate_card_display_info(UUID) TO authenticated;