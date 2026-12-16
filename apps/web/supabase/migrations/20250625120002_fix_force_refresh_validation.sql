-- Fix the force_refresh_validation function to preserve resolution data
-- This prevents resolved discrepancies from reappearing when re-validating

-- Drop the existing function
DROP FUNCTION IF EXISTS public.force_refresh_validation(UUID);

-- Create improved version that preserves resolution data
CREATE OR REPLACE FUNCTION public.force_refresh_validation(p_invoice_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_has_resolutions BOOLEAN;
BEGIN
    -- Check if there are any resolutions for this invoice
    SELECT EXISTS (
        SELECT 1 
        FROM public.line_item_validations liv
        JOIN public.invoice_validation_results ivr ON liv.validation_result_id = ivr.id
        WHERE ivr.invoice_id = p_invoice_id
        AND liv.resolved_at IS NOT NULL
    ) INTO v_has_resolutions;
    
    -- If there are resolutions, don't delete anything
    -- The validation service should handle updating existing records
    IF v_has_resolutions THEN
        -- Just mark the validation as needing refresh
        UPDATE public.invoice_validation_results
        SET validation_status = 'pending_refresh'
        WHERE invoice_id = p_invoice_id
        AND validation_status = 'completed';
        
        RETURN;
    END IF;
    
    -- Only delete if there are no resolutions
    DELETE FROM public.line_item_validations 
    WHERE validation_result_id IN (
        SELECT id FROM public.invoice_validation_results 
        WHERE invoice_id = p_invoice_id
    );
    
    DELETE FROM public.invoice_validation_results 
    WHERE invoice_id = p_invoice_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.force_refresh_validation(UUID) TO authenticated;

-- Create a function to get validation with preserved resolutions
CREATE OR REPLACE FUNCTION public.get_validation_with_resolutions(p_invoice_id UUID)
RETURNS TABLE (
    validation_id UUID,
    line_item_id UUID,
    resolution_type VARCHAR(50),
    resolution_reason TEXT,
    resolution_notes TEXT,
    resolved_rate DECIMAL(12,2),
    resolved_amount DECIMAL(12,2),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        liv.id,
        liv.line_item_id,
        liv.resolution_type,
        liv.resolution_reason,
        liv.resolution_notes,
        liv.resolved_rate,
        liv.resolved_amount,
        liv.resolved_at,
        liv.resolved_by
    FROM public.line_item_validations liv
    JOIN public.invoice_validation_results ivr ON liv.validation_result_id = ivr.id
    WHERE ivr.invoice_id = p_invoice_id
    AND liv.resolved_at IS NOT NULL
    ORDER BY liv.resolved_at DESC;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_validation_with_resolutions(UUID) TO authenticated;

-- Add a comment explaining the resolution data flow
COMMENT ON FUNCTION public.force_refresh_validation IS 
'Prepares an invoice for re-validation. If the invoice has resolved discrepancies, it preserves them to prevent data loss. Otherwise, it clears validation data for a fresh start.';