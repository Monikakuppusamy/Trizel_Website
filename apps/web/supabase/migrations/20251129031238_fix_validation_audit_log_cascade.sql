-- Fix validation_audit_log foreign key constraint to allow invoice deletion
-- The original constraint was created without ON DELETE CASCADE

-- Drop the existing constraint (if it exists with different names)
ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS validation_audit_log_invoice_id_fkey;

ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS fk_validation_audit_log_invoice;

-- Re-add the constraint with ON DELETE CASCADE
-- This ensures when an invoice is deleted, its validation audit logs are also deleted
ALTER TABLE public.validation_audit_log
ADD CONSTRAINT validation_audit_log_invoice_id_fkey
FOREIGN KEY (invoice_id)
REFERENCES public.invoices(id)
ON DELETE CASCADE;

-- Also fix invoice_validation_results if it has similar issue
ALTER TABLE public.invoice_validation_results
DROP CONSTRAINT IF EXISTS invoice_validation_results_invoice_id_fkey;

ALTER TABLE public.invoice_validation_results
DROP CONSTRAINT IF EXISTS fk_invoice_validation_results_invoice;

ALTER TABLE public.invoice_validation_results
ADD CONSTRAINT invoice_validation_results_invoice_id_fkey
FOREIGN KEY (invoice_id)
REFERENCES public.invoices(id)
ON DELETE CASCADE;

-- Fix invoice_audit_trail constraint if needed
ALTER TABLE public.invoice_audit_trail
DROP CONSTRAINT IF EXISTS invoice_audit_trail_invoice_id_fkey;

ALTER TABLE public.invoice_audit_trail
ADD CONSTRAINT invoice_audit_trail_invoice_id_fkey
FOREIGN KEY (invoice_id)
REFERENCES public.invoices(id)
ON DELETE CASCADE;

-- Also ensure the audit trigger doesn't try to insert for DELETE operations
-- The trigger should skip insert when the invoice is being deleted
CREATE OR REPLACE FUNCTION public.audit_invoice_changes()
RETURNS trigger AS $$
BEGIN
    -- For DELETE operations, the invoice will be deleted, so we can't reference it
    -- Log to system_audit_log instead which doesn't have FK constraints
    IF TG_OP = 'DELETE' THEN
        -- Skip inserting to invoice_audit_trail for deletions
        -- The delete action is already logged in system_audit_log by the app
        RETURN OLD;
    END IF;

    -- For INSERT and UPDATE, log normally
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

COMMENT ON FUNCTION public.audit_invoice_changes() IS 'Audit function for invoice changes - skips DELETE as those are logged via system_audit_log';
