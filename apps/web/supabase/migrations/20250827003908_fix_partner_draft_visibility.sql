-- Fix partner rate card visibility and display issues
-- This migration addresses:
-- 1. LSP seeing partner draft rate cards (they should only see submitted/approved/rejected)
-- 2. Partner rate cards showing as "Unknown" in pending approvals

-- ============================================
-- Part 1: Fix RLS Policy for Rate Cards
-- ============================================

-- Drop ALL existing SELECT policies that might interfere
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;
DROP POLICY IF EXISTS "Users can view rate cards for their accounts" ON public.rate_cards;
DROP POLICY IF EXISTS "primary_lsp_view_aggregated_rates" ON public.rate_cards;

-- Create a new policy that properly restricts partner draft visibility
CREATE POLICY "rate_cards_select" ON public.rate_cards
FOR SELECT TO authenticated
USING (
    -- Partners can only see their own partner rate cards
    (EXISTS (
        SELECT 1 FROM public.accounts_memberships am
        WHERE am.user_id = auth.uid()
        AND am.account_id = rate_cards.account_id
        AND am.account_role = 'partner'
        AND rate_cards.partner_relationship_id IS NOT NULL
        AND EXISTS (
            SELECT 1 FROM public.partner_relationships pr
            WHERE pr.id = rate_cards.partner_relationship_id
            AND pr.partner_user_id = auth.uid()
        )
    ))
    OR
    -- Non-partners (LSP team members) can see:
    -- 1. All non-partner rate cards (vendor/template rate cards)
    -- 2. Partner rate cards ONLY if they're NOT in draft status
    (EXISTS (
        SELECT 1 FROM public.accounts_memberships am
        WHERE am.user_id = auth.uid()
        AND am.account_id = rate_cards.account_id
        AND am.account_role != 'partner'
    ) AND (
        -- Show all non-partner rate cards
        rate_cards.partner_relationship_id IS NULL
        OR
        -- Show partner rate cards only if NOT draft
        (rate_cards.partner_relationship_id IS NOT NULL 
         AND rate_cards.approval_status != 'draft')
    ))
    OR
    -- Vendor accounts can see their rate cards
    (rate_cards.vendor_account_id IN (
        SELECT account_id FROM public.accounts_memberships
        WHERE user_id = auth.uid()
    ))
);

-- Add comment to document the fix
COMMENT ON POLICY "rate_cards_select" ON public.rate_cards IS 
'Restricts partners to only see their own rate cards, LSP members see all non-partner cards and partner cards that are not drafts';

-- ============================================
-- Part 2: Fix pending_rate_card_approvals View
-- ============================================

-- Drop the existing view if it exists
DROP VIEW IF EXISTS public.pending_rate_card_approvals CASCADE;

-- Create an improved view that correctly resolves partner names
CREATE VIEW public.pending_rate_card_approvals AS
SELECT 
    rca.id,
    rca.rate_card_id,
    rc.rate_card_name,
    rc.account_id,
    -- Properly resolve vendor/partner name
    CASE
        -- Partner rate cards - get partner account name
        WHEN rc.partner_relationship_id IS NOT NULL THEN 
            COALESCE(
                (SELECT name FROM public.accounts 
                 WHERE primary_owner_user_id = pr.partner_user_id 
                 AND is_personal_account = true),
                pr.partner_code,
                'Partner'
            )
        -- Vendor relationship rate cards
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 
            COALESCE(vr.vendor_name, rc.vendor_name)
        -- LSP template rate cards
        WHEN rc.vendor_account_id IS NOT NULL THEN
            (SELECT name FROM public.accounts WHERE id = rc.vendor_account_id)
        -- Fallback
        ELSE 
            COALESCE(rc.vendor_name, 'Unknown')
    END as vendor_name,
    rca.approver_email,
    rca.approver_name,
    rca.approval_role,
    rca.approval_sequence,
    rca.is_final_approver,
    rca.approval_token,
    rca.created_at,
    -- Additional fields for UI
    rc.effective_from,
    rc.effective_to,
    rc.base_currency,
    rc.vendor_account_id,
    rc.vendor_relationship_id,
    rc.partner_relationship_id,
    -- Account info for URL generation
    sa.slug AS account_slug,
    -- Include relationship type for frontend
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN 'partner'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'vendor'
        WHEN rc.vendor_account_id IS NOT NULL THEN 'lsp'
        ELSE 'unknown'
    END as rate_card_type,
    -- Include partner/vendor account details for display
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN 
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type 
                FROM public.accounts 
                WHERE primary_owner_user_id = pr.partner_user_id 
                AND is_personal_account = true
            ) acc)
        WHEN rc.vendor_relationship_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type 
                FROM public.accounts 
                WHERE id = vr.vendor_account_id
            ) acc)
        WHEN rc.vendor_account_id IS NOT NULL THEN
            (SELECT row_to_json(acc) FROM (
                SELECT id, name, email, account_type 
                FROM public.accounts 
                WHERE id = rc.vendor_account_id
            ) acc)
        ELSE NULL
    END as vendor_account_details
FROM public.rate_card_approvals rca
JOIN public.rate_cards rc ON rca.rate_card_id = rc.id
LEFT JOIN public.vendor_relationships vr ON rc.vendor_relationship_id = vr.id
LEFT JOIN public.partner_relationships pr ON rc.partner_relationship_id = pr.id
JOIN public.accounts sa ON rc.account_id = sa.id
WHERE rca.approval_status = 'pending'
ORDER BY rca.created_at DESC;

-- Grant appropriate permissions
GRANT SELECT ON public.pending_rate_card_approvals TO authenticated;

-- Add helpful comment
COMMENT ON VIEW public.pending_rate_card_approvals IS 
'View of pending rate card approvals with proper vendor/partner name resolution and account details';