-- Migration: Make carriers table global (simple version)
-- This migration makes the carriers table global by removing account_id dependency

-- 1. Check if carriers table exists and has account_id column
DO $$
BEGIN
    -- Only proceed if carriers table exists and has account_id column
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'carriers'
    ) AND EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'carriers' AND column_name = 'account_id'
    ) THEN
        
        -- Drop old RLS policies that reference account_id
        DROP POLICY IF EXISTS "carriers_select" ON public.carriers;
        DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;
        DROP POLICY IF EXISTS "carriers_update" ON public.carriers;
        DROP POLICY IF EXISTS "carriers_delete" ON public.carriers;
        
        -- Drop foreign key constraint
        ALTER TABLE public.carriers DROP CONSTRAINT IF EXISTS carriers_account_id_fkey;
        
        -- Drop the account_id column
        ALTER TABLE public.carriers DROP COLUMN account_id;
        
        -- Add carrier_code column if it doesn't exist
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'public' AND table_name = 'carriers' AND column_name = 'carrier_code'
        ) THEN
            ALTER TABLE public.carriers ADD COLUMN carrier_code varchar(50);
            
            -- Update existing records to have carrier_code
            UPDATE public.carriers 
            SET carrier_code = COALESCE(carrier_code, UPPER(LEFT(REPLACE(carrier_name, ' ', ''), 3)) || '_' || id::text)
            WHERE carrier_code IS NULL OR carrier_code = '';
            
            -- Make carrier_code NOT NULL and unique
            ALTER TABLE public.carriers ALTER COLUMN carrier_code SET NOT NULL;
            ALTER TABLE public.carriers ADD CONSTRAINT carriers_carrier_code_unique UNIQUE (carrier_code);
        END IF;
        
        -- Remove old index on account_id if it exists
        DROP INDEX IF EXISTS idx_carriers_account_id;
        
        -- Enable RLS
        ALTER TABLE public.carriers ENABLE ROW LEVEL SECURITY;
        
        -- Create new global RLS policies
        CREATE POLICY "carriers_select" ON public.carriers 
        FOR SELECT TO authenticated USING (true);
        
        CREATE POLICY "carriers_insert" ON public.carriers 
        FOR INSERT TO authenticated WITH CHECK (public.is_super_admin());
        
        CREATE POLICY "carriers_update" ON public.carriers 
        FOR UPDATE TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
        
        CREATE POLICY "carriers_delete" ON public.carriers 
        FOR DELETE TO authenticated USING (public.is_super_admin());
        
        -- Update table comment
        COMMENT ON TABLE public.carriers IS 'Freight carriers (shipping lines, airlines, trucking companies) - global list managed by super admins';
        
        RAISE NOTICE 'Carriers table successfully converted to global';
        
    ELSE
        RAISE NOTICE 'Carriers table does not exist or already converted to global';
    END IF;
END $$; 