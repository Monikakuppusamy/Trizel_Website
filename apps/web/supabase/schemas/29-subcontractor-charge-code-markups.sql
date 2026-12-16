-- =====================================================
-- SUBCONTRACTOR CHARGE CODE MARKUPS
-- =====================================================
-- This schema enables LSPs to set specific markup percentages 
-- for different charge codes from their subcontractors, providing
-- granular control over pricing strategies.

-- 1. Create subcontractor charge code markups table
CREATE TABLE IF NOT EXISTS public.subcontractor_charge_code_markups (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    
    -- Reference to the subcontractor relationship
    subcontractor_relationship_id UUID NOT NULL REFERENCES public.subcontractor_relationships(id) ON DELETE CASCADE,
    
    -- Reference to the charge code
    charge_code_id UUID NOT NULL REFERENCES public.charge_codes(id) ON DELETE CASCADE,
    
    -- Markup configuration for this specific charge code
    markup_percentage NUMERIC(7,4) NOT NULL DEFAULT 0.0000 CHECK (markup_percentage >= -100 AND markup_percentage <= 1000),
    markup_type TEXT NOT NULL DEFAULT 'percentage' CHECK (markup_type IN ('percentage', 'fixed', 'none')),
    
    -- Fixed amount for fixed markup type (in base currency)
    fixed_markup_amount NUMERIC(12,2) DEFAULT 0.00,
    
    -- Minimum and maximum markup limits
    minimum_markup_amount NUMERIC(12,2),
    maximum_markup_amount NUMERIC(12,2),
    
    -- Enable/disable this markup rule
    is_active BOOLEAN DEFAULT true,
    
    -- Priority for conflicting rules (lower number = higher priority)
    priority INTEGER DEFAULT 100,
    
    -- Effective date range
    effective_from TIMESTAMPTZ DEFAULT NOW(),
    effective_to TIMESTAMPTZ,
    
    -- Optional conditions
    conditions JSONB DEFAULT '{}', -- For future use (e.g., volume-based markups)
    
    -- Audit fields
    created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    created_by UUID REFERENCES auth.users(id),
    updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    updated_by UUID REFERENCES auth.users(id),
    
    -- Ensure unique markup per charge code per relationship
    CONSTRAINT unique_subcontractor_charge_markup 
        UNIQUE (subcontractor_relationship_id, charge_code_id, effective_from)
);

-- 2. Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_relationship_id 
    ON public.subcontractor_charge_code_markups(subcontractor_relationship_id);

CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_charge_code_id 
    ON public.subcontractor_charge_code_markups(charge_code_id);

CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_active 
    ON public.subcontractor_charge_code_markups(subcontractor_relationship_id, is_active) 
    WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_subcontractor_charge_markups_effective 
    ON public.subcontractor_charge_code_markups(effective_from, effective_to) 
    WHERE is_active = true;

-- 3. Create function to get effective markup for a charge code
CREATE OR REPLACE FUNCTION public.get_subcontractor_charge_markup(
    p_subcontractor_relationship_id UUID,
    p_charge_code_id UUID,
    p_effective_date TIMESTAMPTZ DEFAULT NOW()
) RETURNS TABLE (
    markup_percentage NUMERIC(7,4),
    markup_type TEXT,
    fixed_markup_amount NUMERIC(12,2),
    minimum_markup_amount NUMERIC(12,2),
    maximum_markup_amount NUMERIC(12,2)
) 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- First try to find a specific charge code markup
    RETURN QUERY
    SELECT 
        sccm.markup_percentage,
        sccm.markup_type,
        sccm.fixed_markup_amount,
        sccm.minimum_markup_amount,
        sccm.maximum_markup_amount
    FROM public.subcontractor_charge_code_markups sccm
    WHERE sccm.subcontractor_relationship_id = p_subcontractor_relationship_id
        AND sccm.charge_code_id = p_charge_code_id
        AND sccm.is_active = true
        AND sccm.effective_from <= p_effective_date
        AND (sccm.effective_to IS NULL OR sccm.effective_to > p_effective_date)
    ORDER BY sccm.priority ASC, sccm.effective_from DESC
    LIMIT 1;
    
    -- If no specific markup found, check if there's a default markup for this relationship
    IF NOT FOUND THEN
        RETURN QUERY
        SELECT 
            sr.markup_percentage::NUMERIC(7,4),
            sr.markup_type,
            0.00::NUMERIC(12,2), -- No fixed amount for relationship-level markup
            NULL::NUMERIC(12,2), -- No minimum
            NULL::NUMERIC(12,2)  -- No maximum
        FROM public.subcontractor_relationships sr
        WHERE sr.id = p_subcontractor_relationship_id
            AND sr.status = 'active';
    END IF;
END;
$$;

-- 4. Create function to calculate marked up amount
CREATE OR REPLACE FUNCTION public.calculate_subcontractor_markup_amount(
    p_original_amount NUMERIC(12,2),
    p_markup_percentage NUMERIC(7,4),
    p_markup_type TEXT,
    p_fixed_markup_amount NUMERIC(12,2) DEFAULT 0.00,
    p_minimum_markup_amount NUMERIC(12,2) DEFAULT NULL,
    p_maximum_markup_amount NUMERIC(12,2) DEFAULT NULL
) RETURNS NUMERIC(12,2)
LANGUAGE plpgsql
IMMUTABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_markup_amount NUMERIC(12,2);
    v_total_amount NUMERIC(12,2);
