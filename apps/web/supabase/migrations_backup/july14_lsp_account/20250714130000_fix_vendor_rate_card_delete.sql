-- Fix vendor rate card delete policy to handle personal vendor accounts
DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;

CREATE POLICY "rate_cards_delete" ON public.rate_cards
    FOR DELETE TO authenticated
    USING (
        approval_status = 'draft'
        AND (
            -- Users can delete rate cards for accounts they have permission on
            (
                public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
            )
            OR
            -- Vendors can delete their draft rate cards
            (
                vendor_relationship_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 
                    FROM public.vendor_relationships vr
                    WHERE vr.id = vendor_relationship_id
                    AND (
                        -- Check if vendor is a personal account (user IS the account)
                        vr.vendor_account_id = auth.uid()
                        OR
                        -- Check if vendor is part of a vendor account
                        vr.vendor_account_id IN (
                            SELECT account_id 
                            FROM public.accounts_memberships 
                            WHERE user_id = auth.uid()
                        )
                    )
                )
            )
            OR
            -- LSPs can delete their rate cards
            (
                vendor_account_id IS NOT NULL
                AND vendor_account_id IN (
                    SELECT account_id 
                    FROM public.accounts_memberships 
                    WHERE user_id = auth.uid()
                )
                AND EXISTS (
                    SELECT 1 
                    FROM public.accounts 
                    WHERE id = vendor_account_id 
                    AND account_type = 'lsp'
                )
            )
        )
    );

-- Also fix lane pairs delete policy
DROP POLICY IF EXISTS "lane_pairs_delete" ON public.rate_card_lane_pairs;

CREATE POLICY "lane_pairs_delete" ON public.rate_card_lane_pairs
FOR DELETE TO authenticated 
USING (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    (
        public.can_manage_vendor_rate_card(rate_card_id)
        AND EXISTS (
            SELECT 1 FROM public.rate_cards 
            WHERE id = rate_card_lane_pairs.rate_card_id 
            AND approval_status IN ('draft', 'submitted', 'rejected')
        )
    )
    OR
    -- Allow deletion when the rate card itself is being deleted
    EXISTS (
        SELECT 1 
        FROM public.rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.approval_status = 'draft'
        AND (
            -- Vendor rate card being deleted by vendor
            (
                rc.vendor_relationship_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 
                    FROM public.vendor_relationships vr
                    WHERE vr.id = rc.vendor_relationship_id
                    AND (vr.vendor_account_id = auth.uid() OR vr.vendor_account_id IN (
                        SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
                    ))
                )
            )
            OR
            -- LSP rate card being deleted
            (
                rc.vendor_account_id IN (
                    SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
                )
            )
        )
    )
);

-- Also fix charges delete policy
DROP POLICY IF EXISTS "charges_delete" ON public.rate_card_charges;

CREATE POLICY "charges_delete" ON public.rate_card_charges
FOR DELETE TO authenticated 
USING (
    public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    OR
    EXISTS (
        SELECT 1 FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON lp.rate_card_id = rc.id
        WHERE lp.id = lane_pair_id
        AND public.can_manage_vendor_rate_card(lp.rate_card_id)
        AND rc.approval_status IN ('draft', 'submitted', 'rejected')
    )
    OR
    -- Allow deletion when the rate card itself is being deleted
    EXISTS (
        SELECT 1 
        FROM public.rate_card_lane_pairs lp
        JOIN public.rate_cards rc ON lp.rate_card_id = rc.id
        WHERE lp.id = rate_card_charges.lane_pair_id
        AND rc.approval_status = 'draft'
        AND (
            -- Vendor rate card being deleted by vendor
            (
                rc.vendor_relationship_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 
                    FROM public.vendor_relationships vr
                    WHERE vr.id = rc.vendor_relationship_id
                    AND (vr.vendor_account_id = auth.uid() OR vr.vendor_account_id IN (
                        SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
                    ))
                )
            )
            OR
            -- LSP rate card being deleted
            (
                rc.vendor_account_id IN (
                    SELECT account_id FROM public.accounts_memberships WHERE user_id = auth.uid()
                )
            )
        )
    )
);