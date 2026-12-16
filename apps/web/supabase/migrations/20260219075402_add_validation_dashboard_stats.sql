-- =====================================================
-- VALIDATION DASHBOARD STATS RPCs
-- Provides aggregated validation metrics for the dashboard
-- =====================================================

-- 1. get_validation_stats: Returns overall validation metrics for an account
CREATE OR REPLACE FUNCTION public.get_validation_stats(p_account_id uuid)
RETURNS TABLE (
    total_validated bigint,
    pass_count bigint,
    fail_count bigint,
    pass_rate numeric,
    total_discrepancies bigint,
    total_savings_identified numeric,
    avg_validation_duration_ms numeric,
    pending_rate_card_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Verify user has access to this account
    IF NOT public.has_role_on_account(p_account_id) THEN
        RAISE EXCEPTION 'Access denied: insufficient permissions to view validation stats';
    END IF;

    RETURN QUERY
    WITH validation_metrics AS (
        SELECT
            count(*)::bigint AS total,
            count(*) FILTER (WHERE ivr.total_discrepancies = 0)::bigint AS passed,
            count(*) FILTER (WHERE ivr.total_discrepancies > 0)::bigint AS failed,
            COALESCE(sum(ivr.total_discrepancies), 0)::bigint AS discrepancies,
            COALESCE(sum(ivr.total_overcharge_amount), 0)::numeric AS savings,
            COALESCE(avg(ivr.validation_duration_ms), 0)::numeric AS avg_duration
        FROM public.invoice_validation_results ivr
        WHERE ivr.account_id = p_account_id
          AND ivr.validation_status = 'completed'
    ),
    pending_count AS (
        SELECT count(*)::bigint AS cnt
        FROM public.invoices i
        WHERE i.account_id = p_account_id
          AND i.status = 'pending_rate_card'
    )
    SELECT
        vm.total AS total_validated,
        vm.passed AS pass_count,
        vm.failed AS fail_count,
        CASE
            WHEN vm.total > 0 THEN ROUND((vm.passed::numeric / vm.total::numeric) * 100, 2)
            ELSE 0::numeric
        END AS pass_rate,
        vm.discrepancies AS total_discrepancies,
        vm.savings AS total_savings_identified,
        ROUND(vm.avg_duration, 2) AS avg_validation_duration_ms,
        pc.cnt AS pending_rate_card_count
    FROM validation_metrics vm
    CROSS JOIN pending_count pc;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_validation_stats(uuid) TO authenticated, service_role;

-- Add documentation
COMMENT ON FUNCTION public.get_validation_stats(uuid) IS
    'Returns aggregated validation metrics for an account dashboard including pass rate, discrepancy count, savings identified, and pending rate card count.';


-- 2. get_top_discrepancy_types: Returns top discrepancy types by frequency for an account
CREATE OR REPLACE FUNCTION public.get_top_discrepancy_types(
    p_account_id uuid,
    p_limit int DEFAULT 5
)
RETURNS TABLE (
    discrepancy_type varchar,
    count bigint,
    total_amount numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- Verify user has access to this account
    IF NOT public.has_role_on_account(p_account_id) THEN
        RAISE EXCEPTION 'Access denied: insufficient permissions to view discrepancy types';
    END IF;

    RETURN QUERY
    SELECT
        liv.discrepancy_type,
        count(*)::bigint AS count,
        COALESCE(sum(abs(liv.amount_difference)), 0)::numeric AS total_amount
    FROM public.line_item_validations liv
    INNER JOIN public.invoice_validation_results ivr
        ON liv.validation_result_id = ivr.id
    WHERE ivr.account_id = p_account_id
      AND ivr.validation_status = 'completed'
      AND liv.discrepancy_type IS NOT NULL
      AND liv.validation_status = 'discrepancy'
    GROUP BY liv.discrepancy_type
    ORDER BY count(*) DESC
    LIMIT p_limit;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_top_discrepancy_types(uuid, int) TO authenticated, service_role;

-- Add documentation
COMMENT ON FUNCTION public.get_top_discrepancy_types(uuid, int) IS
    'Returns the top N discrepancy types by frequency for an account, including total monetary amount per type.';
