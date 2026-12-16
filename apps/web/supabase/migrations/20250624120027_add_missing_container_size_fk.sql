-- Fix orphaned container_size_id values before adding foreign key constraint

-- First, let's check if there are any orphaned container_size_id values
DO $$
DECLARE
    orphaned_count INTEGER;
BEGIN
    -- Count orphaned records
    SELECT COUNT(*)
    INTO orphaned_count
    FROM public.rate_card_lane_pairs rclp
    WHERE rclp.container_size_id IS NOT NULL
    AND NOT EXISTS (
        SELECT 1
        FROM public.container_sizes cs
        WHERE cs.id = rclp.container_size_id
    );

    IF orphaned_count > 0 THEN
        -- Option 1: Set orphaned container_size_id to NULL
        UPDATE public.rate_card_lane_pairs
        SET container_size_id = NULL
        WHERE container_size_id IS NOT NULL
        AND NOT EXISTS (
            SELECT 1
            FROM public.container_sizes cs
            WHERE cs.id = rate_card_lane_pairs.container_size_id
        );
        
        RAISE NOTICE 'Updated % orphaned container_size_id values to NULL', orphaned_count;
    END IF;
END $$;

-- Now we can safely add the foreign key constraint
-- First check if the constraint already exists
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE constraint_name = 'rate_card_lane_pairs_container_size_id_fkey'
        AND table_name = 'rate_card_lane_pairs'
        AND constraint_type = 'FOREIGN KEY'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs
        ADD CONSTRAINT rate_card_lane_pairs_container_size_id_fkey 
        FOREIGN KEY (container_size_id) 
        REFERENCES public.container_sizes(id)
        ON DELETE SET NULL; -- Set to NULL if container size is deleted
    END IF;
END $$;