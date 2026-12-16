-- Fix rate card lane pair visibility issues comprehensively
-- This ensures lane pairs are always visible regardless of how they're created

-- 1. Create a view that handles lane pair visibility correctly
CREATE OR REPLACE VIEW rate_card_lane_pairs_with_access AS
SELECT 
    lp.*,
    rc.account_id as rate_card_customer_id,
    rc.vendor_account_id as rate_card_vendor_id
FROM rate_card_lane_pairs lp
JOIN rate_cards rc ON rc.id = lp.rate_card_id
WHERE 
    -- Allow access if user's account matches any of these:
    -- 1. The lane pair account (direct ownership)
    lp.account_id = auth.uid() 
    OR lp.account_id IN (
        SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
    )
    -- 2. The rate card customer account
    OR rc.account_id = auth.uid()
    OR rc.account_id IN (
        SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
    )
    -- 3. The rate card vendor account (for LSP-assigned cards)
    OR rc.vendor_account_id = auth.uid()
    OR rc.vendor_account_id IN (
        SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
    )
    -- 4. User has role on any of these accounts
    OR public.has_role_on_account(lp.account_id)
    OR public.has_role_on_account(rc.account_id)
    OR (rc.vendor_account_id IS NOT NULL AND public.has_role_on_account(rc.vendor_account_id));

-- Grant access to the view
GRANT SELECT ON rate_card_lane_pairs_with_access TO authenticated;

-- 2. Update the trigger to handle both INSERT and UPDATE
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

-- 3. Fix the updateRateCard query logic
-- Create a function that returns the correct account_id for querying lane pairs
CREATE OR REPLACE FUNCTION get_lane_pair_account_for_rate_card(
    p_rate_card_id UUID,
    p_current_account_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_rate_card RECORD;
BEGIN
    -- Get rate card details
    SELECT 
        account_id,
        vendor_account_id
    INTO v_rate_card
    FROM rate_cards
    WHERE id = p_rate_card_id;
    
    -- If this is an LSP-assigned rate card, use vendor_account_id
    IF v_rate_card.vendor_account_id IS NOT NULL THEN
        RETURN v_rate_card.vendor_account_id;
    END IF;
    
    -- Otherwise use the rate card's account_id
    RETURN v_rate_card.account_id;
END;
$$;

GRANT EXECUTE ON FUNCTION get_lane_pair_account_for_rate_card(UUID, UUID) TO authenticated;

-- 4. Create RLS policies that allow proper access
-- First, ensure existing policies don't block access
DO $$
BEGIN
    -- Drop existing restrictive policies if they exist
    DROP POLICY IF EXISTS "lane_pairs_select" ON rate_card_lane_pairs;
    DROP POLICY IF EXISTS "lane_pairs_insert" ON rate_card_lane_pairs;
    DROP POLICY IF EXISTS "lane_pairs_update" ON rate_card_lane_pairs;
    DROP POLICY IF EXISTS "lane_pairs_delete" ON rate_card_lane_pairs;
EXCEPTION
    WHEN undefined_object THEN
        NULL;
END $$;

-- Create new comprehensive policies
CREATE POLICY "lane_pairs_select_policy" ON rate_card_lane_pairs
FOR SELECT TO authenticated
USING (
    -- Can see if you own the lane pair
    account_id IN (
        SELECT a.id FROM accounts a 
        WHERE a.primary_owner_user_id = auth.uid() 
        OR public.has_role_on_account(a.id)
    )
    OR
    -- Can see if you own the rate card (customer or vendor)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND (
            rc.account_id IN (
                SELECT a.id FROM accounts a 
                WHERE a.primary_owner_user_id = auth.uid() 
                OR public.has_role_on_account(a.id)
            )
            OR 
            rc.vendor_account_id IN (
                SELECT a.id FROM accounts a 
                WHERE a.primary_owner_user_id = auth.uid() 
                OR public.has_role_on_account(a.id)
            )
        )
    )
);

CREATE POLICY "lane_pairs_insert_policy" ON rate_card_lane_pairs
FOR INSERT TO authenticated
WITH CHECK (
    -- Can insert if you have role on the account
    public.has_role_on_account(account_id)
);

CREATE POLICY "lane_pairs_update_policy" ON rate_card_lane_pairs
FOR UPDATE TO authenticated
USING (
    -- Can update if you have role on the account
    public.has_role_on_account(account_id)
    OR
    -- Can update if you own the rate card (LSP updating assigned cards)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND public.has_role_on_account(rc.vendor_account_id)
    )
);

CREATE POLICY "lane_pairs_delete_policy" ON rate_card_lane_pairs
FOR DELETE TO authenticated
USING (
    -- Can delete if you have role on the account
    public.has_role_on_account(account_id)
    OR
    -- Can delete if you own the rate card (LSP deleting from assigned cards)
    EXISTS (
        SELECT 1 FROM rate_cards rc
        WHERE rc.id = rate_card_lane_pairs.rate_card_id
        AND rc.vendor_account_id IS NOT NULL
        AND public.has_role_on_account(rc.vendor_account_id)
    )
);

-- 5. Add helpful comments
COMMENT ON VIEW rate_card_lane_pairs_with_access IS 'View that ensures proper visibility of lane pairs across customer and vendor accounts';
COMMENT ON FUNCTION get_lane_pair_account_for_rate_card IS 'Returns the correct account_id to use when querying lane pairs for a rate card';
COMMENT ON FUNCTION ensure_correct_lane_pair_ownership IS 'Ensures lane pairs for LSP-assigned rate cards are owned by the LSP account';