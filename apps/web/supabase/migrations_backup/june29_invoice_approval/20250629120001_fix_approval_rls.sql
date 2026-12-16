-- Fix RLS policy for approval requests to allow approvers to see their requests
-- even if they are not team members

-- Drop the existing policy
DROP POLICY IF EXISTS "Users can view approval requests for their accounts" ON public.invoice_approval_requests;

-- Create a more permissive policy
CREATE POLICY "Users can view approval requests" ON public.invoice_approval_requests
    FOR SELECT TO authenticated 
    USING (
        -- User is a member of the account
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        -- OR user is the approver (by email or user_id)
        OR approver_email = (SELECT email FROM auth.users WHERE id = auth.uid())
        OR approver_user_id = auth.uid()
        -- OR user is the requester
        OR requested_by = auth.uid()
    );