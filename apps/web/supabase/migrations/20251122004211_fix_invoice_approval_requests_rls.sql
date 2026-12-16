-- Fix RLS policies for invoice_approval_requests to avoid direct access to auth.users table
-- The direct access to auth.users causes "permission denied for table users" errors

-- Drop existing policies
DROP POLICY IF EXISTS "Users can view approval requests for their accounts" ON public.invoice_approval_requests;
DROP POLICY IF EXISTS "Approvers can update their approval requests" ON public.invoice_approval_requests;

-- Create fixed SELECT policy that doesn't access auth.users directly
-- Users can view approval requests if:
-- 1. They are a member of the account (team member)
-- 2. They are the approver (by user_id)
-- 3. They are the requester
CREATE POLICY "Users can view approval requests for their accounts" ON public.invoice_approval_requests
    FOR SELECT TO authenticated 
    USING (
        -- User is a member of the account
        account_id IN (
            SELECT account_id FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        -- OR user is the approver by user_id (preferred method)
        OR approver_user_id = auth.uid()
        -- OR user is the requester
        OR requested_by = auth.uid()
    );

-- Create fixed UPDATE policy that doesn't access auth.users directly
-- Approvers can update their approval requests if they are the approver by user_id
CREATE POLICY "Approvers can update their approval requests" ON public.invoice_approval_requests
    FOR UPDATE TO authenticated 
    USING (
        approver_user_id = auth.uid()
    )
    WITH CHECK (
        approver_user_id = auth.uid()
    );

