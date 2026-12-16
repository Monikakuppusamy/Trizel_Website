-- Fix RLS policies for rate_card_lane_pairs to handle LSP-assigned cards correctly

-- Drop existing policies
DROP POLICY IF EXISTS "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_lane_pairs_insert_policy" ON rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_lane_pairs_update_policy" ON rate_card_lane_pairs;
DROP POLICY IF EXISTS "rate_card_lane_pairs_delete_policy" ON rate_card_lane_pairs;
DROP POLICY IF EXISTS "spot_rates_view_policy" ON rate_card_lane_pairs;

-- Create new SELECT policy that properly handles LSP-assigned cards
CREATE POLICY "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
    -- Direct access through lane pair ownership
    has_role_on_account(account_id) 
    OR 
    -- Access through rate card ownership (customer or vendor)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND (
            -- Customer access
            has_role_on_account(rc.account_id) 
            OR 
            -- Vendor access (for vendor-submitted cards)
            EXISTS (
                SELECT 1 FROM vendor_relationships vr
                WHERE vr.id = rc.vendor_relationship_id
                AND vr.vendor_account_id IN (
                    SELECT am.account_id FROM accounts_memberships am
                    WHERE am.user_id = auth.uid()
                )
            )
            OR 
            -- LSP access (for LSP-assigned cards)
            (rc.vendor_account_id IS NOT NULL AND has_role_on_account(rc.vendor_account_id))
        )
    )
);

-- INSERT policy - allow if user has role on the account being inserted
CREATE POLICY "rate_card_lane_pairs_insert_policy" ON rate_card_lane_pairs
FOR INSERT TO authenticated
WITH CHECK (
    has_role_on_account(account_id)
);

-- UPDATE policy - allow if user has role on the account or is the LSP for assigned cards
CREATE POLICY "rate_card_lane_pairs_update_policy" ON rate_card_lane_pairs
FOR UPDATE TO authenticated
USING (
    has_role_on_account(account_id)
    OR
    -- LSP can update lane pairs for their assigned cards
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND has_role_on_account(rc.vendor_account_id)
    )
)
WITH CHECK (
    has_role_on_account(account_id)
    OR
    -- LSP can update lane pairs for their assigned cards
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND has_role_on_account(rc.vendor_account_id)
    )
);

-- DELETE policy - allow if user has role on the account or is the LSP for assigned cards
CREATE POLICY "rate_card_lane_pairs_delete_policy" ON rate_card_lane_pairs
FOR DELETE TO authenticated
USING (
    has_role_on_account(account_id)
    OR
    -- LSP can delete lane pairs for their assigned cards
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND has_role_on_account(rc.vendor_account_id)
    )
);

-- Recreate spot rates policy
CREATE POLICY "spot_rates_view_policy" ON rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
    lane_type = 'spot' 
    AND (
        -- Customer can view their spot rates
        auth.uid() IN (
            SELECT user_id FROM accounts_memberships
            WHERE account_id = rate_card_lane_pairs.customer_account_id
        )
        OR
        -- Account owner can view spot rates
        auth.uid() IN (
            SELECT user_id FROM accounts_memberships
            WHERE account_id = (
                SELECT account_id FROM rate_cards
                WHERE id = rate_card_lane_pairs.rate_card_id
            )
        )
        OR
        -- LSP can view spot rates for their assigned cards
        EXISTS (
            SELECT 1 FROM rate_cards rc
            WHERE rc.id = rate_card_lane_pairs.rate_card_id
            AND rc.vendor_account_id IS NOT NULL
            AND has_role_on_account(rc.vendor_account_id)
        )
    )
);

-- Add comment
COMMENT ON POLICY "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs IS 
'Allows viewing lane pairs if user has access to the lane pair account, rate card customer account, or rate card vendor account (for LSP-assigned cards)';