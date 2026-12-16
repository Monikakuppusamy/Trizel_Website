-- Fix the audit trigger to not fire on DELETE operations
-- DELETE operations are already logged via system_audit_log in the application layer
-- The trigger was trying to insert into invoice_audit_trail AFTER the invoice was deleted,
-- which violates the foreign key constraint

-- Drop the existing trigger that fires on INSERT, UPDATE, and DELETE
DROP TRIGGER IF EXISTS audit_invoices_trigger ON public.invoices;

-- Recreate the trigger to only fire on INSERT and UPDATE (not DELETE)
CREATE TRIGGER audit_invoices_trigger
    AFTER INSERT OR UPDATE ON public.invoices
    FOR EACH ROW EXECUTE FUNCTION public.audit_invoice_changes();

-- Also update the function to be extra safe (in case it's called elsewhere)
CREATE OR REPLACE FUNCTION public.audit_invoice_changes()
RETURNS trigger AS $$
BEGIN
    -- Skip DELETE operations entirely - they are logged via system_audit_log
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    -- For INSERT and UPDATE, log to invoice_audit_trail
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
        COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '';

COMMENT ON TRIGGER audit_invoices_trigger ON public.invoices IS 'Audit trigger for invoice changes - only fires on INSERT and UPDATE, not DELETE';
