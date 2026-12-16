-- Simplify RLS policy to avoid auth.users table access issues

-- Drop the existing policy
DROP POLICY IF EXISTS "Users can view approval requests" ON public.invoice_approval_requests;

-- Create a simpler policy that doesn't need to access auth.users
CREATE POLICY "Users can view approval requests simplified" ON public.invoice_approval_requests
    FOR SELECT TO authenticated 
    USING (
        -- User is a member of the account
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        -- OR user is the approver by user_id
        OR approver_user_id = auth.uid()
        -- OR user is the requester
        OR requested_by = auth.uid()
    );