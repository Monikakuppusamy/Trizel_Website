-- Fix rate card access for vendors with personal accounts
-- These vendors have user_id = account_id (personal accounts)

-- Drop existing policies to recreate them
DROP POLICY IF EXISTS "rate_cards_insert" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_update" ON public.rate_cards;
DROP POLICY IF EXISTS "rate_cards_delete" ON public.rate_cards;

-- INSERT: Allow vendors with personal accounts to create rate cards
CREATE POLICY "rate_cards_insert" ON public.rate_cards
    FOR INSERT TO authenticated
    WITH CHECK (
        -- Users with rate_cards.manage permission
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        -- Vendors through vendor relationships
        (
            vendor_relationship_id IS NOT NULL
            AND EXISTS (
                SELECT 1 
                FROM vendor_relationships vr
                WHERE vr.id = rate_cards.vendor_relationship_id
                AND (
                    -- Personal vendor account (user_id = vendor_account_id)
                    vr.vendor_account_id = auth.uid()
                    OR
                    -- Vendor is member of vendor account
                    vr.vendor_account_id IN (
                        SELECT account_id 
                        FROM accounts_memberships 
                        WHERE user_id = auth.uid()
                    )
                )
            )
        )
        OR
        -- LSPs creating rate cards
        (
            vendor_account_id IS NOT NULL
            AND vendor_account_id IN (
                SELECT account_id 
                FROM accounts_memberships 
                WHERE user_id = auth.uid()
            )
            AND EXISTS (
                SELECT 1 
                FROM accounts 
                WHERE id = rate_cards.vendor_account_id 
                AND account_type = 'lsp'
            )
        )
    );

-- UPDATE: Same logic for updates
CREATE POLICY "rate_cards_update" ON public.rate_cards
    FOR UPDATE TO authenticated
    USING (
        -- Users with rate_cards.manage permission
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        -- Vendors through vendor relationships
        (
            vendor_relationship_id IS NOT NULL
            AND EXISTS (
                SELECT 1 
                FROM vendor_relationships vr
                WHERE vr.id = rate_cards.vendor_relationship_id
                AND (
                    -- Personal vendor account (user_id = vendor_account_id)
                    vr.vendor_account_id = auth.uid()
                    OR
                    -- Vendor is member of vendor account
                    vr.vendor_account_id IN (
                        SELECT account_id 
                        FROM accounts_memberships 
                        WHERE user_id = auth.uid()
                    )
                )
            )
        )
        OR
        -- LSPs updating their rate cards
        (
            vendor_account_id IS NOT NULL
            AND vendor_account_id IN (
                SELECT account_id 
                FROM accounts_memberships 
                WHERE user_id = auth.uid()
            )
            AND EXISTS (
                SELECT 1 
                FROM accounts 
                WHERE id = rate_cards.vendor_account_id 
                AND account_type = 'lsp'
            )
        )
    )
    WITH CHECK (
        -- Same as USING clause
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        (
            vendor_relationship_id IS NOT NULL
            AND EXISTS (
                SELECT 1 
                FROM vendor_relationships vr
                WHERE vr.id = rate_cards.vendor_relationship_id
                AND (
                    vr.vendor_account_id = auth.uid()
                    OR
                    vr.vendor_account_id IN (
                        SELECT account_id 
                        FROM accounts_memberships 
                        WHERE user_id = auth.uid()
                    )
                )
            )
        )
        OR
        (
            vendor_account_id IS NOT NULL
            AND vendor_account_id IN (
                SELECT account_id 
                FROM accounts_memberships 
                WHERE user_id = auth.uid()
            )
            AND EXISTS (
                SELECT 1 
                FROM accounts 
                WHERE id = rate_cards.vendor_account_id 
                AND account_type = 'lsp'
            )
        )
    );

