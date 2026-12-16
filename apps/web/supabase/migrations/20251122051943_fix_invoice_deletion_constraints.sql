-- Fix invoice deletion constraints and add system-wide audit logging
-- This migration addresses two issues:
-- 1. validation_audit_log blocks invoice deletion (add cascade)
-- 2. Need system audit trail that survives invoice deletion

-- =====================================================
-- PART 1: Fix validation_audit_log foreign key constraint
-- =====================================================

-- Drop existing constraint
ALTER TABLE public.validation_audit_log
DROP CONSTRAINT IF EXISTS validation_audit_log_invoice_id_fkey;

-- Add constraint with ON DELETE CASCADE
-- When invoice is deleted, its validation audit logs are also deleted
ALTER TABLE public.validation_audit_log
ADD CONSTRAINT validation_audit_log_invoice_id_fkey
FOREIGN KEY (invoice_id)
REFERENCES public.invoices(id)
ON DELETE CASCADE;

-- =====================================================
-- PART 2: Create system-wide audit log table
-- =====================================================

-- This table tracks critical system actions (like deletions) that need to
-- survive even after the related records are deleted.
-- NO foreign keys to ensure audit records are never deleted.
CREATE TABLE IF NOT EXISTS public.system_audit_log (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,

    -- Action details
    action VARCHAR(50) NOT NULL, -- 'invoice_deleted', 'invoice_created', 'user_deleted', etc.
    entity_type VARCHAR(50) NOT NULL, -- 'invoice', 'user', 'account', etc.
    entity_id UUID NOT NULL, -- ID of the deleted/modified entity

    -- Entity snapshot (store key data before deletion)
    entity_snapshot JSONB, -- Store invoice data before deletion

    -- Who performed the action
    performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    performed_by_email VARCHAR(320), -- Store email in case user is deleted

    -- When and where
    performed_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
    ip_address INET,
    user_agent TEXT,

    -- Additional context
    reason TEXT, -- Optional: reason for deletion/action
    metadata JSONB -- Any additional context
);

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_system_audit_log_entity ON public.system_audit_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_system_audit_log_action ON public.system_audit_log(action);
CREATE INDEX IF NOT EXISTS idx_system_audit_log_performed_at ON public.system_audit_log(performed_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_audit_log_performed_by ON public.system_audit_log(performed_by);

-- Add comments
COMMENT ON TABLE public.system_audit_log IS 'System-wide audit log for critical actions that must survive record deletion';
COMMENT ON COLUMN public.system_audit_log.entity_snapshot IS 'Snapshot of entity data before deletion or modification';
COMMENT ON COLUMN public.system_audit_log.performed_by IS 'User who performed the action (nullable if user is deleted)';
COMMENT ON COLUMN public.system_audit_log.performed_by_email IS 'Email of user who performed action (preserved even if user deleted)';

-- Enable RLS
ALTER TABLE public.system_audit_log ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Only super admins and users with invoices.admin permission can view system audit logs
CREATE POLICY system_audit_log_select ON public.system_audit_log
FOR SELECT
TO authenticated
USING (
    public.is_super_admin() OR
    EXISTS (
        SELECT 1
        FROM public.accounts_memberships am
        JOIN public.role_permissions rp ON am.account_role = rp.role
        WHERE am.user_id = auth.uid()
        AND rp.permission = 'invoices.admin'
    )
);

-- Only service role can insert (via server actions)
CREATE POLICY system_audit_log_insert ON public.system_audit_log
FOR INSERT
TO service_role
WITH CHECK (true);

-- No updates or deletes allowed (audit logs are immutable)
-- Admins can view but not modify

-- Grant permissions
GRANT SELECT ON public.system_audit_log TO authenticated;
GRANT ALL ON public.system_audit_log TO service_role;
