-- Fix invoice_audit_trail to allow NULL user_id for system/service operations
-- When Edge Functions process invoices (e.g., email ingestion), there's no authenticated user
-- The user_id foreign key constraint fails because auth.uid() is NULL

-- Make user_id nullable in invoice_audit_trail
ALTER TABLE public.invoice_audit_trail
ALTER COLUMN user_id DROP NOT NULL;

-- Update the audit function to handle NULL user_id gracefully
CREATE OR REPLACE FUNCTION public.audit_invoice_changes()
RETURNS trigger AS $$
BEGIN
    -- Skip DELETE operations entirely - they are logged via system_audit_log
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    -- For INSERT and UPDATE, log to invoice_audit_trail
    -- user_id can be NULL for system operations (Edge Functions, service role)
    INSERT INTO public.invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id
    ) VALUES (
        COALESCE(NEW.id, OLD.id),
        TG_TABLE_NAME,
        COALESCE(NEW.id::text, OLD.id::text),
        TG_OP,
        CASE
            WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW))
            ELSE to_jsonb(NEW)
        END,
        auth.uid()  -- Will be NULL for service role operations, which is now allowed
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '';

-- Also make validation_audit_log.performed_by nullable for consistency
ALTER TABLE public.validation_audit_log
ALTER COLUMN performed_by DROP NOT NULL;

COMMENT ON COLUMN public.invoice_audit_trail.user_id IS 'User who performed the action. NULL for system/service operations (e.g., email ingestion, Edge Functions)';
COMMENT ON COLUMN public.validation_audit_log.performed_by IS 'User who performed the action. NULL for system/service operations';
