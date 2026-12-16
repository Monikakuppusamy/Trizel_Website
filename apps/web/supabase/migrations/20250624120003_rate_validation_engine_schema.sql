-- =====================================================
-- RATE VALIDATION ENGINE SCHEMA
-- Core tables for automated invoice-to-rate matching and discrepancy detection
-- =====================================================

-- Migration file: 20250624120003_rate_validation_engine_schema.sql

-- 1. INVOICE VALIDATION RESULTS TABLE
-- Stores the overall validation results for each invoice
CREATE TABLE IF NOT EXISTS public.invoice_validation_results (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    
    -- Validation status and results
    validation_status VARCHAR(20) NOT NULL DEFAULT 'pending', -- 'pending', 'in_progress', 'completed', 'failed', 'manual_review'
    validation_method VARCHAR(20) DEFAULT 'automatic', -- 'automatic', 'manual', 'hybrid'
    
    -- Summary metrics
    total_line_items INTEGER DEFAULT 0,
    matched_line_items INTEGER DEFAULT 0,
    unmatched_line_items INTEGER DEFAULT 0,
    total_discrepancies INTEGER DEFAULT 0,
    
    -- Financial impact
    invoice_total_amount DECIMAL(12,2),
    expected_total_amount DECIMAL(12,2),
    total_overcharge_amount DECIMAL(12,2) DEFAULT 0,
    total_undercharge_amount DECIMAL(12,2) DEFAULT 0,
    total_savings_amount DECIMAL(12,2) DEFAULT 0,
    
    -- Confidence and performance
    overall_confidence_score DECIMAL(3,2) DEFAULT 0, -- 0.00 to 1.00
    validation_duration_ms INTEGER, -- milliseconds taken to validate
    
    -- Processing metadata
    validation_started_at TIMESTAMPTZ,
    validation_completed_at TIMESTAMPTZ,
    error_message TEXT,
    validation_notes TEXT,
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES auth.users(id),
    
    -- Ensure one validation result per invoice
    CONSTRAINT unique_invoice_validation UNIQUE(invoice_id)
);

-- 2. LINE ITEM VALIDATION DETAILS TABLE
-- Stores detailed validation results for each invoice line item
CREATE TABLE IF NOT EXISTS public.line_item_validations (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    validation_result_id UUID NOT NULL REFERENCES public.invoice_validation_results(id) ON DELETE CASCADE,
    line_item_id UUID NOT NULL REFERENCES public.invoice_line_items(id) ON DELETE CASCADE,
    
    -- Rate card matching
    matched_rate_card_id UUID REFERENCES public.rate_cards(id),
    matched_lane_pair_id UUID REFERENCES public.rate_card_lane_pairs(id),
    matched_charge_id UUID REFERENCES public.rate_card_charges(id),
    
    -- Rate comparison
    invoiced_rate DECIMAL(12,2),
    expected_rate DECIMAL(12,2),
    rate_difference DECIMAL(12,2),
    rate_difference_percentage DECIMAL(5,2),
    
    -- Amount comparison
    invoiced_amount DECIMAL(12,2),
    expected_amount DECIMAL(12,2),
    amount_difference DECIMAL(12,2),
    
    -- Validation results
    validation_status VARCHAR(20) DEFAULT 'pending', -- 'matched', 'discrepancy', 'unmatched', 'manual_review'
    discrepancy_type VARCHAR(50), -- 'overcharge', 'undercharge', 'missing_charge', 'extra_charge', 'wrong_currency', 'wrong_uom'
    match_confidence DECIMAL(3,2) DEFAULT 0, -- 0.00 to 1.00
    
    -- Matching criteria used
    match_criteria JSONB, -- Stores what criteria were used for matching
    match_notes TEXT,
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. RATE MATCHING RULES TABLE
-- Configurable rules for how to match invoices to rate cards
CREATE TABLE IF NOT EXISTS public.rate_matching_rules (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    rule_name VARCHAR(100) NOT NULL,
    rule_type VARCHAR(50) NOT NULL, -- 'charge_code', 'description', 'route', 'carrier', 'custom'
    
    -- Rule configuration
    priority INTEGER DEFAULT 100, -- Lower number = higher priority
    is_active BOOLEAN DEFAULT true,
    
    -- Matching parameters (JSON for flexibility)
    match_config JSONB NOT NULL,
    /* Example match_config:
    {
        "charge_code_mapping": {
            "invoice_code": "OCEAN_FREIGHT",
            "rate_card_codes": ["2001", "2002"]
        },
        "description_patterns": [
            {"pattern": "ocean.*freight", "rate_charge_code": "2001"},
            {"pattern": "sea.*cargo", "rate_charge_code": "2001"}
        ],
        "tolerance": {
            "rate_variance_percent": 5,
            "amount_variance_fixed": 10
        }
    }
    */
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES auth.users(id)
);

-- 4. VALIDATION EXCEPTIONS TABLE
-- Store known exceptions and overrides for validation
CREATE TABLE IF NOT EXISTS public.validation_exceptions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    
    -- Exception scope
    exception_type VARCHAR(50) NOT NULL, -- 'carrier', 'route', 'charge_code', 'invoice'
    carrier_id UUID REFERENCES public.carriers(id),
    origin_location_code VARCHAR(10),
    destination_location_code VARCHAR(10),
    charge_code_id UUID REFERENCES public.charge_codes(id),
    
    -- Exception details
    exception_reason TEXT NOT NULL,
    valid_from DATE,
    valid_to DATE,
    is_active BOOLEAN DEFAULT true,
    
    -- Override values
    override_config JSONB,
    /* Example override_config:
    {
        "ignore_rate_variance": true,
        "custom_tolerance_percent": 10,
        "auto_approve": true,
        "notes": "Special contract rates apply"
    }
    */
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    updated_by UUID REFERENCES auth.users(id)
);

