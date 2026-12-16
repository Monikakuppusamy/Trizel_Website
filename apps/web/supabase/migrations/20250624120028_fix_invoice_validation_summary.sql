-- Drop the existing function if it exists
DROP FUNCTION IF EXISTS public.get_invoice_validation_summary(UUID);

-- Create a debug function to check line item validations
CREATE OR REPLACE FUNCTION public.debug_line_item_validations(p_invoice_id UUID)
RETURNS TABLE (
    validation_result_id UUID,
    line_item_id UUID,
    expected_amount DECIMAL(12,2),
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        liv.validation_result_id,
        liv.line_item_id,
        liv.expected_amount,
        liv.created_at
    FROM public.line_item_validations liv
    JOIN public.invoice_validation_results ivr ON ivr.id = liv.validation_result_id
    WHERE ivr.invoice_id = p_invoice_id
    ORDER BY liv.created_at DESC;
END;
$$;

-- Fix the get_invoice_validation_summary function to include line item validations
CREATE OR REPLACE FUNCTION public.get_invoice_validation_summary(p_invoice_id UUID)
RETURNS TABLE (
    validation_status VARCHAR(20),
    total_discrepancies INTEGER,
    total_savings DECIMAL(12,2),
    confidence_score DECIMAL(3,2),
    last_validated TIMESTAMPTZ,
    total_line_items INTEGER,
    matched_line_items INTEGER,
    unmatched_line_items INTEGER,
    expected_total DECIMAL(12,2),
    line_item_validations JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    WITH latest_validation AS (
        SELECT 
            ivr.id,
            ivr.validation_status,
            ivr.total_discrepancies,
            ivr.total_savings_amount,
            ivr.overall_confidence_score,
            ivr.validation_completed_at,
            ivr.total_line_items,
            ivr.matched_line_items,
            ivr.unmatched_line_items
        FROM public.invoice_validation_results ivr
        WHERE ivr.invoice_id = p_invoice_id
        ORDER BY ivr.created_at DESC
        LIMIT 1
    ),
    line_validations AS (
        SELECT 
            jsonb_agg(
                jsonb_build_object(
                    'id', liv.id,
                    'line_item_id', liv.line_item_id,
                    'validation_status', liv.validation_status,
                    'invoiced_amount', liv.invoiced_amount,
                    'invoiced_rate', liv.invoiced_rate,
                    'expected_amount', liv.expected_amount,
                    'expected_rate', liv.expected_rate,
                    'amount_difference', liv.amount_difference,
                    'match_confidence', liv.match_confidence,
                    'is_discrepancy', CASE 
                        WHEN liv.validation_status IN ('discrepancy', 'unmatched') THEN true 
                        ELSE false 
                    END,
                    'matched_rate_card_id', liv.matched_rate_card_id,
                    'matched_rate_card', CASE 
                        WHEN liv.matched_rate_card_id IS NOT NULL THEN 
                            jsonb_build_object(
                                'id', rc.id,
                                'name', COALESCE(rc.rate_card_name, rc.rate_card_id),
                                'code', rc.rate_card_id,
                                'carrier_id', rc.carrier_id,
                                'carrier_name', c.carrier_name
                            )
                        ELSE NULL
                    END
                ) ORDER BY liv.created_at
            ) FILTER (WHERE liv.id IS NOT NULL) as validations,
            SUM(
                CASE 
                    WHEN liv.validation_status = 'unmatched' THEN 0
                    ELSE COALESCE(liv.expected_amount, 0)
                END
            ) as expected_total
        FROM public.line_item_validations liv
        LEFT JOIN public.rate_cards rc ON rc.id = liv.matched_rate_card_id
        LEFT JOIN public.carriers c ON c.id = rc.carrier_id
        WHERE liv.validation_result_id = (SELECT id FROM latest_validation)
    )
    SELECT 
        lv.validation_status,
        lv.total_discrepancies,
        lv.total_savings_amount,
        lv.overall_confidence_score,
        lv.validation_completed_at,
        lv.total_line_items,
        lv.matched_line_items,
        lv.unmatched_line_items,
        -- Use the pre-calculated expected_total_amount from invoice_validation_results
        COALESCE((SELECT expected_total_amount FROM public.invoice_validation_results WHERE id = lv.id), 0)::DECIMAL(12,2),
        COALESCE(lval.validations, '[]'::jsonb)
    FROM latest_validation lv
    LEFT JOIN line_validations lval ON TRUE;
END;
$$;

-- Create a function to clean up old validation results for an invoice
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
    SELECT id INTO v_keep_id
    FROM public.invoice_validation_results
    WHERE invoice_id = p_invoice_id
    ORDER BY created_at DESC
    LIMIT 1;
    
    -- First, delete line item validations for old validation results
    DELETE FROM public.line_item_validations
    WHERE validation_result_id IN (
        SELECT id 
        FROM public.invoice_validation_results 
        WHERE invoice_id = p_invoice_id 
        AND (id != v_keep_id OR v_keep_id IS NULL)
    );
    
    -- Then delete all old validation results for this invoice
    DELETE FROM public.invoice_validation_results
    WHERE invoice_id = p_invoice_id
    AND (id != v_keep_id OR v_keep_id IS NULL);
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.get_invoice_validation_summary(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_old_validation_results(UUID) TO authenticated;