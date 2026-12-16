-- Create rate_card_approvers table for managing who can approve rate cards
CREATE TABLE IF NOT EXISTS public.rate_card_approvers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES auth.users(id),
    UNIQUE(account_id, user_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_approvers_account_id ON rate_card_approvers(account_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_approvers_user_id ON rate_card_approvers(user_id);

-- Enable RLS
ALTER TABLE rate_card_approvers ENABLE ROW LEVEL SECURITY;

-- RLS policies
-- Users can view approvers for their accounts
CREATE POLICY "rate_card_approvers_select" ON rate_card_approvers
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM accounts_memberships
            WHERE account_id = rate_card_approvers.account_id
            AND user_id = auth.uid()
        )
    );

-- Users with rate_cards.manage permission can manage approvers
CREATE POLICY "rate_card_approvers_insert" ON rate_card_approvers
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

CREATE POLICY "rate_card_approvers_update" ON rate_card_approvers
    FOR UPDATE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

CREATE POLICY "rate_card_approvers_delete" ON rate_card_approvers
    FOR DELETE
    TO authenticated
    USING (
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

-- Create rate_card_approvals table for tracking approval requests
CREATE TABLE IF NOT EXISTS public.rate_card_approvals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rate_card_id UUID NOT NULL REFERENCES rate_cards(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    approver_email VARCHAR(255) NOT NULL,
    approver_name VARCHAR(255),
    approval_role VARCHAR(100),
    approval_sequence INTEGER DEFAULT 1,
    is_final_approver BOOLEAN DEFAULT false,
    approval_status VARCHAR(50) DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
    approval_token UUID DEFAULT gen_random_uuid(),
    approver_user_id UUID REFERENCES auth.users(id),
    approved_at TIMESTAMPTZ,
    rejected_at TIMESTAMPTZ,
    comments TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_rate_card_id ON rate_card_approvals(rate_card_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_account_id ON rate_card_approvals(account_id);
CREATE INDEX IF NOT EXISTS idx_rate_card_approvals_token ON rate_card_approvals(approval_token);

-- Enable RLS
ALTER TABLE rate_card_approvals ENABLE ROW LEVEL SECURITY;

-- RLS policies for rate_card_approvals
-- Users can view approvals for rate cards in their accounts
CREATE POLICY "rate_card_approvals_select" ON rate_card_approvals
    FOR SELECT
    TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM accounts_memberships
            WHERE account_id = rate_card_approvals.account_id
            AND user_id = auth.uid()
        )
    );

-- System can insert approvals (via functions)
CREATE POLICY "rate_card_approvals_insert" ON rate_card_approvals
    FOR INSERT
    TO authenticated
    WITH CHECK (true); -- Controlled by function logic

-- Approvers can update their own approvals
CREATE POLICY "rate_card_approvals_update" ON rate_card_approvals
    FOR UPDATE
    TO authenticated
    USING (
        approver_user_id = auth.uid() OR
        public.has_permission(auth.uid(), account_id, 'rate_cards.manage')
    );

-- Add comment
COMMENT ON TABLE rate_card_approvers IS 'Stores users who are designated as rate card approvers for an account';
COMMENT ON TABLE rate_card_approvals IS 'Tracks individual approval requests and their status for rate cards';