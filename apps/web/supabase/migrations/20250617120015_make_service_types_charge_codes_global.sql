-- =====================================================
-- MAKE SERVICE TYPES AND CHARGE CODES GLOBAL MIGRATION
-- Remove account_id from service_types and charge_codes tables
-- Update RLS policies to allow global access
-- =====================================================

-- 1. BACKUP EXISTING DATA (in case rollback is needed)
-- This creates temporary backup tables with current data
CREATE TABLE IF NOT EXISTS public.service_types_backup AS 
SELECT * FROM public.service_types;

CREATE TABLE IF NOT EXISTS public.charge_codes_backup AS 
SELECT * FROM public.charge_codes;

-- 2. DROP EXISTING RLS POLICIES FOR SERVICE_TYPES
DROP POLICY IF EXISTS "service_types_select" ON public.service_types;
DROP POLICY IF EXISTS "service_types_insert" ON public.service_types;
DROP POLICY IF EXISTS "service_types_update" ON public.service_types;
DROP POLICY IF EXISTS "service_types_delete" ON public.service_types;

-- 3. TEMPORARILY DISABLE RLS TO MODIFY TABLES
ALTER TABLE public.service_types DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.charge_codes DISABLE ROW LEVEL SECURITY;

-- 4. DROP ACCOUNT_ID CONSTRAINTS AND INDEXES
-- Drop foreign key constraints
ALTER TABLE public.service_types DROP CONSTRAINT IF EXISTS service_types_account_id_fkey;
DROP INDEX IF EXISTS idx_service_types_account_id;

-- For charge_codes (if account_id exists)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'charge_codes' 
        AND column_name = 'account_id'
    ) THEN
        ALTER TABLE public.charge_codes DROP CONSTRAINT IF EXISTS charge_codes_account_id_fkey;
        DROP INDEX IF EXISTS idx_charge_codes_account_id;
    END IF;
END $$;

-- 5. REMOVE DUPLICATE ENTRIES FROM SERVICE_TYPES
-- Keep only one entry per service_type name (preferring the first created)
DELETE FROM public.service_types 
WHERE id NOT IN (
    SELECT DISTINCT ON (service_type) id 
    FROM public.service_types 
    ORDER BY service_type, created_at ASC
);

-- 6. REMOVE ACCOUNT_ID COLUMNS
ALTER TABLE public.service_types DROP COLUMN IF EXISTS account_id;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'charge_codes' 
        AND column_name = 'account_id'
    ) THEN
        ALTER TABLE public.charge_codes DROP COLUMN account_id;
    END IF;
END $$;

-- 7. CREATE NEW GLOBAL RLS POLICIES FOR SERVICE_TYPES
-- Allow all authenticated users to read service types (global data)
CREATE POLICY "service_types_select_global" ON public.service_types
    FOR SELECT TO authenticated USING (true);

-- Allow authenticated users to insert service types (for admin purposes)
CREATE POLICY "service_types_insert_global" ON public.service_types
    FOR INSERT TO authenticated WITH CHECK (true);

-- Allow authenticated users to update service types (for admin purposes)
CREATE POLICY "service_types_update_global" ON public.service_types
    FOR UPDATE TO authenticated USING (true);

-- Allow only super admins to delete service types
CREATE POLICY "service_types_delete_global" ON public.service_types
    FOR DELETE TO authenticated USING (public.is_super_admin());

-- 8. CREATE GLOBAL RLS POLICIES FOR CHARGE_CODES
-- Allow all authenticated users to read charge codes (global data)
CREATE POLICY "charge_codes_select_global" ON public.charge_codes
    FOR SELECT TO authenticated USING (true);

-- Allow authenticated users to insert charge codes (for admin purposes)
CREATE POLICY "charge_codes_insert_global" ON public.charge_codes
    FOR INSERT TO authenticated WITH CHECK (true);

-- Allow authenticated users to update charge codes (for admin purposes)
CREATE POLICY "charge_codes_update_global" ON public.charge_codes
    FOR UPDATE TO authenticated USING (true);

-- Allow only super admins to delete charge codes
CREATE POLICY "charge_codes_delete_global" ON public.charge_codes
    FOR DELETE TO authenticated USING (public.is_super_admin());

-- 9. RE-ENABLE RLS
ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charge_codes ENABLE ROW LEVEL SECURITY;

-- 10. UPDATE RELATED TABLES' FOREIGN KEY CONSTRAINTS
-- Update any tables that reference service_types to ensure they still work
-- (Most tables should continue to work as the id column remains unchanged)

-- 11. ADD UNIQUE CONSTRAINTS TO PREVENT DUPLICATES
ALTER TABLE public.service_types ADD CONSTRAINT service_types_service_type_unique UNIQUE (service_type);
ALTER TABLE public.charge_codes ADD CONSTRAINT charge_codes_charge_code_unique UNIQUE (charge_code);

-- 12. CREATE INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_service_types_service_type ON public.service_types(service_type);
CREATE INDEX IF NOT EXISTS idx_charge_codes_charge_code_global ON public.charge_codes(charge_code);
CREATE INDEX IF NOT EXISTS idx_charge_codes_segment_global ON public.charge_codes(segment);
CREATE INDEX IF NOT EXISTS idx_charge_codes_category_global ON public.charge_codes(category);

-- 13. ADD COMMENTS TO DOCUMENT THE CHANGE
COMMENT ON TABLE public.service_types IS 'Global service types (FCL, LCL, Air Freight, etc.) - shared across all accounts';
COMMENT ON TABLE public.charge_codes IS 'Global charge codes master data - shared across all accounts';

-- 14. UPDATE FUNCTIONS THAT MIGHT DEPEND ON ACCOUNT_ID
-- Update any functions that filter by account_id for these tables
-- (This would need to be done based on specific functions in the codebase)

-- 15. GRANT APPROPRIATE PERMISSIONS
GRANT SELECT ON public.service_types TO authenticated;
GRANT SELECT ON public.charge_codes TO authenticated;
GRANT INSERT, UPDATE ON public.service_types TO authenticated;
GRANT INSERT, UPDATE ON public.charge_codes TO authenticated;
GRANT DELETE ON public.service_types TO service_role;
GRANT DELETE ON public.charge_codes TO service_role; 