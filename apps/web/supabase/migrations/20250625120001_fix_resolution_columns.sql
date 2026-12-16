-- Add missing columns for resolution functionality
-- These columns are needed for the discrepancy resolution workflow

-- 1. Add resolution_completed_at to invoice_validation_results
ALTER TABLE public.invoice_validation_results 
ADD COLUMN IF NOT EXISTS resolution_completed_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES auth.users(id);

-- 2. Add resolution fields to line_item_validations
ALTER TABLE public.line_item_validations
ADD COLUMN IF NOT EXISTS resolution_type VARCHAR(50), -- 'accept_billed', 'use_expected', 'adjust_rate', 'dispute'
ADD COLUMN IF NOT EXISTS resolution_reason TEXT,
ADD COLUMN IF NOT EXISTS resolution_notes TEXT,
ADD COLUMN IF NOT EXISTS resolved_rate DECIMAL(12,2),
ADD COLUMN IF NOT EXISTS resolved_amount DECIMAL(12,2),
ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES auth.users(id);

-- 3. Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_line_item_validations_resolved_at ON public.line_item_validations(resolved_at);
CREATE INDEX IF NOT EXISTS idx_invoice_validation_results_resolution ON public.invoice_validation_results(resolution_completed_at);

-- 4. Create validation_audit_log table if it doesn't exist
CREATE TABLE IF NOT EXISTS public.validation_audit_log (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    invoice_id UUID NOT NULL REFERENCES public.invoices(id) ON DELETE CASCADE,
    action VARCHAR(50) NOT NULL,
    action_data JSONB,
    performed_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS on validation_audit_log
ALTER TABLE public.validation_audit_log ENABLE ROW LEVEL SECURITY;

-- RLS policy for validation_audit_log
CREATE POLICY validation_audit_log_read ON public.validation_audit_log
    FOR SELECT
    TO authenticated
    USING (
        invoice_id IN (
            SELECT id FROM public.invoices 
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );

-- 5. Create a function to force refresh validation results
-- This helps with the cache issue where changes to rate cards aren't immediately reflected
CREATE OR REPLACE FUNCTION public.force_refresh_validation(p_invoice_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Delete all existing validation results for this invoice
    DELETE FROM public.line_item_validations 
    WHERE validation_result_id IN (
        SELECT id FROM public.invoice_validation_results 
        WHERE invoice_id = p_invoice_id
    );
    
    DELETE FROM public.invoice_validation_results 
    WHERE invoice_id = p_invoice_id;
    
    -- The next validation will create fresh results
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.force_refresh_validation(UUID) TO authenticated;

-- 6. Update the cleanup function to handle resolution data
CREATE OR REPLACE FUNCTION public.cleanup_old_validation_results(p_invoice_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_keep_id UUID;
BEGIN
    -- Get the ID of the latest validation result to keep
    -- But preserve any that have resolution data
    SELECT id INTO v_keep_id
    FROM public.invoice_validation_results
    WHERE invoice_id = p_invoice_id
    AND (resolution_completed_at IS NOT NULL OR id = (
        SELECT id FROM public.invoice_validation_results 
        WHERE invoice_id = p_invoice_id 
        ORDER BY created_at DESC 
        LIMIT 1
    ))
    ORDER BY created_at DESC
    LIMIT 1;
    
    -- First, delete line item validations for old validation results
    DELETE FROM public.line_item_validations
    WHERE validation_result_id IN (
        SELECT id 
        FROM public.invoice_validation_results 
        WHERE invoice_id = p_invoice_id 
        AND id != v_keep_id
        AND resolution_completed_at IS NULL
    );
    
    -- Then delete old validation results that don't have resolution data
    DELETE FROM public.invoice_validation_results
    WHERE invoice_id = p_invoice_id
    AND id != v_keep_id
    AND resolution_completed_at IS NULL;
END;
$$;