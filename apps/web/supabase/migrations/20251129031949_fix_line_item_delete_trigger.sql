-- Fix the invalidate_validation_on_line_item_change function
-- When line items are deleted via CASCADE (from invoice deletion),
-- the function tries to INSERT into validation_audit_log with the deleted invoice_id
-- which violates the foreign key constraint.

-- Update the function to check if the invoice still exists before logging
CREATE OR REPLACE FUNCTION public.invalidate_validation_on_line_item_change()
RETURNS trigger AS $$
DECLARE
    v_invoice_id UUID;
    v_invoice_exists BOOLEAN;
BEGIN
    v_invoice_id := COALESCE(NEW.invoice_id, OLD.invoice_id);

    -- Check if the invoice still exists (it might be deleted via CASCADE)
    SELECT EXISTS(SELECT 1 FROM public.invoices WHERE id = v_invoice_id) INTO v_invoice_exists;

    -- If invoice doesn't exist (deleted via CASCADE), skip the audit log
    IF NOT v_invoice_exists THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    -- Mark existing validation as outdated
    UPDATE public.invoice_validation_results
    SET
        validation_status = 'outdated',
        updated_at = NOW()
    WHERE
        invoice_id = v_invoice_id
        AND validation_status = 'completed';

    -- Log the invalidation (only if invoice exists)
    INSERT INTO public.validation_audit_log (
        invoice_id,
        action,
        action_data,
        performed_by
    ) VALUES (
        v_invoice_id,
        'validation_invalidated',
        jsonb_build_object(
            'reason', 'line_item_change',
            'trigger_event', TG_OP,
            'line_item_id', COALESCE(NEW.id, OLD.id)
        ),
        auth.uid()
    );

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '';

-- Also update queue_invoice_validation to be safe
CREATE OR REPLACE FUNCTION public.queue_invoice_validation()
RETURNS trigger AS $$
DECLARE
    v_needs_validation BOOLEAN;
    v_invoice_exists BOOLEAN;
BEGIN
    -- Skip if called by service_role (Edge Functions)
    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    -- Only process for 'received' or 'processing' invoices
    IF NEW.status NOT IN ('received', 'processing') THEN
        RETURN NEW;
    END IF;

    -- Check if the invoice still exists
    SELECT EXISTS(SELECT 1 FROM public.invoices WHERE id = NEW.id) INTO v_invoice_exists;

    IF NOT v_invoice_exists THEN
        RETURN NEW;
    END IF;

    SELECT public.invoice_needs_validation(NEW.id) INTO v_needs_validation;

    IF v_needs_validation THEN
        INSERT INTO public.invoice_validation_results (
            invoice_id,
            account_id,
            validation_status,
            validation_method,
            total_line_items,
            invoice_total_amount,
            created_by
        )
        SELECT
            NEW.id,
            NEW.account_id,
            'pending',
            'automatic',
            COUNT(*),
            NEW.total_amount,
            NEW.created_by
        FROM public.invoice_line_items
        WHERE invoice_id = NEW.id
        ON CONFLICT (invoice_id) DO UPDATE
        SET
            validation_status = 'pending',
            updated_at = NOW();

        INSERT INTO public.validation_audit_log (
            invoice_id,
            action,
            action_data,
            performed_by
        ) VALUES (
            NEW.id,
            'validation_queued',
            jsonb_build_object(
                'trigger_event', TG_OP,
                'invoice_status', NEW.status
            ),
            auth.uid()
        );
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '';

COMMENT ON FUNCTION public.invalidate_validation_on_line_item_change() IS 'Invalidates validation when line items change - checks if invoice exists to handle CASCADE deletes';
COMMENT ON FUNCTION public.queue_invoice_validation() IS 'Queues invoice for validation - checks if invoice exists to handle edge cases';
