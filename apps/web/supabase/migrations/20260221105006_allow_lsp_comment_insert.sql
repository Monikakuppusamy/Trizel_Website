-- Allow LSP/vendor users to insert comments on invoices they have access to.
-- Previously, only users with invoices.process permission or role on the
-- invoice's account could insert. This blocked LSP task assignees from replying.
--
-- Uses a SECURITY DEFINER helper to avoid self-referencing RLS recursion on
-- invoice_comments (the INSERT policy cannot query invoice_comments directly
-- because the SELECT policy would also fire, causing a 500).

-- Helper function: check if a user is assigned to any task on an invoice
-- Uses SECURITY DEFINER to bypass RLS when checking task assignments
CREATE OR REPLACE FUNCTION public.has_task_assignment_on_invoice(
    p_invoice_id uuid,
    p_user_id uuid
) RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.invoice_comments ic
        WHERE ic.invoice_id = p_invoice_id
        AND ic.is_action_item = true
        AND (
            ic.assignee_user_id = p_user_id
            OR (
                ic.assignee_account_id IS NOT NULL
                AND public.has_role_on_account(ic.assignee_account_id)
            )
        )
    );
$$;

GRANT EXECUTE ON FUNCTION public.has_task_assignment_on_invoice(uuid, uuid) TO authenticated;

-- Update the INSERT policy
DROP POLICY IF EXISTS "invoice_comments_insert" ON public.invoice_comments;

CREATE POLICY "invoice_comments_insert" ON public.invoice_comments
    FOR INSERT TO authenticated
    WITH CHECK (
        -- Original: user has role on invoice's account OR invoices.process permission
        (EXISTS (
            SELECT 1 FROM invoices i
            WHERE i.id = invoice_comments.invoice_id
            AND (
                has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions)
                OR has_role_on_account(i.account_id)
            )
        ))
        -- Task assignees can reply (via helper to avoid self-referencing RLS)
        OR has_task_assignment_on_invoice(invoice_comments.invoice_id, auth.uid())
        -- Vendor/LSP relationship members can reply
        OR (EXISTS (
            SELECT 1 FROM invoices i
            JOIN vendor_relationships vr ON vr.shipper_account_id = i.account_id
            WHERE i.id = invoice_comments.invoice_id
            AND has_role_on_account(vr.vendor_account_id)
        ))
    );
