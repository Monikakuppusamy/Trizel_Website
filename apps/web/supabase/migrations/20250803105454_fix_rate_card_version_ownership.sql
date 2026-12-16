-- Fix rate card version ownership issues
-- Ensure lane pairs and charges maintain LSP ownership when creating versions

-- 1. First, let's check if there are any versioned rate cards with incorrect ownership
CREATE OR REPLACE FUNCTION check_rate_card_ownership_consistency()
RETURNS TABLE (
    rate_card_id UUID,
    rate_card_name TEXT,
    version_number INTEGER,
    rate_card_owner TEXT,
    lane_pair_owner TEXT,
    ownership_correct BOOLEAN
)
LANGUAGE sql
STABLE
AS $$
    SELECT 
        rc.id as rate_card_id,
        rc.rate_card_name,
        rc.version_number,
        a1.name as rate_card_owner,
        a2.name as lane_pair_owner,
        -- For LSP-assigned cards, rate card should be owned by customer, lane pairs by LSP
        CASE 
            WHEN rc.vendor_account_id IS NOT NULL THEN 
                rc.account_id != lp.account_id -- Should be different
            ELSE 
                true -- For other cases, we don't check
        END as ownership_correct
    FROM rate_cards rc
    LEFT JOIN rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
    LEFT JOIN accounts a1 ON a1.id = rc.account_id
    LEFT JOIN accounts a2 ON a2.id = lp.account_id
    WHERE rc.version_number > 1 -- Only check versions
    AND lp.id IS NOT NULL
    GROUP BY rc.id, rc.rate_card_name, rc.version_number, a1.name, a2.name, lp.account_id;
$$;

-- 2. Fix any existing version ownership issues
-- This will update lane pairs and charges to use the vendor_account_id (LSP) instead of customer account
DO $$
DECLARE
    v_fix_count INTEGER := 0;
    v_rate_card RECORD;
BEGIN
    -- Find versioned rate cards with incorrect ownership
    FOR v_rate_card IN 
        SELECT DISTINCT rc.id, rc.vendor_account_id, rc.account_id
        FROM rate_cards rc
        INNER JOIN rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
        WHERE rc.version_number > 1
        AND rc.vendor_account_id IS NOT NULL
        AND lp.account_id = rc.account_id -- Lane pairs incorrectly owned by customer
    LOOP
        -- Fix lane pairs ownership
        UPDATE rate_card_lane_pairs
        SET account_id = v_rate_card.vendor_account_id
        WHERE rate_card_id = v_rate_card.id
        AND account_id = v_rate_card.account_id;
        
        -- Fix charges ownership
        UPDATE rate_card_charges
        SET account_id = v_rate_card.vendor_account_id
        WHERE lane_pair_id IN (
            SELECT id FROM rate_card_lane_pairs 
            WHERE rate_card_id = v_rate_card.id
        )
        AND account_id = v_rate_card.account_id;
        
        v_fix_count := v_fix_count + 1;
    END LOOP;
    
    RAISE NOTICE 'Fixed ownership for % versioned rate cards', v_fix_count;
END;
$$;

-- 3. Add a safety check to the versioning function
-- This ensures lane pairs maintain correct ownership
CREATE OR REPLACE FUNCTION validate_rate_card_ownership()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_parent_card RECORD;
BEGIN
    -- Only check for versions (not original rate cards)
    IF NEW.parent_rate_card_id IS NOT NULL AND NEW.vendor_account_id IS NOT NULL THEN
        -- Get the parent card
        SELECT * INTO v_parent_card
        FROM rate_cards
        WHERE id = NEW.parent_rate_card_id;
        
        -- Ensure vendor_account_id is preserved from parent
        IF v_parent_card.vendor_account_id IS NOT NULL AND NEW.vendor_account_id != v_parent_card.vendor_account_id THEN
            NEW.vendor_account_id := v_parent_card.vendor_account_id;
            RAISE NOTICE 'Corrected vendor_account_id for version to match parent';
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Create trigger to validate ownership on rate card insert/update
DROP TRIGGER IF EXISTS validate_rate_card_ownership_trigger ON rate_cards;
CREATE TRIGGER validate_rate_card_ownership_trigger
BEFORE INSERT OR UPDATE ON rate_cards
FOR EACH ROW
EXECUTE FUNCTION validate_rate_card_ownership();

-- 4. Create a helper view to monitor ownership patterns
CREATE OR REPLACE VIEW rate_card_ownership_monitor AS
SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.version_number,
    rc.approval_status,
    CASE 
        WHEN rc.vendor_account_id IS NOT NULL THEN 'LSP-Assigned'
        WHEN rc.vendor_relationship_id IS NOT NULL THEN 'Vendor-Created'
        ELSE 'Direct'
    END as card_type,
    a1.name as rate_card_owner,
    a2.name as lane_pair_owner,
    rc.account_id = lp.account_id as same_owner,
    COUNT(DISTINCT lp.id) as lane_pair_count
FROM rate_cards rc
LEFT JOIN rate_card_lane_pairs lp ON lp.rate_card_id = rc.id
LEFT JOIN accounts a1 ON a1.id = rc.account_id
LEFT JOIN accounts a2 ON a2.id = lp.account_id
GROUP BY rc.id, rc.rate_card_id, rc.rate_card_name, rc.version_number, 
         rc.approval_status, rc.vendor_account_id, rc.vendor_relationship_id,
         a1.name, a2.name, lp.account_id;

-- Grant permissions
GRANT SELECT ON rate_card_ownership_monitor TO authenticated;
GRANT EXECUTE ON FUNCTION check_rate_card_ownership_consistency() TO authenticated;
GRANT EXECUTE ON FUNCTION validate_rate_card_ownership() TO authenticated;

-- Add helpful comments
COMMENT ON VIEW rate_card_ownership_monitor IS 
'Monitors rate card ownership patterns to ensure LSP-assigned cards maintain proper ownership structure';

COMMENT ON FUNCTION check_rate_card_ownership_consistency IS 
'Checks if versioned rate cards have correct ownership (customer owns card, LSP owns lane pairs)';

COMMENT ON FUNCTION validate_rate_card_ownership IS 
'Ensures rate card versions maintain the same vendor_account_id as their parent';