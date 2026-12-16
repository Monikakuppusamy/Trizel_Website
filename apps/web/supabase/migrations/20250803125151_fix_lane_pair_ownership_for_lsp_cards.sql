-- Fix lane pair and charge ownership for LSP-assigned rate cards
-- Lane pairs and charges should be owned by the LSP (vendor_account_id), not the customer

-- 1. First, let's identify and fix all incorrectly owned lane pairs
UPDATE rate_card_lane_pairs lp
SET account_id = rc.vendor_account_id
FROM rate_cards rc
WHERE lp.rate_card_id = rc.id
AND rc.vendor_account_id IS NOT NULL  -- This is an LSP-assigned card
AND lp.account_id = rc.account_id     -- Lane pair is incorrectly owned by customer
AND rc.vendor_account_id != rc.account_id; -- Ensure they're different accounts

-- 2. Fix the charges ownership too
UPDATE rate_card_charges rcc
SET account_id = rc.vendor_account_id
FROM rate_card_lane_pairs lp
INNER JOIN rate_cards rc ON rc.id = lp.rate_card_id
WHERE rcc.lane_pair_id = lp.id
AND rc.vendor_account_id IS NOT NULL  -- This is an LSP-assigned card
AND rcc.account_id = rc.account_id    -- Charge is incorrectly owned by customer
AND rc.vendor_account_id != rc.account_id; -- Ensure they're different accounts

-- 3. Create a function to ensure correct ownership when creating rate cards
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
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger for lane pairs
DROP TRIGGER IF EXISTS ensure_lane_pair_ownership_trigger ON rate_card_lane_pairs;
CREATE TRIGGER ensure_lane_pair_ownership_trigger
BEFORE INSERT ON rate_card_lane_pairs
FOR EACH ROW
EXECUTE FUNCTION ensure_correct_lane_pair_ownership();

-- 4. Create similar function for charges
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

-- Create trigger for charges
DROP TRIGGER IF EXISTS ensure_charge_ownership_trigger ON rate_card_charges;
CREATE TRIGGER ensure_charge_ownership_trigger
BEFORE INSERT ON rate_card_charges
FOR EACH ROW
EXECUTE FUNCTION ensure_correct_charge_ownership();

-- 5. Log the fixes for verification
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

-- 6. Grant permissions
GRANT EXECUTE ON FUNCTION ensure_correct_lane_pair_ownership() TO authenticated;
GRANT EXECUTE ON FUNCTION ensure_correct_charge_ownership() TO authenticated;

-- 7. Add helpful comments
COMMENT ON FUNCTION ensure_correct_lane_pair_ownership IS 'Ensures lane pairs for LSP-assigned rate cards are owned by the LSP account';
COMMENT ON FUNCTION ensure_correct_charge_ownership IS 'Ensures charges have the same ownership as their parent lane pair';