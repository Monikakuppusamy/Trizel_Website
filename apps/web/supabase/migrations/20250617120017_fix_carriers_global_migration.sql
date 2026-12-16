-- Migration: Fix carriers global migration by handling RLS policies properly
-- This migration addresses the dependency issue where RLS policies reference account_id

-- 1. First, drop the old RLS policies that reference account_id
DROP POLICY IF EXISTS "carriers_select" ON public.carriers;
DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;
DROP POLICY IF EXISTS "carriers_update" ON public.carriers;
DROP POLICY IF EXISTS "carriers_delete" ON public.carriers;

-- 2. Now we can safely drop the account_id column and related constraints
ALTER TABLE public.carriers DROP CONSTRAINT IF EXISTS carriers_account_id_fkey;
ALTER TABLE public.carriers DROP COLUMN IF EXISTS account_id;

-- 3. Add carrier_code column if it doesn't exist
ALTER TABLE public.carriers ADD COLUMN IF NOT EXISTS carrier_code varchar(50);

-- 4. Update existing records to have carrier_code if they don't have one
UPDATE public.carriers 
SET carrier_code = COALESCE(carrier_code, gen_random_uuid()::text) 
WHERE carrier_code IS NULL OR carrier_code = '';

-- 5. Make carrier_code NOT NULL and unique
ALTER TABLE public.carriers ALTER COLUMN carrier_code SET NOT NULL;
ALTER TABLE public.carriers ADD CONSTRAINT carriers_carrier_code_unique UNIQUE (carrier_code);

-- 6. Remove old index on account_id if it exists
DROP INDEX IF EXISTS idx_carriers_account_id;

-- 7. Enable RLS on carriers table
ALTER TABLE public.carriers ENABLE ROW LEVEL SECURITY;

-- 8. Create new global RLS policies for carriers
-- Global read access for all authenticated users
CREATE POLICY "carriers_select" ON public.carriers 
FOR SELECT TO authenticated USING (true);

-- Only super admins can insert carriers
CREATE POLICY "carriers_insert" ON public.carriers 
FOR INSERT TO authenticated WITH CHECK (
    public.is_super_admin()
);

-- Only super admins can update carriers
CREATE POLICY "carriers_update" ON public.carriers 
FOR UPDATE TO authenticated USING (
    public.is_super_admin()
) WITH CHECK (
    public.is_super_admin()
);

-- Only super admins can delete carriers
CREATE POLICY "carriers_delete" ON public.carriers 
FOR DELETE TO authenticated USING (
    public.is_super_admin()
);

-- 9. Update table comment
COMMENT ON TABLE public.carriers IS 'Freight carriers (shipping lines, airlines, trucking companies) - global list managed by super admins';

-- 10. Add some sample global carriers if table is empty
INSERT INTO public.carriers (carrier_code, carrier_name, description) VALUES
('MSK', 'Maersk Line', 'Global container shipping company'),
('CMA', 'CMA CGM', 'French container transportation and shipping company'),
('COSCO', 'COSCO Shipping', 'Chinese state-owned shipping company'),
('HMM', 'HMM', 'South Korean container transportation company'),
('ONE', 'Ocean Network Express', 'Japanese container shipping company'),
('EK', 'Emirates', 'UAE-based airline'),
('LH', 'Lufthansa', 'German airline'),
('AF', 'Air France', 'French airline'),
('BA', 'British Airways', 'UK-based airline'),
('SQ', 'Singapore Airlines', 'Singapore-based airline')
ON CONFLICT (carrier_code) DO NOTHING; 