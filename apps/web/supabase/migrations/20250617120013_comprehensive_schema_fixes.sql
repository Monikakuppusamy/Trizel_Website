-- =====================================================
-- COMPREHENSIVE SCHEMA FIXES AND IMPROVEMENTS
-- Fixing gaps in multi-tenancy, RLS, indexes, and constraints
-- =====================================================

-- 1. ADD MISSING COLUMNS TO EXISTING TABLES

-- Add missing transit_time to rate_card_lane_pairs
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_card_lane_pairs' 
        AND column_name = 'transit_time'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs 
        ADD COLUMN transit_time VARCHAR(50);
    END IF;
END $$;

-- Add missing created_by and updated_by to rate_card_lane_pairs
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_card_lane_pairs' 
        AND column_name = 'created_by'
    ) THEN
        ALTER TABLE public.rate_card_lane_pairs 
        ADD COLUMN created_by UUID REFERENCES auth.users(id),
        ADD COLUMN updated_by UUID REFERENCES auth.users(id);
    END IF;
END $$;

-- Add missing created_by and updated_by to rate_card_charge_mappings
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'rate_card_charge_mappings' 
        AND column_name = 'created_by'
    ) THEN
        ALTER TABLE public.rate_card_charge_mappings 
        ADD COLUMN created_by UUID REFERENCES auth.users(id),
        ADD COLUMN updated_by UUID REFERENCES auth.users(id);
    END IF;
END $$;

-- 2. ENSURE ALL MULTI-TENANT TABLES HAVE ACCOUNT_ID

-- Check and add account_id to locations table if missing
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'locations' 
        AND column_name = 'account_id'
    ) THEN
        -- Make locations global (no account_id needed for UN-LOCODE data)
        -- But add a flag to identify custom vs global locations
        ALTER TABLE public.locations 
        ADD COLUMN is_custom BOOLEAN DEFAULT false,
        ADD COLUMN account_id UUID REFERENCES public.accounts(id);
        
        CREATE INDEX idx_locations_account ON public.locations(account_id);
        CREATE INDEX idx_locations_custom ON public.locations(is_custom);
    END IF;
END $$;

-- 3. ADD MISSING PERFORMANCE INDEXES

-- Rate cards indexes
CREATE INDEX IF NOT EXISTS idx_rate_cards_carrier ON public.rate_cards(carrier_id);
CREATE INDEX IF NOT EXISTS idx_rate_cards_service_type ON public.rate_cards(service_type_id);
CREATE INDEX IF NOT EXISTS idx_rate_cards_currency ON public.rate_cards(currency_id);
CREATE INDEX IF NOT EXISTS idx_rate_cards_created_at ON public.rate_cards(created_at);

