-- Fix lane pair ownership in updateRateCard action
-- The server action is incorrectly setting account_id for LSP-assigned rate cards

-- First, fix any existing incorrect lane pairs
UPDATE rate_card_lane_pairs lp
SET account_id = rc.vendor_account_id
FROM rate_cards rc
WHERE lp.rate_card_id = rc.id
AND rc.vendor_account_id IS NOT NULL
AND lp.account_id = rc.account_id
AND rc.vendor_account_id != rc.account_id;

-- Also fix charges
UPDATE rate_card_charges rcc
SET account_id = lp.account_id
FROM rate_card_lane_pairs lp
WHERE rcc.lane_pair_id = lp.id
AND rcc.account_id != lp.account_id;

-- Create a function to fix ownership after rate card updates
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

-- Create trigger to fix ownership after rate card updates
DROP TRIGGER IF EXISTS fix_lane_pair_ownership_after_update_trigger ON rate_cards;
CREATE TRIGGER fix_lane_pair_ownership_after_update_trigger
AFTER UPDATE ON rate_cards
FOR EACH ROW
EXECUTE FUNCTION fix_lane_pair_ownership_after_update();

-- Grant permissions
GRANT EXECUTE ON FUNCTION fix_lane_pair_ownership_after_update() TO authenticated;

-- Add helpful comment
COMMENT ON FUNCTION fix_lane_pair_ownership_after_update IS 'Fixes lane pair ownership after rate card updates when server action sets wrong account_id';