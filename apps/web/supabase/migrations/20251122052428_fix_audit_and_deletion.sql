-- Fix two issues blocking invoice deletion:
-- 1. system_audit_log RLS preventing authenticated users from inserting
-- 2. invoice_audit_trail trigger trying to insert during deletion (causing FK violation)

-- =====================================================
-- PART 1: Fix system_audit_log RLS policy
-- =====================================================

-- Drop the old insert policy (service_role only)
DROP POLICY IF EXISTS system_audit_log_insert ON public.system_audit_log;

-- Create new insert policy for authenticated users
-- We still want to track who made the change, so authenticated users can insert
CREATE POLICY system_audit_log_insert ON public.system_audit_log
FOR INSERT
TO authenticated
WITH CHECK (
    -- Only allow inserting your own actions (performed_by must be current user)
    performed_by = auth.uid()
);

-- Also allow service_role to insert (for system actions)
CREATE POLICY system_audit_log_service_insert ON public.system_audit_log
FOR INSERT
TO service_role
WITH CHECK (true);

-- =====================================================
-- PART 2: Fix invoice_audit_trail trigger for DELETE
-- =====================================================

-- Update the audit trigger to skip DELETE operations
-- Deletions are now tracked in system_audit_log instead
CREATE OR REPLACE FUNCTION public.audit_invoice_changes()
RETURNS TRIGGER AS $$
BEGIN
    -- Skip audit trail if called by service_role (auth.uid() is null)
    -- This prevents infinite recursion when Edge Functions update invoices
    IF auth.uid() IS NULL THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    -- Skip DELETE operations - these are tracked in system_audit_log instead
    -- This prevents FK violations when trying to insert audit records for deleted invoices
    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    -- Only audit INSERT and UPDATE operations
    INSERT INTO public.invoice_audit_trail (
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        user_id
    ) VALUES (
        NEW.id,
        TG_TABLE_NAME,
        NEW.id::text,
        TG_OP,
        CASE
            WHEN TG_OP = 'UPDATE' THEN jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW))
            ELSE to_jsonb(NEW)
        END,
        auth.uid()
    );

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER
SET search_path = '';

-- Add comment explaining the change
COMMENT ON FUNCTION public.audit_invoice_changes() IS 'Audit trigger for invoices. Tracks INSERT and UPDATE operations. DELETE operations are tracked in system_audit_log to avoid FK violations.';
