-- Final Migration: Complete Carriers Global Conversion
-- This migration ensures carriers are properly converted to global and handles any remaining issues

DO $$
BEGIN
    -- Check if carriers table exists and has account_id column
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'carriers'
    ) AND EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'carriers' AND column_name = 'account_id'
    ) THEN
        
        RAISE NOTICE 'Converting carriers table to global...';
        
        -- Drop old RLS policies that reference account_id
        DROP POLICY IF EXISTS "carriers_select" ON public.carriers;
        DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;
        DROP POLICY IF EXISTS "carriers_update" ON public.carriers;
        DROP POLICY IF EXISTS "carriers_delete" ON public.carriers;
        
        -- Remove foreign key constraint and account_id column
        ALTER TABLE public.carriers DROP CONSTRAINT IF EXISTS carriers_account_id_fkey;
        ALTER TABLE public.carriers DROP COLUMN IF EXISTS account_id;
        
        -- Add carrier_code column if it doesn't exist
        IF NOT EXISTS (
            SELECT 1 FROM information_schema.columns 
            WHERE table_schema = 'public' AND table_name = 'carriers' AND column_name = 'carrier_code'
        ) THEN
            ALTER TABLE public.carriers ADD COLUMN carrier_code VARCHAR(10);
            
            -- Populate carrier_code with generated values for existing records
            UPDATE public.carriers 
            SET carrier_code = LEFT(UPPER(REPLACE(carrier_name, ' ', '')), 3) || ROW_NUMBER() OVER()::text
            WHERE carrier_code IS NULL;
            
            -- Make carrier_code NOT NULL and unique
            ALTER TABLE public.carriers ALTER COLUMN carrier_code SET NOT NULL;
            ALTER TABLE public.carriers ADD CONSTRAINT carriers_carrier_code_unique UNIQUE (carrier_code);
        END IF;
        
        -- Create new global RLS policies
        CREATE POLICY "carriers_select" ON public.carriers FOR SELECT TO authenticated USING (true);
        
        CREATE POLICY "carriers_insert" ON public.carriers FOR INSERT TO authenticated 
        WITH CHECK (public.is_super_admin());
        
        CREATE POLICY "carriers_update" ON public.carriers FOR UPDATE TO authenticated 
        USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());
        
        CREATE POLICY "carriers_delete" ON public.carriers FOR DELETE TO authenticated 
        USING (public.is_super_admin());
        
        -- Update table comment
        COMMENT ON TABLE public.carriers IS 'Global carriers table - managed by super admins only';
        
        RAISE NOTICE 'Carriers table successfully converted to global';
        
    ELSE
        RAISE NOTICE 'Carriers table already global or does not exist';
    END IF;
    
    -- Admin role handling moved to separate migration or seed
    
END $$; 