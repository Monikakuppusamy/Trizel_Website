-- Add match_notes to the line_item_validations payload returned by
-- get_invoice_validation_summary, so the invoice detail UI can render the
-- structured per-line failure reason populated by the rate-validation
-- service (see rate-validation.service.ts buildMatchNotes — Plan B of
-- UOM-aware validation refactor).
--
-- match_notes is a JSON-serialized string with shape:
--   { reason, humanMessage, uom, uomDerivation: { n, source, gap } }
--
-- The UI parses humanMessage for direct render + uses `reason` for the
-- machine-readable failure-class tag.
--
-- Only changes added to the existing function:
--   - 'match_notes', liv.match_notes added to the jsonb_build_object
--
-- Everything else (signature, joins, filters, SUM logic) is preserved
-- byte-for-byte from the prior definition.

CREATE OR REPLACE FUNCTION public.get_invoice_validation_summary(p_invoice_id uuid)
RETURNS TABLE(
    validation_status character varying,
    total_discrepancies integer,
    total_savings numeric,
    confidence_score numeric,
    last_validated timestamp with time zone,
    total_line_items integer,
    matched_line_items integer,
    unmatched_line_items integer,
    expected_total numeric,
    line_item_validations jsonb
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
                    'rate_difference', liv.rate_difference,
                    'match_confidence', liv.match_confidence,
                    'discrepancy_type', liv.discrepancy_type,
                    'is_discrepancy', CASE
                        WHEN liv.validation_status IN ('discrepancy', 'unmatched') THEN true
                        ELSE false
                    END,
                    'matched_rate_card_id', liv.matched_rate_card_id,
                    'matched_lane_pair_id', liv.matched_lane_pair_id,
                    'match_criteria', liv.match_criteria,
                    -- NEW: structured failure-reason payload written by the
                    -- rate-validation service. The UI parses humanMessage
                    -- for direct display + uses `reason` as the
                    -- failure-class tag.
                    'match_notes', liv.match_notes,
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
        COALESCE((SELECT expected_total_amount FROM public.invoice_validation_results WHERE id = lv.id), 0)::DECIMAL(12,2),
        COALESCE(lval.validations, '[]'::jsonb)
    FROM latest_validation lv
    LEFT JOIN line_validations lval ON TRUE;
END;
$function$;
