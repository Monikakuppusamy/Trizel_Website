-- Add UPDATE policy for invoice_approval_requests to allow cancellation

-- Create policy for updating approval requests
CREATE POLICY "Users can update their approval requests" ON public.invoice_approval_requests
    FOR UPDATE TO authenticated 
    USING (
        -- User is the requester
        requested_by = auth.uid()
        -- OR user is a member of the account
        OR EXISTS (
            SELECT 1 FROM public.accounts_memberships
            WHERE account_id = invoice_approval_requests.account_id
            AND user_id = auth.uid()
        )
    );

-- Also ensure audit trail can be inserted
CREATE POLICY "Users can insert audit trail for their actions" ON public.invoice_audit_trail
    FOR INSERT TO authenticated
    WITH CHECK (
        -- User must be authenticated and inserting their own actions
        user_id = auth.uid()
        -- And must have access to the invoice
        AND invoice_id IN (
            SELECT id FROM public.invoices 
            WHERE account_id IN (
                SELECT account_id FROM public.accounts_memberships 
                WHERE user_id = auth.uid()
            )
        )
    );