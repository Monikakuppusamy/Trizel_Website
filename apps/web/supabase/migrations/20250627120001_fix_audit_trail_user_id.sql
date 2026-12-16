-- Fix invoice_audit_trail user_id constraint to allow NULL values
-- This is needed for system operations and CSV uploads where user context might not be available

-- First, alter the column to allow NULL values
ALTER TABLE public.invoice_audit_trail 
ALTER COLUMN user_id DROP NOT NULL;

-- Add a comment explaining the change
COMMENT ON COLUMN public.invoice_audit_trail.user_id IS 'User who performed the action. Can be NULL for system operations.';

-- Create or replace any triggers that create audit trail entries to handle NULL user_id
-- This function safely gets the current user ID or returns NULL
CREATE OR REPLACE FUNCTION public.get_current_user_id()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    -- Try to get the current user ID
    -- Return NULL if not in an authenticated context
    RETURN auth.uid();
EXCEPTION
    WHEN OTHERS THEN
        RETURN NULL;
END;
$$;

-- Update any existing audit trail triggers to use this function
-- Example: If there's a trigger that automatically creates audit entries
CREATE OR REPLACE FUNCTION public.create_invoice_audit_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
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
        COALESCE(NEW.id, OLD.id)::text,
        TG_OP,
        CASE 
            WHEN TG_OP = 'DELETE' THEN row_to_json(OLD)
            WHEN TG_OP = 'UPDATE' THEN jsonb_build_object(
                'old', row_to_json(OLD),
                'new', row_to_json(NEW)
            )
            ELSE row_to_json(NEW)
        END,
        public.get_current_user_id() -- This will return NULL if no user context
    );
    
    RETURN NEW;
END;
$$;

-- Grant execute permission on the helper function
GRANT EXECUTE ON FUNCTION public.get_current_user_id() TO authenticated, service_role;

-- Also update the RLS policy to handle NULL user_id
DROP POLICY IF EXISTS invoice_audit_trail_read ON public.invoice_audit_trail;

CREATE POLICY invoice_audit_trail_read ON public.invoice_audit_trail
    FOR SELECT
    TO authenticated
    USING (
        invoice_id IN (
            SELECT id FROM public.invoices 
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );