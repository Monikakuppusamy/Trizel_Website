-- =====================================================
-- ADD ACCOUNT_ID TO RATE CARD CHILD TABLES
-- For proper multi-tenancy and RLS support
-- =====================================================

-- 1. Add account_id to rate_card_lane_pairs table
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_card_lane_pairs' 
        AND column_name = 'account_id'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs 
        ADD COLUMN account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE;
        
        -- Create index for performance
        CREATE INDEX idx_rate_card_lane_pairs_account ON public.rate_card_lane_pairs(account_id);
    END IF;
END $$;

-- 2. Add account_id to rate_card_charge_mappings table
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_card_charge_mappings' 
        AND column_name = 'account_id'
    ) THEN
        ALTER TABLE public.rate_card_charge_mappings 
        ADD COLUMN account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE;
        
        -- Create index for performance
        CREATE INDEX idx_rate_card_charge_mappings_account ON public.rate_card_charge_mappings(account_id);
    END IF;
END $$;

-- 3. Enable RLS on both tables if not already enabled
ALTER TABLE public.rate_card_lane_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_charge_mappings ENABLE ROW LEVEL SECURITY;

-- 4. Create RLS policies for rate_card_lane_pairs
DROP POLICY IF EXISTS "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs;
CREATE POLICY "rate_card_lane_pairs_select_policy" ON public.rate_card_lane_pairs
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs;
CREATE POLICY "rate_card_lane_pairs_insert_policy" ON public.rate_card_lane_pairs
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "rate_card_lane_pairs_update_policy" ON public.rate_card_lane_pairs;
CREATE POLICY "rate_card_lane_pairs_update_policy" ON public.rate_card_lane_pairs
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "rate_card_lane_pairs_delete_policy" ON public.rate_card_lane_pairs;
CREATE POLICY "rate_card_lane_pairs_delete_policy" ON public.rate_card_lane_pairs
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- 5. Create RLS policies for rate_card_charge_mappings
DROP POLICY IF EXISTS "rate_card_charge_mappings_select_policy" ON public.rate_card_charge_mappings;
CREATE POLICY "rate_card_charge_mappings_select_policy" ON public.rate_card_charge_mappings
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "rate_card_charge_mappings_insert_policy" ON public.rate_card_charge_mappings;
CREATE POLICY "rate_card_charge_mappings_insert_policy" ON public.rate_card_charge_mappings
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "rate_card_charge_mappings_update_policy" ON public.rate_card_charge_mappings;
CREATE POLICY "rate_card_charge_mappings_update_policy" ON public.rate_card_charge_mappings
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "rate_card_charge_mappings_delete_policy" ON public.rate_card_charge_mappings;
CREATE POLICY "rate_card_charge_mappings_delete_policy" ON public.rate_card_charge_mappings
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- 6. Add comments for documentation
COMMENT ON COLUMN public.rate_card_lane_pairs.account_id IS 'Account ID for multi-tenancy and RLS';
COMMENT ON COLUMN public.rate_card_charge_mappings.account_id IS 'Account ID for multi-tenancy and RLS'; 