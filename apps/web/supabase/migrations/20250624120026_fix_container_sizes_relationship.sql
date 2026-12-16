-- Fix container_sizes relationship for rate_card_lane_pairs
-- Just a comment to ensure the foreign key relationship is recognized by PostgREST

-- The foreign key constraints already exist from the rate_card_schema_redesign migration
-- This migration is just to ensure PostgREST cache is refreshed

-- Verify the foreign key constraints exist
DO $$
BEGIN
    -- Check container_size_id foreign key
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.table_constraints tc
        WHERE tc.table_name = 'rate_card_lane_pairs' 
        AND tc.constraint_type = 'FOREIGN KEY'
        AND tc.constraint_name LIKE '%container_size%'
    ) THEN
        RAISE NOTICE 'Warning: container_size_id foreign key not found';
    ELSE
        RAISE NOTICE 'Container size foreign key exists';
    END IF;

    -- Check container_type_id foreign key
    IF NOT EXISTS (
        SELECT 1 
        FROM information_schema.table_constraints tc
        WHERE tc.table_name = 'rate_card_lane_pairs' 
        AND tc.constraint_type = 'FOREIGN KEY'
        AND tc.constraint_name LIKE '%container_type%'
    ) THEN
        RAISE NOTICE 'Warning: container_type_id foreign key not found';
    ELSE
        RAISE NOTICE 'Container type foreign key exists';
    END IF;
END $$;

-- Force PostgREST to reload schema cache by making a harmless change
COMMENT ON TABLE public.rate_card_lane_pairs IS 'Lane pairs for rate cards with container specifications';