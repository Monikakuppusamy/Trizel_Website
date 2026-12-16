-- Migration: Fix Vendor Rate Card DELETE Policy for Personal Accounts
--
-- Issue: The has_role_on_account() function only checks accounts_memberships table,
-- but personal accounts (where account_id = user_id) don't have membership records.
-- Vendors with personal accounts cannot delete their draft rate cards.
--
-- Solution: Add condition to check if vendor_account_id = auth.uid() for personal accounts

DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;

CREATE POLICY "rate_cards_delete" ON public.rate_cards
FOR DELETE TO authenticated
USING (
    -- 1. Users with rate_cards.manage permission on the account
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    -- 2. Users with rate_cards.manage permission on the vendor account
    public.has_permission(auth.uid(), vendor_account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    -- 3. Vendors can delete their own draft rate cards (team accounts via vendor_relationship)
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
    -- 4. Vendors with personal accounts can delete their own draft rate cards (direct check)
    (
        vendor_account_id IS NOT NULL
        AND vendor_account_id = auth.uid()
        AND approval_status = 'draft'
    )
);

COMMENT ON POLICY "rate_cards_delete" ON public.rate_cards IS
'Allows deletion of rate cards by: 1) users with rate_cards.manage permission, 2) vendors who created the rate card (both team and personal accounts), but only for draft status';

-- Also fix the lane_pairs and charges DELETE policies for consistency

DROP POLICY IF EXISTS "rate_card_lane_pairs_delete_policy" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "lane_pairs_delete_policy" ON public.rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_delete_policy" ON public.rate_card_lane_pairs
FOR DELETE TO authenticated
USING (
    -- Direct account access
    public.has_role_on_account(account_id)
    OR
    -- LSP can delete lane pairs for their assigned rate cards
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
    -- Vendors can delete lane pairs for their own rate cards
    EXISTS (
        SELECT 1 FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_relationship_id IS NOT NULL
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

DROP POLICY IF EXISTS "rate_card_charges_delete_policy" ON public.rate_card_charges;

CREATE POLICY "rate_card_charges_delete_policy" ON public.rate_card_charges
FOR DELETE TO authenticated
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
            -- Vendor access
            (rc.vendor_relationship_id IS NOT NULL AND EXISTS (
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

COMMENT ON POLICY "rate_card_lane_pairs_delete_policy" ON public.rate_card_lane_pairs IS
'Allows deletion of lane pairs by account owners, LSPs, and vendors (both team and personal accounts)';

COMMENT ON POLICY "rate_card_charges_delete_policy" ON public.rate_card_charges IS
'Allows deletion of charges by account owners, LSPs, and vendors (both team and personal accounts)';
