-- Fix partner rate card visibility and approval display issues
-- This migration addresses:
-- 1. Partners seeing LSP template rate cards (RLS policy issue)
-- 2. LSP not seeing partner rate cards properly in pending approvals

-- ============================================
-- Part 1: Fix RLS Policies for Rate Cards
-- ============================================

-- Drop the existing overly broad policy that allows all account members to see all rate cards
DROP POLICY IF EXISTS "rate_cards_select" ON public.rate_cards;

-- Create a new policy that properly restricts partner access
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
    -- Non-partners (regular team members) can see all rate cards in their accounts
    (EXISTS (
        SELECT 1 FROM public.accounts_memberships am
        WHERE am.user_id = auth.uid()
        AND am.account_id = rate_cards.account_id
        AND am.account_role != 'partner'
    ))
    OR
    -- Vendor accounts can see their rate cards
    (rate_cards.vendor_account_id IN (
        SELECT account_id FROM public.accounts_memberships
        WHERE user_id = auth.uid()
    ))
);

-- Also update the "Users can view rate cards for their accounts" policy to exclude partners
DROP POLICY IF EXISTS "Users can view rate cards for their accounts" ON public.rate_cards;

CREATE POLICY "Users can view rate cards for their accounts" ON public.rate_cards
FOR SELECT TO authenticated
USING (
    -- Non-partner members can view rate cards for their accounts
    (has_role_on_account(account_id) AND NOT EXISTS (
        SELECT 1 FROM public.accounts_memberships
        WHERE user_id = auth.uid()
        AND account_id = rate_cards.account_id
        AND account_role = 'partner'
    ))
    OR
    -- Vendor relationships
    (EXISTS (
        SELECT 1 FROM vendor_relationships vr
        WHERE vr.id = rate_cards.vendor_relationship_id
        AND (
            has_role_on_account(vr.shipper_account_id)
            OR vr.vendor_account_id IN (
                SELECT account_id FROM accounts_memberships
                WHERE user_id = auth.uid()
            )
        )
    ))
);

-- Add comment to document the fix
COMMENT ON POLICY "rate_cards_select" ON public.rate_cards IS 'Restricts partners to only see their own partner rate cards, while allowing regular team members to see all rate cards';

-- ============================================
-- Part 2: Fix pending_rate_card_approvals View
-- ============================================

-- Drop the existing view if it exists
DROP VIEW IF EXISTS public.pending_rate_card_approvals CASCADE;

-- Create an improved view that handles partner relationships
CREATE VIEW public.pending_rate_card_approvals AS
SELECT 
    rca.id,
    rca.rate_card_id,
    rc.rate_card_name,
    -- Determine vendor/partner name based on relationship type
    CASE
        -- Partner rate cards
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
        -- LSP template rate cards (created by LSP directly)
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
    sa.slug AS shipper_slug,
    rc.account_id,
    -- Include relationship type for frontend to determine icon
    CASE
        WHEN rc.partner_relationship_id IS NOT NULL THEN 'partner'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'vendor'
        WHEN rc.vendor_account_id IS NOT NULL THEN 'lsp'
        ELSE 'unknown'
    END as rate_card_type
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
COMMENT ON VIEW public.pending_rate_card_approvals IS 'View of pending rate card approvals with proper vendor/partner name resolution';