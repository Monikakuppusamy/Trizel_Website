-- Comprehensive fix for rate card lane pair visibility and ownership issues
-- This migration combines all the fixes for LSP-assigned rate cards

-- 1. Fix any existing incorrect lane pairs and charges ownership
UPDATE rate_card_lane_pairs lp
SET account_id = rc.vendor_account_id
FROM rate_cards rc
WHERE lp.rate_card_id = rc.id
AND rc.vendor_account_id IS NOT NULL
AND lp.account_id = rc.account_id
AND rc.vendor_account_id != rc.account_id;

UPDATE rate_card_charges rcc
SET account_id = lp.account_id
FROM rate_card_lane_pairs lp
WHERE rcc.lane_pair_id = lp.id
AND rcc.account_id != lp.account_id;

-- 2. Update/Create trigger to ensure correct ownership on INSERT and UPDATE
DROP TRIGGER IF EXISTS ensure_lane_pair_ownership_trigger ON rate_card_lane_pairs;

CREATE OR REPLACE FUNCTION ensure_correct_lane_pair_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_rate_card RECORD;
BEGIN
    -- Get the rate card details
    SELECT * INTO v_rate_card
    FROM rate_cards
    WHERE id = NEW.rate_card_id;
    
    -- If this is an LSP-assigned rate card, ensure lane pair is owned by LSP
    IF v_rate_card.vendor_account_id IS NOT NULL THEN
        NEW.account_id := v_rate_card.vendor_account_id;
        RAISE NOTICE 'Setting lane pair account_id to vendor_account_id: %', v_rate_card.vendor_account_id;
    END IF;
    
    RETURN NEW;
END;
$$;

CREATE TRIGGER ensure_lane_pair_ownership_trigger
BEFORE INSERT OR UPDATE OF account_id ON rate_card_lane_pairs
FOR EACH ROW
EXECUTE FUNCTION ensure_correct_lane_pair_ownership();

-- 3. Create trigger to ensure correct charge ownership
DROP TRIGGER IF EXISTS ensure_charge_ownership_trigger ON rate_card_charges;

CREATE OR REPLACE FUNCTION ensure_correct_charge_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_lane_pair RECORD;
BEGIN
    -- Get the lane pair's account_id
    SELECT account_id INTO v_lane_pair
    FROM rate_card_lane_pairs
    WHERE id = NEW.lane_pair_id;
    
    -- Ensure charge has same ownership as lane pair
    IF v_lane_pair.account_id IS NOT NULL THEN
        NEW.account_id := v_lane_pair.account_id;
    END IF;
    
    RETURN NEW;
END;
$$;

CREATE TRIGGER ensure_charge_ownership_trigger
BEFORE INSERT OR UPDATE OF account_id ON rate_card_charges
FOR EACH ROW
EXECUTE FUNCTION ensure_correct_charge_ownership();

-- 4. Create trigger to fix ownership after rate card updates (defensive programming)
CREATE OR REPLACE FUNCTION fix_lane_pair_ownership_after_update()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    -- If this is an LSP-assigned rate card, fix any incorrectly owned lane pairs
    IF NEW.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != NEW.account_id THEN
        -- Fix lane pairs
        UPDATE rate_card_lane_pairs
        SET account_id = NEW.vendor_account_id
        WHERE rate_card_id = NEW.id
        AND account_id = NEW.account_id;
        
        -- Fix charges
        UPDATE rate_card_charges rcc
        SET account_id = lp.account_id
        FROM rate_card_lane_pairs lp
        WHERE rcc.lane_pair_id = lp.id
        AND lp.rate_card_id = NEW.id
        AND rcc.account_id != lp.account_id;
    END IF;
    
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS fix_lane_pair_ownership_after_update_trigger ON rate_cards;
CREATE TRIGGER fix_lane_pair_ownership_after_update_trigger
AFTER UPDATE ON rate_cards
FOR EACH ROW
EXECUTE FUNCTION fix_lane_pair_ownership_after_update();

-- 5. Update RLS policies for bidirectional access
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

-- 6. Grant necessary permissions
GRANT EXECUTE ON FUNCTION ensure_correct_lane_pair_ownership() TO authenticated;
GRANT EXECUTE ON FUNCTION ensure_correct_charge_ownership() TO authenticated;
GRANT EXECUTE ON FUNCTION fix_lane_pair_ownership_after_update() TO authenticated;

-- 7. Add helpful comments
COMMENT ON FUNCTION ensure_correct_lane_pair_ownership IS 'Ensures lane pairs for LSP-assigned rate cards are owned by the LSP account';
COMMENT ON FUNCTION ensure_correct_charge_ownership IS 'Ensures charges have the same ownership as their parent lane pair';
COMMENT ON FUNCTION fix_lane_pair_ownership_after_update IS 'Fixes lane pair ownership after rate card updates when server action sets wrong account_id';
COMMENT ON POLICY "rate_card_lane_pairs_select_policy" ON rate_card_lane_pairs IS 
'Bidirectional access: LSPs can see lane pairs for cards they assigned, customers can see lane pairs for cards assigned to them, regardless of lane pair ownership';

-- 8. Log the fixes for verification
DO $$
DECLARE
    v_fixed_lane_pairs INTEGER;
    v_fixed_charges INTEGER;
BEGIN
    -- Count how many lane pairs were fixed
    SELECT COUNT(*) INTO v_fixed_lane_pairs
    FROM rate_card_lane_pairs lp
    INNER JOIN rate_cards rc ON rc.id = lp.rate_card_id
    WHERE rc.vendor_account_id IS NOT NULL
    AND lp.account_id = rc.vendor_account_id;
    
    -- Count how many charges were fixed
    SELECT COUNT(*) INTO v_fixed_charges
    FROM rate_card_charges rcc
    INNER JOIN rate_card_lane_pairs lp ON lp.id = rcc.lane_pair_id
    INNER JOIN rate_cards rc ON rc.id = lp.rate_card_id
    WHERE rc.vendor_account_id IS NOT NULL
    AND rcc.account_id = rc.vendor_account_id;
    
    RAISE NOTICE 'Fixed ownership for % lane pairs and % charges', v_fixed_lane_pairs, v_fixed_charges;
END;
$$;