-- DELETE: Same logic but only for draft rate cards
CREATE POLICY "rate_cards_delete" ON public.rate_cards
    FOR DELETE TO authenticated
    USING (
        approval_status = 'draft'
        AND (
            -- Users with rate_cards.manage permission
            has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
            OR
            -- Vendors through vendor relationships
            (
                vendor_relationship_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 
                    FROM vendor_relationships vr
                    WHERE vr.id = rate_cards.vendor_relationship_id
                    AND (
                        -- Personal vendor account (user_id = vendor_account_id)
                        vr.vendor_account_id = auth.uid()
                        OR
                        -- Vendor is member of vendor account
                        vr.vendor_account_id IN (
                            SELECT account_id 
                            FROM accounts_memberships 
                            WHERE user_id = auth.uid()
                        )
                    )
                )
            )
            OR
            -- LSPs deleting their draft rate cards
            (
                vendor_account_id IS NOT NULL
                AND vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
                AND EXISTS (
                    SELECT 1 
                    FROM accounts 
                    WHERE id = rate_cards.vendor_account_id 
                    AND account_type = 'lsp'
                )
            )
        )
    );

-- Also ensure lane pairs and charges policies handle personal vendor accounts
DROP POLICY IF EXISTS "lane_pairs_insert" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "lane_pairs_update" ON public.rate_card_lane_pairs;
DROP POLICY IF EXISTS "lane_pairs_delete" ON public.rate_card_lane_pairs;

-- Lane pairs INSERT policy
CREATE POLICY "lane_pairs_insert" ON public.rate_card_lane_pairs
    FOR INSERT TO authenticated
    WITH CHECK (
        -- Check permission on the account
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        -- Or vendor can insert if they own the rate card
        EXISTS (
            SELECT 1 
            FROM rate_cards rc
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE rc.id = rate_card_lane_pairs.rate_card_id
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    );

-- Lane pairs UPDATE policy  
CREATE POLICY "lane_pairs_update" ON public.rate_card_lane_pairs
    FOR UPDATE TO authenticated
    USING (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_cards rc
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE rc.id = rate_card_lane_pairs.rate_card_id
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    )
    WITH CHECK (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_cards rc
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE rc.id = rate_card_lane_pairs.rate_card_id
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    );

-- Lane pairs DELETE policy
CREATE POLICY "lane_pairs_delete" ON public.rate_card_lane_pairs
    FOR DELETE TO authenticated
    USING (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_cards rc
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE rc.id = rate_card_lane_pairs.rate_card_id
            AND rc.approval_status = 'draft'
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    );

-- Similar policies for rate_card_charges
DROP POLICY IF EXISTS "charges_insert" ON public.rate_card_charges;
DROP POLICY IF EXISTS "charges_update" ON public.rate_card_charges;
DROP POLICY IF EXISTS "charges_delete" ON public.rate_card_charges;

-- Charges INSERT policy
CREATE POLICY "charges_insert" ON public.rate_card_charges
    FOR INSERT TO authenticated
    WITH CHECK (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_card_lane_pairs lp
            JOIN rate_cards rc ON rc.id = lp.rate_card_id
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE lp.id = rate_card_charges.lane_pair_id
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    );

-- Charges UPDATE policy
CREATE POLICY "charges_update" ON public.rate_card_charges
    FOR UPDATE TO authenticated
    USING (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_card_lane_pairs lp
            JOIN rate_cards rc ON rc.id = lp.rate_card_id
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE lp.id = rate_card_charges.lane_pair_id
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    )
    WITH CHECK (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_card_lane_pairs lp
            JOIN rate_cards rc ON rc.id = lp.rate_card_id
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE lp.id = rate_card_charges.lane_pair_id
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    );

-- Charges DELETE policy
CREATE POLICY "charges_delete" ON public.rate_card_charges
    FOR DELETE TO authenticated
    USING (
        has_permission(auth.uid(), account_id, 'rate_cards.manage'::app_permissions)
        OR
        EXISTS (
            SELECT 1 
            FROM rate_card_lane_pairs lp
            JOIN rate_cards rc ON rc.id = lp.rate_card_id
            JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
            WHERE lp.id = rate_card_charges.lane_pair_id
            AND rc.approval_status = 'draft'
            AND (
                vr.vendor_account_id = auth.uid()
                OR
                vr.vendor_account_id IN (
                    SELECT account_id 
                    FROM accounts_memberships 
                    WHERE user_id = auth.uid()
                )
            )
        )
    );