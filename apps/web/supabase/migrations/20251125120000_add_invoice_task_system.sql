-- ================================================
-- INVOICE VERIFICATION WORKFLOW - TASK SYSTEM
-- ================================================
-- This migration adds task/action item functionality to the invoice comments system
-- enabling an intermediate verification workflow between Shipper and LSP/Vendor

-- ================================================
-- ENUM TYPES
-- ================================================

-- Task status enum for tracking task lifecycle
CREATE TYPE public.task_status AS ENUM ('open', 'in_progress', 'resolved', 'cancelled');

-- ================================================
-- TASK CATEGORIES TABLE
-- ================================================

-- Task categories for categorizing action items
CREATE TABLE IF NOT EXISTS public.task_categories (
    id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
    account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    name varchar(100) NOT NULL,
    description text,
    is_default boolean DEFAULT false NOT NULL,
    created_at timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid REFERENCES auth.users(id),
    updated_at timestamptz DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT unique_category_per_account UNIQUE(account_id, name)
);

COMMENT ON TABLE public.task_categories IS 'Task categories for invoice action items, per account';

-- Enable RLS
ALTER TABLE public.task_categories ENABLE ROW LEVEL SECURITY;

-- Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.task_categories TO authenticated, service_role;

-- Indexes
CREATE INDEX idx_task_categories_account_id ON public.task_categories(account_id);

-- RLS Policies for task_categories
CREATE POLICY "task_categories_select" ON public.task_categories
    FOR SELECT TO authenticated
    USING (
        public.has_role_on_account(account_id)
        OR public.has_permission(auth.uid(), account_id, 'invoices.view'::app_permissions)
    );

CREATE POLICY "task_categories_insert" ON public.task_categories
    FOR INSERT TO authenticated
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'invoices.process'::app_permissions)
        OR public.has_permission(auth.uid(), account_id, 'invoices.admin'::app_permissions)
        OR public.is_account_owner(account_id)
    );

CREATE POLICY "task_categories_update" ON public.task_categories
    FOR UPDATE TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'invoices.admin'::app_permissions)
        OR public.is_account_owner(account_id)
    );

CREATE POLICY "task_categories_delete" ON public.task_categories
    FOR DELETE TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'invoices.admin'::app_permissions)
        OR public.is_account_owner(account_id)
    );

-- Insert default categories (will be inserted per-account via function)
-- These are the default categories that will be auto-created for new accounts
-- or can be manually inserted when needed

-- ================================================
-- EXTEND INVOICE_COMMENTS TABLE WITH TASK FIELDS
-- ================================================

-- Add task-specific columns to invoice_comments
ALTER TABLE public.invoice_comments
    ADD COLUMN IF NOT EXISTS is_action_item boolean DEFAULT false NOT NULL,
    ADD COLUMN IF NOT EXISTS assignee_user_id uuid REFERENCES auth.users(id),
    ADD COLUMN IF NOT EXISTS assignee_account_id uuid REFERENCES public.accounts(id),
    ADD COLUMN IF NOT EXISTS due_date timestamptz,
    ADD COLUMN IF NOT EXISTS task_status public.task_status DEFAULT 'open',
    ADD COLUMN IF NOT EXISTS task_category_id uuid REFERENCES public.task_categories(id),
    ADD COLUMN IF NOT EXISTS resolved_by uuid REFERENCES auth.users(id),
    ADD COLUMN IF NOT EXISTS resolved_at timestamptz;

-- Add CHECK constraint: when is_action_item = true, task_status must not be null
ALTER TABLE public.invoice_comments
    ADD CONSTRAINT check_task_status_not_null
    CHECK (is_action_item = false OR task_status IS NOT NULL);

-- Add CHECK constraint: at least one assignee when is_action_item = true
ALTER TABLE public.invoice_comments
    ADD CONSTRAINT check_task_has_assignee
    CHECK (is_action_item = false OR assignee_user_id IS NOT NULL OR assignee_account_id IS NOT NULL);

-- Create indexes for task-related queries
CREATE INDEX IF NOT EXISTS idx_invoice_comments_is_action_item
    ON public.invoice_comments(is_action_item) WHERE is_action_item = true;

CREATE INDEX IF NOT EXISTS idx_invoice_comments_task_status
    ON public.invoice_comments(task_status) WHERE is_action_item = true;

CREATE INDEX IF NOT EXISTS idx_invoice_comments_assignee_user_id
    ON public.invoice_comments(assignee_user_id) WHERE assignee_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoice_comments_assignee_account_id
    ON public.invoice_comments(assignee_account_id) WHERE assignee_account_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoice_comments_due_date
    ON public.invoice_comments(due_date) WHERE due_date IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_invoice_comments_task_category_id
    ON public.invoice_comments(task_category_id) WHERE task_category_id IS NOT NULL;

-- ================================================
-- FUNCTION: has_open_tasks
-- ================================================

-- Function to check if an invoice has any open tasks
CREATE OR REPLACE FUNCTION public.has_open_tasks(p_invoice_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.invoice_comments
        WHERE invoice_id = p_invoice_id
        AND is_action_item = true
        AND task_status IN ('open', 'in_progress')
    );
