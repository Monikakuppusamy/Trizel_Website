-- Add bidirectional LSP permissions to existing RLS policies for rate_card_lane_pairs
-- This ensures both LSP and customer can see lane pairs for LSP-assigned rate cards

-- Update SELECT policy to include bidirectional access
DROP POLICY IF EXISTS "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
    -- 1. Direct access through lane pair ownership
    has_role_on_account(account_id) 
    OR 
    -- 2. Access through rate card (existing logic)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND (
            -- Customer access to their rate cards
            has_role_on_account(rc.account_id) 
            OR 
            -- Vendor access through vendor relationships
            EXISTS (
                SELECT 1 FROM vendor_relationships vr
                WHERE vr.id = rc.vendor_relationship_id
                AND vr.vendor_account_id IN (
                    SELECT am.account_id FROM accounts_memberships am
                    WHERE am.user_id = auth.uid()
                )
            )
            OR 
            -- LSP access to cards they've assigned
            (rc.vendor_account_id IS NOT NULL AND has_role_on_account(rc.vendor_account_id))
        )
    )
    OR
    -- 3. BIDIRECTIONAL: When lane pair is owned by LSP but user is the customer
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id = rate_card_lane_pairs.account_id  -- Lane pair owned by LSP
        AND has_role_on_account(rc.account_id)  -- User is the customer
    )
    OR
    -- 4. BIDIRECTIONAL: When lane pair is owned by customer but user is the LSP
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.account_id = rate_card_lane_pairs.account_id  -- Lane pair owned by customer
        AND rc.vendor_account_id IS NOT NULL
        AND has_role_on_account(rc.vendor_account_id)  -- User is the LSP
    )
);

-- Update UPDATE policy to include LSP permissions
DROP POLICY IF EXISTS "rate_card_lane_pairs_update_policy" ON rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_update_policy" ON rate_card_lane_pairs
FOR UPDATE TO authenticated
USING (
    -- Direct ownership
    has_role_on_account(account_id)
    OR
    -- LSP can update lane pairs for their assigned cards (regardless of ownership)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND has_role_on_account(rc.vendor_account_id)
    )
);

-- Update DELETE policy to include LSP permissions
DROP POLICY IF EXISTS "rate_card_lane_pairs_delete_policy" ON rate_card_lane_pairs;

CREATE POLICY "rate_card_lane_pairs_delete_policy" ON rate_card_lane_pairs
FOR DELETE TO authenticated
USING (
    -- Direct ownership
    has_role_on_account(account_id)
    OR
    -- LSP can delete lane pairs for their assigned cards (regardless of ownership)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND has_role_on_account(rc.vendor_account_id)
    )
);

-- Update spot rates policy to include LSP access
DROP POLICY IF EXISTS "spot_rates_view_policy" ON rate_card_lane_pairs;

CREATE POLICY "spot_rates_view_policy" ON rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
    lane_type = 'spot' 
    AND (
        -- Customer access
        auth.uid() IN (
            SELECT user_id FROM accounts_memberships
            WHERE account_id = rate_card_lane_pairs.customer_account_id
        )
        OR
        -- Account owner access
        auth.uid() IN (
            SELECT user_id FROM accounts_memberships
            WHERE account_id = (
                SELECT account_id FROM rate_cards
                WHERE id = rate_card_lane_pairs.rate_card_id
            )
        )
        OR
        -- LSP access for spot rates on their assigned cards
        EXISTS (
            SELECT 1 FROM rate_cards rc
            WHERE rc.id = rate_card_lane_pairs.rate_card_id
            AND rc.vendor_account_id IS NOT NULL
            AND has_role_on_account(rc.vendor_account_id)
        )
    )
);

-- Add helpful comment
COMMENT ON POLICY "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs IS 
'Bidirectional access: LSPs can see lane pairs for cards they assigned, customers can see lane pairs for cards assigned to them, regardless of lane pair ownership';