BEGIN
    -- Calculate markup amount based on type
    CASE p_markup_type
        WHEN 'percentage' THEN
            v_markup_amount := p_original_amount * (p_markup_percentage / 100.0);
        WHEN 'fixed' THEN
            v_markup_amount := p_fixed_markup_amount;
        WHEN 'none' THEN
            v_markup_amount := 0.00;
        ELSE
            v_markup_amount := 0.00;
    END CASE;
    
    -- Apply minimum/maximum limits if specified
    IF p_minimum_markup_amount IS NOT NULL AND v_markup_amount < p_minimum_markup_amount THEN
        v_markup_amount := p_minimum_markup_amount;
    END IF;
    
    IF p_maximum_markup_amount IS NOT NULL AND v_markup_amount > p_maximum_markup_amount THEN
        v_markup_amount := p_maximum_markup_amount;
    END IF;
    
    v_total_amount := p_original_amount + v_markup_amount;
    
    RETURN v_total_amount;
END;
$$;

-- 5. Create view for charge code markups with details
CREATE OR REPLACE VIEW public.subcontractor_charge_markups_view AS
SELECT 
    sccm.id,
    sccm.subcontractor_relationship_id,
    sccm.charge_code_id,
    sccm.markup_percentage,
    sccm.markup_type,
    sccm.fixed_markup_amount,
    sccm.minimum_markup_amount,
    sccm.maximum_markup_amount,
    sccm.is_active,
    sccm.priority,
    sccm.effective_from,
    sccm.effective_to,
    sccm.conditions,
    sccm.created_at,
    sccm.updated_at,
    -- Charge code details
    cc.charge_code,
    cc.charge_name,
    cc.charge_description,
    cc.charge_category,
    cc.charge_segment,
    -- Subcontractor relationship details
    sr.primary_lsp_account_id,
    sr.subcontractor_account_id,
    sr.subcontractor_code,
    sr.status as relationship_status,
    -- Primary LSP account details
    lsp_acc.name as primary_lsp_name,
    lsp_acc.slug as primary_lsp_slug,
    -- Subcontractor account details
    sub_acc.name as subcontractor_name,
    sub_acc.slug as subcontractor_slug
FROM public.subcontractor_charge_code_markups sccm
JOIN public.charge_codes cc ON cc.id = sccm.charge_code_id
JOIN public.subcontractor_relationships sr ON sr.id = sccm.subcontractor_relationship_id
JOIN public.accounts lsp_acc ON lsp_acc.id = sr.primary_lsp_account_id
JOIN public.accounts sub_acc ON sub_acc.id = sr.subcontractor_account_id;

-- 6. Enable RLS
ALTER TABLE public.subcontractor_charge_code_markups ENABLE ROW LEVEL SECURITY;
ALTER VIEW public.subcontractor_charge_markups_view SET (security_invoker = true);

-- 7. Create RLS policies
-- Primary LSPs can manage markups for their subcontractors
CREATE POLICY "primary_lsp_manage_charge_markups" 
ON public.subcontractor_charge_code_markups
FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.subcontractor_relationships sr
        WHERE sr.id = subcontractor_relationship_id
        AND public.has_role_on_account(sr.primary_lsp_account_id)
    )
);

-- Subcontractors can view their charge code markups (read-only)
CREATE POLICY "subcontractor_view_charge_markups" 
ON public.subcontractor_charge_code_markups
FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.subcontractor_relationships sr
        WHERE sr.id = subcontractor_relationship_id
        AND public.has_role_on_account(sr.subcontractor_account_id)
    )
);

-- 8. Grant permissions
GRANT SELECT ON public.subcontractor_charge_code_markups TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.subcontractor_charge_code_markups TO authenticated;
GRANT SELECT ON public.subcontractor_charge_markups_view TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_subcontractor_charge_markup(UUID, UUID, TIMESTAMPTZ) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calculate_subcontractor_markup_amount(NUMERIC, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC) TO authenticated;

-- 9. Add triggers for audit
CREATE TRIGGER trigger_set_subcontractor_charge_markups_timestamps
    BEFORE UPDATE ON public.subcontractor_charge_code_markups
    FOR EACH ROW EXECUTE FUNCTION public.trigger_set_timestamps();

CREATE TRIGGER trigger_set_subcontractor_charge_markups_user_tracking
    BEFORE INSERT OR UPDATE ON public.subcontractor_charge_code_markups
    FOR EACH ROW EXECUTE FUNCTION public.trigger_set_user_tracking();

-- 10. Comments
COMMENT ON TABLE public.subcontractor_charge_code_markups IS 'Stores markup percentages for specific charge codes from subcontractors, enabling granular pricing control';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.markup_percentage IS 'Percentage markup to apply to this charge code (e.g., 15.5000 for 15.5%)';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.markup_type IS 'Type of markup: percentage, fixed, or none';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.fixed_markup_amount IS 'Fixed dollar amount to add when markup_type is fixed';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.priority IS 'Priority for conflicting rules (lower number = higher priority)';
COMMENT ON COLUMN public.subcontractor_charge_code_markups.conditions IS 'JSON field for future conditional markup rules (e.g., volume-based)';

COMMENT ON FUNCTION public.get_subcontractor_charge_markup(UUID, UUID, TIMESTAMPTZ) IS 'Gets the effective markup configuration for a specific charge code and subcontractor relationship';
COMMENT ON FUNCTION public.calculate_subcontractor_markup_amount(NUMERIC, NUMERIC, TEXT, NUMERIC, NUMERIC, NUMERIC) IS 'Calculates the final amount after applying markup with min/max limits';

COMMENT ON VIEW public.subcontractor_charge_markups_view IS 'Comprehensive view of charge code markups with related subcontractor and charge code details'; 