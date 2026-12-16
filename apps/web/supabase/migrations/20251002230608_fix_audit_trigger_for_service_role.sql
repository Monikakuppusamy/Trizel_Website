-- Fix audit trigger to handle service_role calls where auth.uid() is null
-- This prevents infinite recursion when Edge Functions update invoices
CREATE OR REPLACE FUNCTION public.audit_invoice_changes()
RETURNS TRIGGER AS $$
BEGIN
    -- Skip audit trail if called by service_role (auth.uid() is null)
    -- This prevents infinite recursion when Edge Functions update invoices
    IF auth.uid() IS NULL THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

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
            WHEN TG_OP = 'DELETE' THEN to_jsonb(OLD)
            WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW))
            ELSE to_jsonb(NEW)
        END,
        auth.uid()
    );

    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '';
