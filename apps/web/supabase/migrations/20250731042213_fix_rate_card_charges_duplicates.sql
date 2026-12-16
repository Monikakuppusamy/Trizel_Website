-- Fix duplicate rate card charges before applying unique constraints
-- This migration cleans up duplicate records that would violate the unique constraint

-- First, let's identify and log the duplicates for review
DO $$
DECLARE
    duplicate_count INTEGER;
BEGIN
    -- Count duplicates
    SELECT COUNT(*) INTO duplicate_count
    FROM (
        SELECT lane_pair_id, charge_code_id, COALESCE(uom, '') as uom, COUNT(*)
        FROM public.rate_card_charges
        WHERE charge_code_id IS NOT NULL
        GROUP BY lane_pair_id, charge_code_id, COALESCE(uom, '')
        HAVING COUNT(*) > 1
    ) duplicates;
    
    RAISE NOTICE 'Found % duplicate rate card charge records', duplicate_count;
END $$;

-- Clean up duplicates by keeping the most recent record for each combination
-- We'll use a CTE to identify duplicates and delete the older ones
WITH duplicates AS (
    SELECT 
        id,
        lane_pair_id,
        charge_code_id,
        COALESCE(uom, '') as uom,
        created_at,
        ROW_NUMBER() OVER (
            PARTITION BY lane_pair_id, charge_code_id, COALESCE(uom, '')
            ORDER BY created_at DESC
        ) as rn
    FROM public.rate_card_charges
    WHERE charge_code_id IS NOT NULL
),
duplicates_to_delete AS (
    SELECT id
    FROM duplicates
    WHERE rn > 1
)
DELETE FROM public.rate_card_charges
WHERE id IN (SELECT id FROM duplicates_to_delete);

-- Log the cleanup results
DO $$
DECLARE
    remaining_count INTEGER;
BEGIN
    SELECT COUNT(*) INTO remaining_count
    FROM public.rate_card_charges
    WHERE charge_code_id IS NOT NULL;
    
    RAISE NOTICE 'After cleanup: % rate card charge records remain', remaining_count;
END $$;
