-- Allow approvers to read their own approval records
-- This fixes the case where a customer's personal account has no accounts_memberships row,
-- so the existing RLS policies (which check accounts_memberships) block access.
-- The approver should always be able to see approval records assigned to them.
CREATE POLICY "rate_card_approvals_approver_view"
ON public.rate_card_approvals
FOR SELECT TO authenticated
USING (approver_user_id = auth.uid());