$$;

COMMENT ON FUNCTION public.has_open_tasks(uuid) IS 'Check if an invoice has any open or in-progress tasks';

GRANT EXECUTE ON FUNCTION public.has_open_tasks(uuid) TO authenticated, service_role;

-- ================================================
-- FUNCTION: get_open_task_count
-- ================================================

-- Function to get the count of open tasks for an invoice
CREATE OR REPLACE FUNCTION public.get_open_task_count(p_invoice_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT COUNT(*)::integer
    FROM public.invoice_comments
    WHERE invoice_id = p_invoice_id
    AND is_action_item = true
    AND task_status IN ('open', 'in_progress');
$$;

COMMENT ON FUNCTION public.get_open_task_count(uuid) IS 'Get count of open or in-progress tasks for an invoice';

GRANT EXECUTE ON FUNCTION public.get_open_task_count(uuid) TO authenticated, service_role;

-- ================================================
-- FUNCTION: ensure_default_task_categories
-- ================================================

-- Function to ensure default task categories exist for an account
CREATE OR REPLACE FUNCTION public.ensure_default_task_categories(p_account_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_category_names text[] := ARRAY[
        'Incorrect charge code',
        'Wrong amount',
        'Missing information',
        'Clarification needed',
        'Other'
    ];
    v_category_name text;
BEGIN
    -- Check if user has permission
    IF NOT (
        public.has_permission(auth.uid(), p_account_id, 'invoices.admin'::public.app_permissions)
        OR public.is_account_owner(p_account_id)
        OR current_user = 'service_role'
    ) THEN
        RAISE EXCEPTION 'Access denied: insufficient permissions';
    END IF;

    -- Insert default categories if they don't exist
    FOREACH v_category_name IN ARRAY v_category_names
    LOOP
        INSERT INTO public.task_categories (account_id, name, is_default)
        VALUES (p_account_id, v_category_name, true)
        ON CONFLICT (account_id, name) DO NOTHING;
    END LOOP;
END;
$$;

COMMENT ON FUNCTION public.ensure_default_task_categories(uuid) IS 'Ensure default task categories exist for an account';

GRANT EXECUTE ON FUNCTION public.ensure_default_task_categories(uuid) TO authenticated, service_role;

-- ================================================
-- EXTEND RLS POLICIES FOR CROSS-ACCOUNT TASK VISIBILITY
-- ================================================

-- Drop existing select policy to replace with enhanced version
DROP POLICY IF EXISTS "invoice_comments_select" ON public.invoice_comments;

-- Enhanced select policy that allows:
-- 1. Users with invoices.view permission on the invoice's account
-- 2. Users with a role on the invoice's account
-- 3. Users assigned to tasks (via assignee_user_id)
-- 4. Members of accounts assigned to tasks (via assignee_account_id)
-- 5. LSPs/Vendors with vendor_relationships to the shipper account
CREATE POLICY "invoice_comments_select" ON public.invoice_comments
    FOR SELECT TO authenticated
    USING (
        -- Original access: user has role on invoice's account OR invoices.view permission
        EXISTS (
            SELECT 1 FROM public.invoices i
            WHERE i.id = invoice_comments.invoice_id
            AND (
                public.has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions)
                OR public.has_role_on_account(i.account_id)
            )
        )
        OR
        -- Task assignee access: user is directly assigned to this task
        (
            invoice_comments.is_action_item = true
            AND invoice_comments.assignee_user_id = auth.uid()
        )
        OR
        -- LSP account access: user's account is assigned to this task
        (
            invoice_comments.is_action_item = true
            AND invoice_comments.assignee_account_id IS NOT NULL
            AND public.has_role_on_account(invoice_comments.assignee_account_id)
        )
        OR
        -- Vendor relationship access: user's LSP account has relationship with shipper
        EXISTS (
            SELECT 1
            FROM public.invoices i
            JOIN public.vendor_relationships vr ON vr.shipper_account_id = i.account_id
            WHERE i.id = invoice_comments.invoice_id
            AND public.has_role_on_account(vr.vendor_account_id)
        )
    );

-- Policy for updating task status by assignees
CREATE POLICY "invoice_comments_task_update" ON public.invoice_comments
    FOR UPDATE TO authenticated
    USING (
        -- Original creator can update
        created_by = auth.uid()
        OR
        -- Invoice admin/owner can update
        EXISTS (
            SELECT 1 FROM public.invoices i
            WHERE i.id = invoice_comments.invoice_id
            AND (
                public.has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions)
                OR public.is_account_owner(i.account_id)
            )
        )
        OR
        -- Task assignee can update task status
        (
            invoice_comments.is_action_item = true
            AND (
                invoice_comments.assignee_user_id = auth.uid()
                OR (
                    invoice_comments.assignee_account_id IS NOT NULL
                    AND public.has_role_on_account(invoice_comments.assignee_account_id)
                )
            )
        )
    );

-- ================================================
-- ACCOUNT SETTINGS FOR TASK ESCALATION
-- ================================================

-- Add task escalation settings to accounts table
ALTER TABLE public.accounts
    ADD COLUMN IF NOT EXISTS task_escalation_days integer;

