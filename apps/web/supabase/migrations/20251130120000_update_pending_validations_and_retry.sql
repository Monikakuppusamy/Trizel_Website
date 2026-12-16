-- =====================================================
-- INVOICE VALIDATION CRON FIXES
-- Task Group 1: Update get_pending_validations() and Add Retry Tracking
-- =====================================================

-- 1.2 Add retry tracking columns to invoice_validation_results
ALTER TABLE public.invoice_validation_results
  ADD COLUMN IF NOT EXISTS validation_attempts INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_validation_attempt_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS next_retry_after TIMESTAMPTZ;

-- Create index for efficient retry queue queries
CREATE INDEX IF NOT EXISTS idx_validation_results_retry_queue
  ON public.invoice_validation_results (validation_status, next_retry_after)
  WHERE validation_status IN ('pending', 'failed');

-- Add index for invoice lookup
CREATE INDEX IF NOT EXISTS idx_validation_results_invoice_id
  ON public.invoice_validation_results (invoice_id);

-- 1.3 Update get_pending_validations() to query invoices directly
-- This replaces the old function that required pre-existing validation records
-- Must drop first because return type is changing
DROP FUNCTION IF EXISTS public.get_pending_validations(INTEGER);

CREATE OR REPLACE FUNCTION public.get_pending_validations(
    p_limit INTEGER DEFAULT 50
)
RETURNS TABLE (
    invoice_id UUID,
    account_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    RETURN QUERY
    SELECT
        i.id as invoice_id,
        i.account_id
    FROM public.invoices i
    WHERE
        -- Only invoices in processing or pending_rate_card status
        i.status IN ('processing', 'pending_rate_card')
        -- Must have extracted line items
        AND i.extracted_data IS NOT NULL
        AND i.extracted_data->>'line_items' IS NOT NULL
        AND jsonb_array_length(COALESCE(i.extracted_data->'line_items', '[]'::jsonb)) > 0
        -- Must have a vendor account for rate card matching
        AND i.vendor_account_id IS NOT NULL
        -- Exclude invoices that:
        -- 1. Have a successful validation in the last 24 hours, OR
        -- 2. Have a pending retry that hasn't reached its retry time yet
        AND NOT EXISTS (
            SELECT 1
            FROM public.invoice_validation_results ivr
            WHERE ivr.invoice_id = i.id
            AND (
                -- Recent successful validation
                (ivr.validation_status = 'completed' AND ivr.validation_completed_at > NOW() - INTERVAL '24 hours')
                -- Or pending retry not yet due
                OR (ivr.validation_status = 'pending' AND ivr.next_retry_after IS NOT NULL AND ivr.next_retry_after > NOW())
                -- Or permanently failed (max retries exceeded)
                OR (ivr.validation_status = 'failed' AND ivr.validation_attempts >= 3)
            )
        )
    ORDER BY i.created_at ASC
    LIMIT p_limit;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.get_pending_validations(INTEGER) TO authenticated, service_role;

-- Add comment for documentation
COMMENT ON FUNCTION public.get_pending_validations(INTEGER) IS
  'Returns invoices that need validation. Queries invoices table directly instead of requiring pre-created validation records. Excludes invoices with recent successful validation, pending retries not yet due, or permanently failed validations.';

-- 1.4 Create mark_validation_failed_with_retry() function for exponential backoff
CREATE OR REPLACE FUNCTION public.mark_validation_failed_with_retry(
    p_invoice_id UUID,
    p_account_id UUID,
    p_error_message TEXT,
    p_current_attempts INTEGER DEFAULT 0
)
RETURNS TABLE (
    validation_id UUID,
    new_status TEXT,
    retry_after TIMESTAMPTZ,
    is_permanent_failure BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_validation_id UUID;
    v_new_status TEXT;
    v_retry_after TIMESTAMPTZ;
    v_is_permanent BOOLEAN := FALSE;
    v_next_attempt INTEGER;
    v_backoff_interval INTERVAL;
BEGIN
    v_next_attempt := p_current_attempts + 1;

    -- Calculate backoff interval based on attempt number
    -- Attempt 1: 5 minutes
    -- Attempt 2: 30 minutes
    -- Attempt 3: 2 hours
    -- Attempt 4+: Permanent failure
    CASE v_next_attempt
        WHEN 1 THEN v_backoff_interval := INTERVAL '5 minutes';
        WHEN 2 THEN v_backoff_interval := INTERVAL '30 minutes';
        WHEN 3 THEN v_backoff_interval := INTERVAL '2 hours';
        ELSE
            v_is_permanent := TRUE;
            v_backoff_interval := NULL;
    END CASE;

    -- Determine new status
    IF v_is_permanent THEN
        v_new_status := 'failed';
        v_retry_after := NULL;
    ELSE
        v_new_status := 'pending';
        v_retry_after := NOW() + v_backoff_interval;
    END IF;

    -- Upsert the validation result
    INSERT INTO public.invoice_validation_results (
        invoice_id,
        account_id,
        validation_status,
        validation_attempts,
        last_validation_attempt_at,
        next_retry_after,
        error_message,
        updated_at
    )
    VALUES (
        p_invoice_id,
        p_account_id,
        v_new_status,
        v_next_attempt,
        NOW(),
        v_retry_after,
        p_error_message,
        NOW()
    )
    ON CONFLICT (invoice_id) DO UPDATE SET
        validation_status = v_new_status,
        validation_attempts = v_next_attempt,
        last_validation_attempt_at = NOW(),
        next_retry_after = v_retry_after,
        error_message = p_error_message,
        updated_at = NOW()
    RETURNING id INTO v_validation_id;

    -- Log the retry/failure in validation_audit_log if the table exists
    BEGIN
        INSERT INTO public.validation_audit_log (
            invoice_id,
            action,
            details,
            created_at
        )
        VALUES (
            p_invoice_id,
            CASE WHEN v_is_permanent THEN 'VALIDATION_PERMANENTLY_FAILED' ELSE 'VALIDATION_SCHEDULED_RETRY' END,
            jsonb_build_object(
                'attempt', v_next_attempt,
                'error_message', p_error_message,
                'next_retry_after', v_retry_after,
                'is_permanent_failure', v_is_permanent
            ),
            NOW()
        );
    EXCEPTION WHEN undefined_table THEN
        -- validation_audit_log table doesn't exist, skip logging
        NULL;
    END;

    RETURN QUERY SELECT v_validation_id, v_new_status, v_retry_after, v_is_permanent;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.mark_validation_failed_with_retry(UUID, UUID, TEXT, INTEGER) TO authenticated, service_role;

-- Add comment for documentation
COMMENT ON FUNCTION public.mark_validation_failed_with_retry(UUID, UUID, TEXT, INTEGER) IS
  'Marks a validation as failed with exponential backoff retry. Backoff schedule: 5min, 30min, 2hr. After 3 attempts, marks as permanently failed.';

-- Update the mark_validation_in_progress function to work with invoice_id
-- This is needed because we may not have a validation_id when starting
CREATE OR REPLACE FUNCTION public.mark_validation_in_progress_by_invoice(
    p_invoice_id UUID,
    p_account_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_validation_id UUID;
BEGIN
    -- Upsert validation record
    INSERT INTO public.invoice_validation_results (
        invoice_id,
        account_id,
        validation_status,
        validation_started_at,
        validation_attempts,
        last_validation_attempt_at,
        updated_at
    )
    VALUES (
        p_invoice_id,
        p_account_id,
        'in_progress',
        NOW(),
        COALESCE((
            SELECT validation_attempts + 1
            FROM public.invoice_validation_results
            WHERE invoice_id = p_invoice_id
        ), 1),
        NOW(),
        NOW()
    )
    ON CONFLICT (invoice_id) DO UPDATE SET
        validation_status = 'in_progress',
        validation_started_at = NOW(),
        validation_attempts = public.invoice_validation_results.validation_attempts + 1,
        last_validation_attempt_at = NOW(),
        updated_at = NOW()
    RETURNING id INTO v_validation_id;

    RETURN v_validation_id;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.mark_validation_in_progress_by_invoice(UUID, UUID) TO authenticated, service_role;

-- Add comment for documentation
COMMENT ON FUNCTION public.mark_validation_in_progress_by_invoice(UUID, UUID) IS
  'Creates or updates a validation result record to in_progress status. Returns the validation_id. Increments attempt counter.';
