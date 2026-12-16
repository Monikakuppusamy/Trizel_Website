-- Fix vendor_account join issue in rate cards query
-- This adds a comment to help debug why vendor_account joins might fail

-- Check if there are any rate cards with vendor_account_id that don't have corresponding accounts
DO $$
DECLARE
    orphaned_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO orphaned_count
    FROM public.rate_cards rc
    WHERE rc.vendor_account_id IS NOT NULL
    AND NOT EXISTS (
        SELECT 1 FROM public.accounts a 
        WHERE a.id = rc.vendor_account_id
    );
    
    IF orphaned_count > 0 THEN
        RAISE NOTICE 'Found % rate cards with vendor_account_id that do not have corresponding accounts', orphaned_count;
    END IF;
END $$;

-- Add comment to help developers understand the vendor_account relationship
COMMENT ON COLUMN public.rate_cards.vendor_account_id IS 'References the LSP account that created this rate card. Used for LSP-to-customer rate card assignments.';

-- Ensure proper indexes exist for the join
CREATE INDEX IF NOT EXISTS idx_rate_cards_vendor_account_id ON public.rate_cards(vendor_account_id);

-- Note: The join might fail due to RLS policies on the accounts table
-- When joining rate_cards to accounts via vendor_account_id, 
-- ensure the user has read access to the vendor account