-- Add CHECK constraint for escalation days
ALTER TABLE public.accounts
    ADD CONSTRAINT check_task_escalation_days_positive
    CHECK (task_escalation_days IS NULL OR task_escalation_days > 0);

COMMENT ON COLUMN public.accounts.task_escalation_days IS 'Number of days after which overdue tasks trigger escalation notification. NULL means disabled.';

-- ================================================
-- FUNCTION: get_invoice_tasks
-- ================================================

-- Function to get all tasks for an invoice with related data
CREATE OR REPLACE FUNCTION public.get_invoice_tasks(p_invoice_id uuid)
RETURNS TABLE (
    id uuid,
    invoice_id uuid,
    line_item_id uuid,
    content text,
    is_action_item boolean,
    assignee_user_id uuid,
    assignee_account_id uuid,
    due_date timestamptz,
    task_status public.task_status,
    task_category_id uuid,
    category_name varchar(100),
    resolved_by uuid,
    resolved_at timestamptz,
    created_at timestamptz,
    created_by uuid
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT
        ic.id,
        ic.invoice_id,
        ic.line_item_id,
        ic.content,
        ic.is_action_item,
        ic.assignee_user_id,
        ic.assignee_account_id,
        ic.due_date,
        ic.task_status,
        ic.task_category_id,
        tc.name as category_name,
        ic.resolved_by,
        ic.resolved_at,
        ic.created_at,
        ic.created_by
    FROM public.invoice_comments ic
    LEFT JOIN public.task_categories tc ON tc.id = ic.task_category_id
    WHERE ic.invoice_id = p_invoice_id
    AND ic.is_action_item = true
    ORDER BY
        CASE ic.task_status
            WHEN 'open' THEN 1
            WHEN 'in_progress' THEN 2
            WHEN 'resolved' THEN 3
            WHEN 'cancelled' THEN 4
        END,
        ic.due_date NULLS LAST,
        ic.created_at DESC;
$$;

COMMENT ON FUNCTION public.get_invoice_tasks(uuid) IS 'Get all tasks for an invoice with category information';

GRANT EXECUTE ON FUNCTION public.get_invoice_tasks(uuid) TO authenticated, service_role;

-- ================================================
-- FUNCTION: get_user_assigned_tasks
-- ================================================

-- Function to get all tasks assigned to a user or their accounts
CREATE OR REPLACE FUNCTION public.get_user_assigned_tasks(
    p_user_id uuid DEFAULT NULL,
    p_status public.task_status DEFAULT NULL
)
RETURNS TABLE (
    id uuid,
    invoice_id uuid,
    invoice_number varchar(100),
    invoice_account_id uuid,
    line_item_id uuid,
    content text,
    assignee_user_id uuid,
    assignee_account_id uuid,
    due_date timestamptz,
    task_status public.task_status,
    task_category_id uuid,
    category_name varchar(100),
    created_at timestamptz,
    created_by uuid
)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    SELECT
        ic.id,
        ic.invoice_id,
        inv.invoice_number,
        inv.account_id as invoice_account_id,
        ic.line_item_id,
        ic.content,
        ic.assignee_user_id,
        ic.assignee_account_id,
        ic.due_date,
        ic.task_status,
        ic.task_category_id,
        tc.name as category_name,
        ic.created_at,
        ic.created_by
    FROM public.invoice_comments ic
    JOIN public.invoices inv ON inv.id = ic.invoice_id
    LEFT JOIN public.task_categories tc ON tc.id = ic.task_category_id
    WHERE ic.is_action_item = true
    AND (
        -- Assigned directly to user
        ic.assignee_user_id = COALESCE(p_user_id, auth.uid())
        OR
        -- Assigned to an account the user belongs to
        (
            ic.assignee_account_id IS NOT NULL
            AND public.has_role_on_account(ic.assignee_account_id)
        )
    )
    AND (p_status IS NULL OR ic.task_status = p_status)
    ORDER BY
        CASE ic.task_status
            WHEN 'open' THEN 1
            WHEN 'in_progress' THEN 2
            WHEN 'resolved' THEN 3
            WHEN 'cancelled' THEN 4
        END,
        ic.due_date NULLS LAST,
        ic.created_at DESC;
$$;

COMMENT ON FUNCTION public.get_user_assigned_tasks(uuid, public.task_status) IS 'Get all tasks assigned to a user or their accounts';

GRANT EXECUTE ON FUNCTION public.get_user_assigned_tasks(uuid, public.task_status) TO authenticated, service_role;

-- ================================================
-- TRIGGER: Update timestamps on invoice_comments
-- ================================================

-- Ensure updated_at is set on task updates
CREATE OR REPLACE FUNCTION public.update_invoice_comment_timestamp()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

-- Drop if exists and recreate
DROP TRIGGER IF EXISTS update_invoice_comment_timestamp_trigger ON public.invoice_comments;

CREATE TRIGGER update_invoice_comment_timestamp_trigger
    BEFORE UPDATE ON public.invoice_comments
    FOR EACH ROW
    EXECUTE FUNCTION public.update_invoice_comment_timestamp();
