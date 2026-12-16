-- CRITICAL SECURITY FIX: Enable RLS on tables with existing policies
-- These tables have policies but RLS is not enabled, making the policies useless

ALTER TABLE public.email_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_audit_trail ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_line_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_validations ENABLE ROW LEVEL SECURITY;

-- CRITICAL SECURITY FIX: Enable RLS on publicly exposed tables
-- These are reference/lookup tables that should be readable by authenticated users

-- Global reference tables (read-only for authenticated users)
ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_modes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inco_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.container_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agreement_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unlocode_countries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.unlocode_locations ENABLE ROW LEVEL SECURITY;

-- Create read-only policies for global reference tables
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.countries
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.currencies
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.transport_modes
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.inco_terms
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.container_types
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.agreement_types
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.unlocode_countries
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Global reference tables are viewable by authenticated users" ON public.unlocode_locations
    FOR SELECT TO authenticated USING (true);

-- Account-specific tables that need proper RLS
ALTER TABLE public.rate_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_card_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lane_pairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.location_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exchange_rates ENABLE ROW LEVEL SECURITY;

-- Create RLS policies for rate cards (assuming they have account_id)
CREATE POLICY "Users can view rate cards for their accounts" ON public.rate_cards
    FOR SELECT TO authenticated 
    USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "Users can manage rate cards for their accounts" ON public.rate_cards
    FOR ALL TO authenticated 
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
    );

-- Create RLS policies for rate card rates
CREATE POLICY "Users can view rate card rates for their accounts" ON public.rate_card_rates
    FOR SELECT TO authenticated 
    USING (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

CREATE POLICY "Users can manage rate card rates for their accounts" ON public.rate_card_rates
    FOR ALL TO authenticated 
    USING (
        rate_card_id IN (
            SELECT id FROM public.rate_cards 
            WHERE public.has_permission(auth.uid(), account_id, 'rate_cards.manage'::public.app_permissions)
        )
    );

-- Create RLS policies for lane pairs (global but manageable by admins)
CREATE POLICY "Lane pairs are viewable by authenticated users" ON public.lane_pairs
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Only super admins can manage lane pairs" ON public.lane_pairs
    FOR ALL TO authenticated 
    USING (public.is_super_admin());

-- Create RLS policies for location aliases
CREATE POLICY "Location aliases are viewable by authenticated users" ON public.location_aliases
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Only super admins can manage location aliases" ON public.location_aliases
    FOR ALL TO authenticated 
    USING (public.is_super_admin());

-- Create RLS policies for exchange rates
CREATE POLICY "Exchange rates are viewable by authenticated users" ON public.exchange_rates
    FOR SELECT TO authenticated USING (true);
    
CREATE POLICY "Only super admins can manage exchange rates" ON public.exchange_rates
    FOR ALL TO authenticated 
    USING (public.is_super_admin());

-- Fix backup tables - these should not be publicly accessible
ALTER TABLE public.service_types_backup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.charge_codes_backup ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations_backup ENABLE ROW LEVEL SECURITY;

-- Only super admins can access backup tables
CREATE POLICY "Only super admins can access backup tables" ON public.service_types_backup
    FOR ALL TO authenticated USING (public.is_super_admin());
    
CREATE POLICY "Only super admins can access backup tables" ON public.charge_codes_backup
    FOR ALL TO authenticated USING (public.is_super_admin());
    
CREATE POLICY "Only super admins can access backup tables" ON public.locations_backup
    FOR ALL TO authenticated USING (public.is_super_admin());

-- Fix SECURITY DEFINER views to use SECURITY INVOKER
-- This ensures they respect the calling user's permissions

-- Drop and recreate validation_dashboard view with SECURITY INVOKER
DROP VIEW IF EXISTS public.validation_dashboard CASCADE;
CREATE VIEW public.validation_dashboard
WITH (security_invoker = true) AS
SELECT 
    i.account_id,
    COUNT(DISTINCT i.id) as total_invoices,
    COUNT(DISTINCT CASE WHEN vr.id IS NOT NULL THEN i.id END) as validated_invoices,
    COUNT(DISTINCT CASE WHEN vr.total_discrepancies > 0 THEN i.id END) as invoices_with_discrepancies,
    SUM(CASE WHEN vr.total_savings_amount > 0 THEN vr.total_savings_amount ELSE 0 END) as total_potential_savings,
    COUNT(DISTINCT CASE WHEN vr.validation_status = 'failed' THEN i.id END) as failed_validations
FROM public.invoices i
LEFT JOIN public.invoice_validation_results vr ON vr.invoice_id = i.id
GROUP BY i.account_id;

-- Drop and recreate invoice_summary_view with SECURITY INVOKER
DROP VIEW IF EXISTS public.invoice_summary_view CASCADE;
CREATE VIEW public.invoice_summary_view
WITH (security_invoker = true) AS
SELECT 
    i.*,
    c.carrier_name,
    o.org_name as organization_name,
    cur.currency_code,
    cur.description as currency_description,
    vr.validation_status,
    vr.total_discrepancies,
    vr.total_savings_amount as discrepancy_amount
FROM public.invoices i
LEFT JOIN public.carriers c ON i.carrier_id = c.id
LEFT JOIN public.organizations o ON i.organization_id = o.id
LEFT JOIN public.currencies cur ON i.currency_id = cur.id
LEFT JOIN public.invoice_validation_results vr ON vr.invoice_id = i.id
    AND vr.created_at = (
        SELECT MAX(created_at) 
        FROM public.invoice_validation_results 
        WHERE invoice_id = i.id
    );

-- Drop and recreate invoices_with_validation view with SECURITY INVOKER
DROP VIEW IF EXISTS public.invoices_with_validation CASCADE;
CREATE VIEW public.invoices_with_validation
WITH (security_invoker = true) AS
SELECT 
    i.*,
    vr.validation_status,
    vr.total_discrepancies,
    vr.total_savings_amount,
    vr.overall_confidence_score,
    vr.matched_line_items,
    vr.unmatched_line_items
FROM public.invoices i
LEFT JOIN public.invoice_validation_results vr ON vr.invoice_id = i.id
    AND vr.created_at = (
        SELECT MAX(created_at) 
        FROM public.invoice_validation_results 
        WHERE invoice_id = i.id
    );

-- Grant proper permissions on views
GRANT SELECT ON public.validation_dashboard TO authenticated;
GRANT SELECT ON public.invoice_summary_view TO authenticated;
GRANT SELECT ON public.invoices_with_validation TO authenticated;