-- 5. VALIDATION AUDIT LOG TABLE
-- Track all validation actions for compliance
CREATE TABLE IF NOT EXISTS public.validation_audit_log (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    validation_result_id UUID REFERENCES public.invoice_validation_results(id),
    invoice_id UUID REFERENCES public.invoices(id),
    
    -- Action details
    action VARCHAR(50) NOT NULL, -- 'validation_started', 'validation_completed', 'manual_override', 'exception_applied'
    action_data JSONB,
    performed_by UUID REFERENCES auth.users(id),
    performed_at TIMESTAMPTZ DEFAULT NOW(),
    
    -- Context
    ip_address INET,
    user_agent TEXT
);

-- 6. CREATE INDEXES FOR PERFORMANCE
CREATE INDEX IF NOT EXISTS idx_validation_results_invoice ON public.invoice_validation_results(invoice_id);
CREATE INDEX IF NOT EXISTS idx_validation_results_status ON public.invoice_validation_results(validation_status);
CREATE INDEX IF NOT EXISTS idx_validation_results_account ON public.invoice_validation_results(account_id);
CREATE INDEX IF NOT EXISTS idx_validation_results_created ON public.invoice_validation_results(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_line_validations_result ON public.line_item_validations(validation_result_id);
CREATE INDEX IF NOT EXISTS idx_line_validations_line_item ON public.line_item_validations(line_item_id);
CREATE INDEX IF NOT EXISTS idx_line_validations_status ON public.line_item_validations(validation_status);
CREATE INDEX IF NOT EXISTS idx_line_validations_discrepancy ON public.line_item_validations(discrepancy_type);

CREATE INDEX IF NOT EXISTS idx_matching_rules_account ON public.rate_matching_rules(account_id);
CREATE INDEX IF NOT EXISTS idx_matching_rules_active ON public.rate_matching_rules(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_matching_rules_priority ON public.rate_matching_rules(priority);

CREATE INDEX IF NOT EXISTS idx_exceptions_account ON public.validation_exceptions(account_id);
CREATE INDEX IF NOT EXISTS idx_exceptions_active ON public.validation_exceptions(is_active) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_exceptions_dates ON public.validation_exceptions(valid_from, valid_to);

CREATE INDEX IF NOT EXISTS idx_audit_log_validation ON public.validation_audit_log(validation_result_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_invoice ON public.validation_audit_log(invoice_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_performed ON public.validation_audit_log(performed_at DESC);

-- 7. ENABLE ROW LEVEL SECURITY
ALTER TABLE public.invoice_validation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.line_item_validations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rate_matching_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.validation_exceptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.validation_audit_log ENABLE ROW LEVEL SECURITY;

-- 8. CREATE RLS POLICIES

-- Invoice validation results policies
CREATE POLICY "validation_results_select" ON public.invoice_validation_results
    FOR SELECT TO authenticated USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "validation_results_insert" ON public.invoice_validation_results
    FOR INSERT TO authenticated WITH CHECK (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "validation_results_update" ON public.invoice_validation_results
    FOR UPDATE TO authenticated USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- Line item validations policies (inherit from parent validation result)
CREATE POLICY "line_validations_select" ON public.line_item_validations
    FOR SELECT TO authenticated USING (
        validation_result_id IN (
            SELECT id FROM public.invoice_validation_results
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

CREATE POLICY "line_validations_insert" ON public.line_item_validations
    FOR INSERT TO authenticated WITH CHECK (
        validation_result_id IN (
            SELECT id FROM public.invoice_validation_results
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

CREATE POLICY "line_validations_update" ON public.line_item_validations
    FOR UPDATE TO authenticated USING (
        validation_result_id IN (
            SELECT id FROM public.invoice_validation_results
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

-- Rate matching rules policies
CREATE POLICY "matching_rules_select" ON public.rate_matching_rules
    FOR SELECT TO authenticated USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "matching_rules_manage" ON public.rate_matching_rules
    FOR ALL TO authenticated USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
            AND account_role IN ('owner', 'admin')
        )
    );

-- Validation exceptions policies
CREATE POLICY "exceptions_select" ON public.validation_exceptions
    FOR SELECT TO authenticated USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

CREATE POLICY "exceptions_manage" ON public.validation_exceptions
    FOR ALL TO authenticated USING (
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
            AND account_role IN ('owner', 'admin')
        )
    );

-- Audit log policies (read-only for all team members)
CREATE POLICY "audit_log_select" ON public.validation_audit_log
    FOR SELECT TO authenticated USING (
        invoice_id IN (
            SELECT id FROM public.invoices
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

CREATE POLICY "audit_log_insert" ON public.validation_audit_log
    FOR INSERT TO authenticated WITH CHECK (
        invoice_id IN (
            SELECT id FROM public.invoices
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

-- 9. GRANT PERMISSIONS
GRANT SELECT, INSERT, UPDATE ON public.invoice_validation_results TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.line_item_validations TO authenticated;
GRANT SELECT ON public.rate_matching_rules TO authenticated;
GRANT SELECT ON public.validation_exceptions TO authenticated;
GRANT SELECT, INSERT ON public.validation_audit_log TO authenticated;

-- Admin permissions for rules and exceptions
GRANT INSERT, UPDATE, DELETE ON public.rate_matching_rules TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.validation_exceptions TO authenticated;

-- 10. CREATE HELPER FUNCTIONS

-- Function to get validation summary for an invoice
CREATE OR REPLACE FUNCTION public.get_invoice_validation_summary(p_invoice_id UUID)
RETURNS TABLE (
    validation_status VARCHAR(20),
    total_discrepancies INTEGER,
    total_savings DECIMAL(12,2),
    confidence_score DECIMAL(3,2),
    last_validated TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        ivr.validation_status,
        ivr.total_discrepancies,
        ivr.total_savings_amount,
        ivr.overall_confidence_score,
        ivr.validation_completed_at
    FROM public.invoice_validation_results ivr
    WHERE ivr.invoice_id = p_invoice_id
    ORDER BY ivr.created_at DESC
    LIMIT 1;
END;
$$;

-- Function to check if an invoice needs validation
CREATE OR REPLACE FUNCTION public.invoice_needs_validation(p_invoice_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_last_validation TIMESTAMPTZ;
    v_invoice_updated TIMESTAMPTZ;
BEGIN
    -- Get last validation time
    SELECT validation_completed_at INTO v_last_validation
    FROM public.invoice_validation_results
    WHERE invoice_id = p_invoice_id
    AND validation_status = 'completed'
    ORDER BY created_at DESC
    LIMIT 1;
    
    -- Get invoice last update time
    SELECT last_modified INTO v_invoice_updated
    FROM public.invoices
    WHERE id = p_invoice_id;
    
    -- Need validation if never validated or invoice updated after last validation
    RETURN v_last_validation IS NULL OR v_invoice_updated > v_last_validation;
END;
$$;

-- Grant execute permissions on functions
GRANT EXECUTE ON FUNCTION public.get_invoice_validation_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.invoice_needs_validation(UUID) TO authenticated;

-- 11. INSERT DEFAULT MATCHING RULES
-- These are system-wide default rules that can be customized per account
INSERT INTO public.rate_matching_rules (
    account_id,
    rule_name,
    rule_type,
    priority,
    match_config
) 
SELECT 
    id as account_id,
    'Default Charge Code Matching' as rule_name,
    'charge_code' as rule_type,
    100 as priority,
    '{
        "match_by": "charge_code",
        "tolerance": {
            "rate_variance_percent": 5,
            "amount_variance_fixed": 10
        }
    }'::jsonb as match_config
FROM public.accounts
ON CONFLICT DO NOTHING;

-- 12. ADD TRIGGER TO UPDATE updated_at
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_invoice_validation_results_updated_at
    BEFORE UPDATE ON public.invoice_validation_results
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_line_item_validations_updated_at
    BEFORE UPDATE ON public.line_item_validations
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_rate_matching_rules_updated_at
    BEFORE UPDATE ON public.rate_matching_rules
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_validation_exceptions_updated_at
    BEFORE UPDATE ON public.validation_exceptions
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();

-- 13. ADD COMMENTS FOR DOCUMENTATION
COMMENT ON TABLE public.invoice_validation_results IS 'Stores overall validation results for each invoice';
COMMENT ON TABLE public.line_item_validations IS 'Detailed validation results for each invoice line item';
COMMENT ON TABLE public.rate_matching_rules IS 'Configurable rules for matching invoices to rate cards';
COMMENT ON TABLE public.validation_exceptions IS 'Known exceptions and overrides for validation';
COMMENT ON TABLE public.validation_audit_log IS 'Audit trail of all validation actions';

COMMENT ON COLUMN public.invoice_validation_results.overall_confidence_score IS 'Confidence score from 0.00 to 1.00 indicating validation reliability';
COMMENT ON COLUMN public.line_item_validations.match_criteria IS 'JSON storing what criteria were used for matching (e.g., carrier, route, charge code)';
COMMENT ON COLUMN public.rate_matching_rules.match_config IS 'JSON configuration for matching rules including patterns and tolerances';
COMMENT ON COLUMN public.validation_exceptions.override_config IS 'JSON configuration for exception handling and overrides';

-- Migration completed
SELECT 'Rate Validation Engine schema created successfully!' as result;