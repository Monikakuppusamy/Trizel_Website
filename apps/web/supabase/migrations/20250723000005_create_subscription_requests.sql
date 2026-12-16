-- Create subscription requests table for admin approval
CREATE TABLE IF NOT EXISTS public.subscription_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  pricing_tier_id UUID NOT NULL REFERENCES public.pricing_tiers(id),
  
  -- Request details
  plan_interval TEXT NOT NULL CHECK (plan_interval IN ('month', 'year')),
  requested_by UUID NOT NULL REFERENCES auth.users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  
  -- Approval details
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  review_notes TEXT,
  
  -- Subscription details (populated after approval)
  subscription_id TEXT, -- External subscription ID from billing system
  activated_at TIMESTAMPTZ,
  
  -- Metadata
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Create indexes
CREATE INDEX idx_subscription_requests_account_id ON public.subscription_requests(account_id);
CREATE INDEX idx_subscription_requests_status ON public.subscription_requests(status);
CREATE INDEX idx_subscription_requests_requested_by ON public.subscription_requests(requested_by);

-- Enable RLS
ALTER TABLE public.subscription_requests ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Users can view their own account's subscription requests
CREATE POLICY "Users can view own account subscription requests" ON public.subscription_requests
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(account_id) OR
    requested_by = auth.uid()
  );

-- Users with billing.manage permission can create subscription requests
CREATE POLICY "Users can create subscription requests" ON public.subscription_requests
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'billing.manage'::app_permissions)
  );

-- Only super admins can update subscription requests (for approval/rejection)
CREATE POLICY "Super admins can update subscription requests" ON public.subscription_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_subscription_request_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update updated_at
CREATE TRIGGER update_subscription_requests_updated_at
  BEFORE UPDATE ON public.subscription_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.update_subscription_request_updated_at();

-- Add comment
COMMENT ON TABLE public.subscription_requests IS 'Stores subscription plan change requests that require admin approval before processing';