-- Lane pairs indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_lane_pairs_rate_card ON public.rate_card_lane_pairs(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_lane_pairs_origin ON public.rate_card_lane_pairs(origin_location_code);
CREATE INDEX IF NOT EXISTS idx_rate_card_lane_pairs_pol ON public.rate_card_lane_pairs(port_of_loading_code);
CREATE INDEX IF NOT EXISTS idx_rate_card_lane_pairs_pod ON public.rate_card_lane_pairs(port_of_discharge_code);
CREATE INDEX IF NOT EXISTS idx_rate_card_lane_pairs_delivery ON public.rate_card_lane_pairs(delivery_location_code);

-- Invoices indexes
CREATE INDEX IF NOT EXISTS idx_invoices_status ON public.invoices(status);
CREATE INDEX IF NOT EXISTS idx_invoices_carrier ON public.invoices(carrier_id);
CREATE INDEX IF NOT EXISTS idx_invoices_organization ON public.invoices(organization_id);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON public.invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_invoices_created_at ON public.invoices(created_at);

-- Invoice line items indexes
CREATE INDEX IF NOT EXISTS idx_invoice_line_items_invoice ON public.invoice_line_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_line_items_activity ON public.invoice_line_items(activity_id);

-- Activities indexes
CREATE INDEX IF NOT EXISTS idx_activities_account ON public.activities(account_id);
CREATE INDEX IF NOT EXISTS idx_activities_category ON public.activities(category);

-- Organizations indexes
CREATE INDEX IF NOT EXISTS idx_organizations_account ON public.organizations(account_id);
CREATE INDEX IF NOT EXISTS idx_organizations_name ON public.organizations(org_name);

-- 4. IMPROVE RLS POLICIES FOR BETTER SECURITY

-- Update activities RLS policies
DROP POLICY IF EXISTS "activities_select" ON public.activities;
CREATE POLICY "activities_select" ON public.activities
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "activities_insert" ON public.activities;
CREATE POLICY "activities_insert" ON public.activities
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "activities_update" ON public.activities;
CREATE POLICY "activities_update" ON public.activities
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "activities_delete" ON public.activities;
CREATE POLICY "activities_delete" ON public.activities
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- Enable RLS on activities if not already enabled
ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;

-- Update organizations RLS policies
DROP POLICY IF EXISTS "organizations_select" ON public.organizations;
CREATE POLICY "organizations_select" ON public.organizations
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "organizations_insert" ON public.organizations;
CREATE POLICY "organizations_insert" ON public.organizations
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "organizations_update" ON public.organizations;
CREATE POLICY "organizations_update" ON public.organizations
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "organizations_delete" ON public.organizations;
CREATE POLICY "organizations_delete" ON public.organizations
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- Enable RLS on organizations if not already enabled
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- Update carriers RLS policies
DROP POLICY IF EXISTS "carriers_select" ON public.carriers;
CREATE POLICY "carriers_select" ON public.carriers
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "carriers_insert" ON public.carriers;
CREATE POLICY "carriers_insert" ON public.carriers
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "carriers_update" ON public.carriers;
CREATE POLICY "carriers_update" ON public.carriers
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "carriers_delete" ON public.carriers;
CREATE POLICY "carriers_delete" ON public.carriers
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- Enable RLS on carriers if not already enabled
ALTER TABLE public.carriers ENABLE ROW LEVEL SECURITY;

-- Update service_types RLS policies
DROP POLICY IF EXISTS "service_types_select" ON public.service_types;
CREATE POLICY "service_types_select" ON public.service_types
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "service_types_insert" ON public.service_types;
CREATE POLICY "service_types_insert" ON public.service_types
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "service_types_update" ON public.service_types;
CREATE POLICY "service_types_update" ON public.service_types
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "service_types_delete" ON public.service_types;
CREATE POLICY "service_types_delete" ON public.service_types
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- Enable RLS on service_types if not already enabled
ALTER TABLE public.service_types ENABLE ROW LEVEL SECURITY;

-- Update invoices RLS policies
DROP POLICY IF EXISTS "invoices_select" ON public.invoices;
CREATE POLICY "invoices_select" ON public.invoices
    FOR SELECT USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "invoices_insert" ON public.invoices;
CREATE POLICY "invoices_insert" ON public.invoices
    FOR INSERT WITH CHECK (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "invoices_update" ON public.invoices;
CREATE POLICY "invoices_update" ON public.invoices
    FOR UPDATE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

DROP POLICY IF EXISTS "invoices_delete" ON public.invoices;
CREATE POLICY "invoices_delete" ON public.invoices
    FOR DELETE USING (
        account_id = (SELECT auth.uid()) OR
        public.has_role_on_account(account_id)
    );

-- Enable RLS on invoices if not already enabled
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;

-- 5. ADD CONSTRAINTS AND VALIDATIONS

-- Add check constraints for positive amounts
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.check_constraints 
        WHERE constraint_name = 'rate_card_charge_mappings_amount_positive'
    ) THEN
        ALTER TABLE public.rate_card_charge_mappings 
        ADD CONSTRAINT rate_card_charge_mappings_amount_positive 
        CHECK (charge_amount >= 0);
    END IF;
END $$;

-- Add check constraints for valid currency codes
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.check_constraints 
        WHERE constraint_name = 'rate_card_charge_mappings_currency_valid'
    ) THEN
        ALTER TABLE public.rate_card_charge_mappings 
        ADD CONSTRAINT rate_card_charge_mappings_currency_valid 
        CHECK (length(charge_currency) = 3);
    END IF;
END $$;

-- Add check constraints for invoice amounts
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.check_constraints 
        WHERE constraint_name = 'invoices_total_amount_positive'
    ) THEN
        ALTER TABLE public.invoices 
        ADD CONSTRAINT invoices_total_amount_positive 
        CHECK (total_amount >= 0);
    END IF;
END $$;

-- 6. CREATE HELPFUL VIEWS FOR COMMON QUERIES

-- Rate card summary view
CREATE OR REPLACE VIEW public.rate_card_summary_view AS
SELECT 
    rc.id,
    rc.account_id,
    rc.rate_card_id,
    c.carrier_name,
    st.service_type,
    curr.currency_code,
    rc.comments,
    rc.created_at,
    COUNT(rclp.id) as lane_pairs_count,
    COUNT(rccm.id) as charge_mappings_count,
    SUM(rccm.charge_amount) as total_charges
FROM public.rate_cards rc
LEFT JOIN public.carriers c ON rc.carrier_id = c.id
LEFT JOIN public.service_types st ON rc.service_type_id = st.id
LEFT JOIN public.currencies curr ON rc.currency_id = curr.id
LEFT JOIN public.rate_card_lane_pairs rclp ON rc.id = rclp.rate_card_id
LEFT JOIN public.rate_card_charge_mappings rccm ON rc.id = rccm.rate_card_id
GROUP BY rc.id, rc.account_id, rc.rate_card_id, c.carrier_name, st.service_type, curr.currency_code, rc.comments, rc.created_at;

