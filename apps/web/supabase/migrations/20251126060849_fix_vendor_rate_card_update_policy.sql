-- Migration: Fix Vendor Rate Card UPDATE Policy for Personal Accounts
--
-- Issue: The existing UPDATE policy requires vendors to have an accounts_memberships
-- entry with role='vendor', but personal accounts (where account_id = user_id)
-- don't have membership records.
--
-- Solution: Remove the accounts_memberships check and instead rely on:
-- 1. vendor_relationship check (vr.vendor_account_id = auth.uid() for personal accounts)
-- 2. has_role_on_account check (for team accounts)
-- 3. Only allow updates to draft rate cards for vendors

DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;

CREATE POLICY "rate_cards_update" ON public.rate_cards
FOR UPDATE TO authenticated
USING (
    -- 1. Users with rate_cards.manage permission on the account
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    -- 2. Users with rate_cards.manage permission on the vendor account
    public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    -- 3. Vendors can update their own draft rate cards (team accounts via vendor_relationship)
    (
        vendor_relationship_id IS NOT NULL
        AND approval_status = 'draft'
        AND EXISTS (
            SELECT 1 FROM public.vendor_relationships vr
            WHERE vr.id = rate_cards.vendor_relationship_id
            AND (
                -- Team accounts: check via has_role_on_account
                public.has_role_on_account(vr.vendor_account_id)
                OR
                -- Personal accounts: check if vendor_account_id equals user's id
                vr.vendor_account_id = auth.uid()
            )
        )
    )
    OR
    -- 4. Vendors with personal accounts can update their own draft rate cards (direct check)
    (
        vendor_account_id IS NOT NULL
        AND vendor_account_id = auth.uid()
        AND approval_status = 'draft'
    )
    OR
    -- 5. LSPs can update rate cards they created (where vendor_account_id is their LSP account)
    (
        vendor_account_id IS NOT NULL
        AND public.has_role_on_account(vendor_account_id)
        AND EXISTS (
            SELECT 1 FROM public.accounts
            WHERE id = rate_cards.vendor_account_id
            AND account_type = 'lsp'
        )
    )
)
WITH CHECK (
    -- Same conditions for WITH CHECK
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    (
        vendor_relationship_id IS NOT NULL
        AND approval_status = 'draft'
        AND EXISTS (
            SELECT 1 FROM public.vendor_relationships vr
            WHERE vr.id = rate_cards.vendor_relationship_id
            AND (
                public.has_role_on_account(vr.vendor_account_id)
                OR vr.vendor_account_id = auth.uid()
            )
        )
    )
    OR
    (
        vendor_account_id IS NOT NULL
        AND vendor_account_id = auth.uid()
        AND approval_status = 'draft'
    )
    OR
    (
        vendor_account_id IS NOT NULL
        AND public.has_role_on_account(vendor_account_id)
        AND EXISTS (
            SELECT 1 FROM public.accounts
            WHERE id = rate_cards.vendor_account_id
            AND account_type = 'lsp'
        )
    )
);

COMMENT ON POLICY "rate_cards_update" ON public.rate_cards IS
'Allows updates to rate cards by: 1) users with rate_cards.manage permission, 2) vendors who created the rate card (both team and personal accounts), but only for draft status, 3) LSPs updating their own rate cards';

-- Also fix the lane_pairs and charges UPDATE policies for consistency

DROP POLICY IF EXISTS "rate_card_lane_pairs_update_policy" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "lane_pairs_update_policy" ON public.rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_update_policy" ON public.rate_card_lane_pairs
FOR UPDATE TO authenticated
USING (
    -- Direct account access
    public.has_role_on_account(account_id)
    OR
    -- LSP can update lane pairs for their assigned rate cards
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND (
            public.has_role_on_account(rc.vendor_account_id)
            OR rc.vendor_account_id = auth.uid()
        )
    )
    OR
    -- Vendors can update lane pairs for their own draft rate cards
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_relationship_id IS NOT NULL
        AND rc.approval_status = 'draft'
        AND EXISTS (
            SELECT 1 FROM public.vendor_relationships vr
            WHERE vr.id = rc.vendor_relationship_id
            AND (
                public.has_role_on_account(vr.vendor_account_id)
                OR vr.vendor_account_id = auth.uid()
            )
        )
    )
)
WITH CHECK (
    public.has_role_on_account(account_id)
    OR
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND (
            public.has_role_on_account(rc.vendor_account_id)
            OR rc.vendor_account_id = auth.uid()
        )
    )
    OR
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_relationship_id IS NOT NULL
        AND rc.approval_status = 'draft'
        AND EXISTS (
            SELECT 1 FROM public.vendor_relationships vr
            WHERE vr.id = rc.vendor_relationship_id
            AND (
                public.has_role_on_account(vr.vendor_account_id)
                OR vr.vendor_account_id = auth.uid()
            )
        )
    )
);

DROP POLICY IF EXISTS "rate_card_charges_update_policy" ON public.rate_card_charges;

CREATE POLICY "rate_card_charges_update_policy" ON public.rate_card_charges
FOR UPDATE TO authenticated
USING (
    -- Direct account access
    public.has_role_on_account(account_id)
    OR
    -- Access through lane pair's rate card
    EXISTS (
        SELECT 1 FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
        WHERE lp.id = rate_card_charges.lane_pair_id
        AND (
            -- LSP access
            (rc.vendor_account_id IS NOT NULL AND (
                public.has_role_on_account(rc.vendor_account_id)
                OR rc.vendor_account_id = auth.uid()
            ))
            OR
            -- Vendor access (draft only)
            (rc.vendor_relationship_id IS NOT NULL AND rc.approval_status = 'draft' AND EXISTS (
                SELECT 1 FROM public.vendor_relationships vr
                WHERE vr.id = rc.vendor_relationship_id
                AND (
                    public.has_role_on_account(vr.vendor_account_id)
                    OR vr.vendor_account_id = auth.uid()
                )
            ))
        )
    )
)
WITH CHECK (
    public.has_role_on_account(account_id)
    OR
    EXISTS (
        SELECT 1 FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON rc.id = lp.rate_card_id
        WHERE lp.id = rate_card_charges.lane_pair_id
        AND (
            (rc.vendor_account_id IS NOT NULL AND (
                public.has_role_on_account(rc.vendor_account_id)
                OR rc.vendor_account_id = auth.uid()
            ))
            OR
            (rc.vendor_relationship_id IS NOT NULL AND rc.approval_status = 'draft' AND EXISTS (
                SELECT 1 FROM public.vendor_relationships vr
                WHERE vr.id = rc.vendor_relationship_id
                AND (
                    public.has_role_on_account(vr.vendor_account_id)
                    OR vr.vendor_account_id = auth.uid()
                )
            ))
        )
    )
);

COMMENT ON POLICY "rate_card_lane_pairs_update_policy" ON public.rate_card_lane_pairs IS
'Allows updates to lane pairs by account owners, LSPs, and vendors (both team and personal accounts) for draft rate cards';

COMMENT ON POLICY "rate_card_charges_update_policy" ON public.rate_card_charges IS
'Allows updates to charges by account owners, LSPs, and vendors (both team and personal accounts) for draft rate cards';
