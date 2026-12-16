-- =====================================================
-- RATE VALIDATION TRIGGERS AND AUTOMATION
-- Automatically trigger validation when invoices are created or updated
-- =====================================================

-- Migration file: 20250624120004_rate_validation_triggers.sql

-- 1. CREATE APP CONFIG TABLE IF NOT EXISTS
-- Store configuration values for the validation engine
CREATE TABLE IF NOT EXISTS public.app_config (
    key VARCHAR(255) PRIMARY KEY,
    value TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;

-- Only super admins can manage app config
CREATE POLICY "app_config_super_admin_only" ON public.app_config
    FOR ALL TO authenticated
    USING (public.is_super_admin())
    WITH CHECK (public.is_super_admin());

-- Grant permissions
GRANT SELECT ON public.app_config TO authenticated;
GRANT ALL ON public.app_config TO service_role;

-- Insert validation config
INSERT INTO public.app_config (key, value)
VALUES ('rate_validation_edge_function_url', '')
ON CONFLICT (key) DO NOTHING;

-- 2. CREATE FUNCTION TO QUEUE VALIDATION
CREATE OR REPLACE FUNCTION public.queue_invoice_validation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_needs_validation BOOLEAN;
BEGIN
    -- Only process for 'received' or 'processing' invoices
    IF NEW.status NOT IN ('received', 'processing') THEN
        RETURN NEW;
    END IF;
    
    -- Check if validation is needed
    SELECT invoice_needs_validation(NEW.id) INTO v_needs_validation;
    
    IF v_needs_validation THEN
        -- Create a pending validation record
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
            
        -- Log the queued validation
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
$$;

-- 3. CREATE TRIGGER FOR INVOICE INSERTS
CREATE TRIGGER queue_validation_on_invoice_insert
    AFTER INSERT ON public.invoices
    FOR EACH ROW
    EXECUTE FUNCTION public.queue_invoice_validation();

-- 4. CREATE TRIGGER FOR INVOICE UPDATES
CREATE TRIGGER queue_validation_on_invoice_update
    AFTER UPDATE ON public.invoices
    FOR EACH ROW
    WHEN (
        -- Trigger when status changes to processing
        (OLD.status IS DISTINCT FROM NEW.status AND NEW.status IN ('received', 'processing'))
        OR
        -- Trigger when amount changes
        (OLD.total_amount IS DISTINCT FROM NEW.total_amount)
        OR
        -- Trigger when carrier changes
        (OLD.carrier_id IS DISTINCT FROM NEW.carrier_id)
    )
    EXECUTE FUNCTION public.queue_invoice_validation();

-- 5. CREATE TRIGGER FOR LINE ITEM CHANGES
CREATE OR REPLACE FUNCTION public.invalidate_validation_on_line_item_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Mark existing validation as outdated
    UPDATE public.invoice_validation_results
    SET 
        validation_status = 'outdated',
        updated_at = NOW()
    WHERE 
        invoice_id = COALESCE(NEW.invoice_id, OLD.invoice_id)
        AND validation_status = 'completed';
        
    -- Log the invalidation
    INSERT INTO public.validation_audit_log (
        invoice_id,
        action,
        action_data,
        performed_by
    ) VALUES (
        COALESCE(NEW.invoice_id, OLD.invoice_id),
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
$$;

-- 6. CREATE TRIGGERS FOR LINE ITEM CHANGES
CREATE TRIGGER invalidate_validation_on_line_item_insert
    AFTER INSERT ON public.invoice_line_items
    FOR EACH ROW
    EXECUTE FUNCTION public.invalidate_validation_on_line_item_change();

CREATE TRIGGER invalidate_validation_on_line_item_update
    AFTER UPDATE ON public.invoice_line_items
    FOR EACH ROW
    WHEN (
        -- Trigger when amount changes
        OLD.total_amount IS DISTINCT FROM NEW.total_amount
        OR
        -- Trigger when rate changes
        OLD.unit_rate IS DISTINCT FROM NEW.unit_rate
        OR
        -- Trigger when quantity changes
        OLD.quantity IS DISTINCT FROM NEW.quantity
    )
    EXECUTE FUNCTION public.invalidate_validation_on_line_item_change();

CREATE TRIGGER invalidate_validation_on_line_item_delete
    AFTER DELETE ON public.invoice_line_items
    FOR EACH ROW
    EXECUTE FUNCTION public.invalidate_validation_on_line_item_change();

-- 7. CREATE FUNCTION TO GET PENDING VALIDATIONS
CREATE OR REPLACE FUNCTION public.get_pending_validations(
    p_limit INTEGER DEFAULT 10
)
RETURNS TABLE (
    validation_id UUID,
    invoice_id UUID,
    account_id UUID,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        ivr.id as validation_id,
        ivr.invoice_id,
        ivr.account_id,
        ivr.created_at
    FROM public.invoice_validation_results ivr
    WHERE ivr.validation_status = 'pending'
    ORDER BY ivr.created_at ASC
    LIMIT p_limit;
END;
$$;

-- 8. CREATE FUNCTION TO MARK VALIDATION IN PROGRESS
CREATE OR REPLACE FUNCTION public.mark_validation_in_progress(
    p_validation_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_updated INTEGER;
BEGIN
    UPDATE public.invoice_validation_results
    SET 
        validation_status = 'in_progress',
        validation_started_at = NOW(),
        updated_at = NOW()
    WHERE 
        id = p_validation_id
        AND validation_status = 'pending';
        
    GET DIAGNOSTICS v_updated = ROW_COUNT;
    
    RETURN v_updated > 0;
END;
$$;

-- 9. CREATE VIEW FOR VALIDATION DASHBOARD
CREATE OR REPLACE VIEW public.validation_dashboard AS
SELECT 
    a.id as account_id,
    a.name as account_name,
    COUNT(DISTINCT ivr.id) FILTER (WHERE ivr.validation_status = 'completed') as completed_validations,
    COUNT(DISTINCT ivr.id) FILTER (WHERE ivr.validation_status = 'pending') as pending_validations,
    COUNT(DISTINCT ivr.id) FILTER (WHERE ivr.validation_status = 'failed') as failed_validations,
    SUM(ivr.total_savings_amount) FILTER (WHERE ivr.validation_status = 'completed') as total_savings,
    AVG(ivr.overall_confidence_score) FILTER (WHERE ivr.validation_status = 'completed') as avg_confidence,
    MAX(ivr.validation_completed_at) as last_validation_date
FROM public.accounts a
LEFT JOIN public.invoice_validation_results ivr ON a.id = ivr.account_id
GROUP BY a.id, a.name;

-- Grant permissions
GRANT SELECT ON public.validation_dashboard TO authenticated;

-- 10. CREATE INDEX FOR VALIDATION QUEUE
CREATE INDEX IF NOT EXISTS idx_validation_results_pending 
ON public.invoice_validation_results(created_at) 
WHERE validation_status = 'pending';

-- 11. ADD VALIDATION STATUS TO INVOICES VIEW
-- This allows easy filtering of invoices by validation status
CREATE OR REPLACE VIEW public.invoices_with_validation AS
SELECT 
    i.*,
    ivr.validation_status,
    ivr.total_discrepancies,
    ivr.total_savings_amount,
    ivr.overall_confidence_score,
    ivr.validation_completed_at,
    CASE 
        WHEN ivr.validation_status = 'completed' AND ivr.total_discrepancies > 0 THEN 'discrepancy_found'
        WHEN ivr.validation_status = 'completed' AND ivr.total_discrepancies = 0 THEN 'validated_clean'
        WHEN ivr.validation_status = 'failed' THEN 'validation_failed'
        WHEN ivr.validation_status IN ('pending', 'in_progress') THEN 'validation_pending'
        ELSE 'not_validated'
    END as validation_summary
FROM public.invoices i
LEFT JOIN LATERAL (
    SELECT *
    FROM public.invoice_validation_results
    WHERE invoice_id = i.id
    ORDER BY created_at DESC
    LIMIT 1
) ivr ON true;

-- Grant permissions
GRANT SELECT ON public.invoices_with_validation TO authenticated;

-- 12. ADD FUNCTION FOR BATCH VALIDATION
CREATE OR REPLACE FUNCTION public.queue_batch_validation(
    p_account_id UUID,
    p_invoice_ids UUID[]
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_queued INTEGER := 0;
    v_invoice_id UUID;
BEGIN
    -- Verify user has permission on the account
    IF NOT has_permission(auth.uid(), p_account_id, 'invoices.manage'::app_permissions) THEN
        RAISE EXCEPTION 'Insufficient permissions to queue validations';
    END IF;
    
    -- Queue validation for each invoice
    FOREACH v_invoice_id IN ARRAY p_invoice_ids
    LOOP
        -- Verify invoice belongs to account
        IF EXISTS (
            SELECT 1 FROM public.invoices 
            WHERE id = v_invoice_id AND account_id = p_account_id
        ) THEN
            INSERT INTO public.invoice_validation_results (
                invoice_id,
                account_id,
                validation_status,
                validation_method,
                created_by
            ) VALUES (
                v_invoice_id,
                p_account_id,
                'pending',
                'manual',
                auth.uid()
            )
            ON CONFLICT (invoice_id) DO UPDATE
            SET
                validation_status = 'pending',
                validation_method = 'manual',
                updated_at = NOW(),
                updated_by = auth.uid();
                
            v_queued := v_queued + 1;
        END IF;
    END LOOP;
    
    RETURN v_queued;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.queue_batch_validation(UUID, UUID[]) TO authenticated;

-- Migration completed
SELECT 'Rate validation triggers and automation created successfully!' as result;