-- Invoice summary view
CREATE OR REPLACE VIEW public.invoice_summary_view AS
SELECT 
    i.id,
    i.account_id,
    i.invoice_number,
    i.invoice_date,
    c.carrier_name,
    o.org_name as organization_name,
    curr.currency_code,
    i.total_amount,
    i.status,
    COUNT(ili.id) as line_items_count,
    COUNT(CASE WHEN iv.is_discrepancy = true THEN 1 END) as discrepancies_count
FROM public.invoices i
LEFT JOIN public.carriers c ON i.carrier_id = c.id
LEFT JOIN public.organizations o ON i.organization_id = o.id
LEFT JOIN public.currencies curr ON i.currency_id = curr.id
LEFT JOIN public.invoice_line_items ili ON i.id = ili.invoice_id
LEFT JOIN public.invoice_validations iv ON i.id = iv.invoice_id
GROUP BY i.id, i.account_id, i.invoice_number, i.invoice_date, c.carrier_name, o.org_name, curr.currency_code, i.total_amount, i.status;

-- 7. CREATE HELPER FUNCTIONS

-- Function to get rate card totals by segment
CREATE OR REPLACE FUNCTION public.get_rate_card_totals_by_segment(
    p_rate_card_id UUID,
    p_lane_pair_id UUID DEFAULT NULL,
    p_container_type_id UUID DEFAULT NULL
)
RETURNS TABLE(
    segment VARCHAR(10),
    total_amount DECIMAL(12,2),
    currency VARCHAR(3),
    charge_count INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        rccm.charge_segment,
        SUM(rccm.charge_amount) as total_amount,
        rccm.charge_currency,
        COUNT(*)::INTEGER as charge_count
    FROM public.rate_card_charge_mappings rccm
    WHERE rccm.rate_card_id = p_rate_card_id
    AND (p_lane_pair_id IS NULL OR rccm.lane_pair_id = p_lane_pair_id)
    AND (p_container_type_id IS NULL OR rccm.container_type_id = p_container_type_id)
    AND rccm.is_active = true
    GROUP BY rccm.charge_segment, rccm.charge_currency
    ORDER BY rccm.charge_segment;
END;
$$;

-- Function to validate invoice against rate card
CREATE OR REPLACE FUNCTION public.validate_invoice_against_rate_card(
    p_invoice_id UUID,
    p_rate_card_id UUID
)
RETURNS TABLE(
    line_item_id UUID,
    expected_rate DECIMAL(10,2),
    invoiced_rate DECIMAL(10,2),
    rate_difference DECIMAL(10,2),
    is_discrepancy BOOLEAN,
    discrepancy_type public.discrepancy_type
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    -- This is a simplified validation function
    -- In practice, this would contain complex business logic
    RETURN QUERY
    SELECT 
        ili.id as line_item_id,
        COALESCE(rccm.charge_amount, 0) as expected_rate,
        COALESCE(ili.unit_rate, 0) as invoiced_rate,
        COALESCE(ili.unit_rate, 0) - COALESCE(rccm.charge_amount, 0) as rate_difference,
        ABS(COALESCE(ili.unit_rate, 0) - COALESCE(rccm.charge_amount, 0)) > 0.01 as is_discrepancy,
        CASE 
            WHEN ABS(COALESCE(ili.unit_rate, 0) - COALESCE(rccm.charge_amount, 0)) > 0.01 
            THEN 'rate_mismatch'::public.discrepancy_type
            ELSE NULL
        END as discrepancy_type
    FROM public.invoice_line_items ili
    LEFT JOIN public.rate_card_charge_mappings rccm ON ili.activity_id = rccm.charge_code_id
    WHERE ili.invoice_id = p_invoice_id
    AND rccm.rate_card_id = p_rate_card_id;
END;
$$;

-- 8. ADD COMMENTS FOR DOCUMENTATION
COMMENT ON VIEW public.rate_card_summary_view IS 'Summary view of rate cards with carrier, service type, and aggregate data';
COMMENT ON VIEW public.invoice_summary_view IS 'Summary view of invoices with carrier, organization, and validation statistics';
COMMENT ON FUNCTION public.get_rate_card_totals_by_segment IS 'Get rate card charge totals grouped by segment (ORG, PTP, DEST, MGMT)';
COMMENT ON FUNCTION public.validate_invoice_against_rate_card IS 'Compare invoice line items against rate card charges to identify discrepancies';

-- 9. GRANT APPROPRIATE PERMISSIONS
GRANT SELECT ON public.rate_card_summary_view TO authenticated;
GRANT SELECT ON public.invoice_summary_view TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_rate_card_totals_by_segment TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_invoice_against_rate_card TO authenticated; 