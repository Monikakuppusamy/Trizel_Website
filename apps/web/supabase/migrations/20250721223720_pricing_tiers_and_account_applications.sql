-- Migration: Pricing Tiers and Account Applications
-- Date: July 22, 2025
-- Description: Implements pricing tiers, metered billing, and account application system

-- 1. Pricing tiers configuration
CREATE TABLE IF NOT EXISTS public.pricing_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_type text NOT NULL CHECK (account_type IN ('lsp', 'shipper')),
  tier_name text NOT NULL, -- 'starter', 'professional', 'enterprise_standard', etc.
  display_name text NOT NULL, -- 'Starter', 'Professional', etc.
  monthly_price decimal(10,2) NOT NULL,
  annual_price decimal(10,2), -- With 15% discount
  
  -- LSP-specific limits
  included_customer_accounts integer, -- null for shipper
  included_lane_pairs integer, -- null for shipper
  
  -- Shipper-specific limits  
  included_lsp_connections integer, -- null for LSP
  
  -- Common limits
  included_users integer NOT NULL,
  included_monthly_invoices integer NOT NULL,
  
  -- Features (JSON for flexibility)
  features jsonb NOT NULL DEFAULT '{}',
  
  -- Overages
  overage_rates jsonb DEFAULT '{}', -- {"additional_user": 25, "additional_invoice": 2}
  
  -- Sorting and display
  sort_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  is_popular boolean DEFAULT false, -- For UI highlighting
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  UNIQUE(account_type, tier_name)
);

-- 2. Metered pricing rules (usage-based pricing)
CREATE TABLE IF NOT EXISTS public.metered_pricing_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_tier_id uuid REFERENCES pricing_tiers(id) ON DELETE CASCADE,
  resource_type text NOT NULL, -- 'invoice', 'user', 'customer_account', 'lsp_connection'
  
  -- Tier brackets
  from_quantity integer NOT NULL,
  to_quantity integer, -- null means unlimited
  price_per_unit decimal(10,2) NOT NULL,
  
  created_at timestamptz DEFAULT now(),
  UNIQUE(pricing_tier_id, resource_type, from_quantity)
);

-- 3. Account subscriptions
CREATE TABLE IF NOT EXISTS public.account_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id) NOT NULL UNIQUE,
  pricing_tier_id uuid REFERENCES pricing_tiers(id) NOT NULL,
  status text CHECK (status IN ('pending_approval', 'active', 'suspended', 'cancelled', 'past_due')) DEFAULT 'pending_approval',
  
  -- Billing
  billing_cycle text CHECK (billing_cycle IN ('monthly', 'annual')) DEFAULT 'monthly',
  billing_email text,
  next_billing_date date,
  payment_method_id text, -- Stripe/payment gateway reference
  
  -- Current billing period
  current_period_start date NOT NULL DEFAULT CURRENT_DATE,
  current_period_end date NOT NULL DEFAULT (CURRENT_DATE + INTERVAL '1 month')::date,
  
  -- Approval workflow
  approved_by uuid REFERENCES auth.users,
  approved_at timestamptz,
  approval_notes text,
  rejection_reason text,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 4. Usage tracking (for metered billing)
CREATE TABLE IF NOT EXISTS public.usage_tracking (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id) NOT NULL,
  resource_type text NOT NULL,
  quantity integer NOT NULL DEFAULT 0,
  period_start date NOT NULL,
  period_end date NOT NULL,
  
  -- Breakdown by tiers
  included_quantity integer DEFAULT 0,
  billable_quantity integer DEFAULT 0,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  UNIQUE(account_id, resource_type, period_start)
);

-- 5. Shipper account applications (for customers creating shipper accounts)
CREATE TABLE IF NOT EXISTS public.shipper_account_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_user_id uuid REFERENCES auth.users NOT NULL,
  originating_lsp_account_id uuid REFERENCES accounts(id), -- Which LSP they came from
  
  -- Company details
  company_name text NOT NULL,
  company_email text NOT NULL,
  company_website text,
  company_phone text,
  company_address text,
  tax_id text,
  
  -- Selected pricing
  requested_pricing_tier_id uuid REFERENCES pricing_tiers(id),
  
  -- Status
  status text DEFAULT 'draft' CHECK (status IN (
    'draft', 'submitted', 'documents_pending', 'under_review', 
    'approved', 'rejected', 'abandoned'
  )),
  
  -- Approval workflow
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES auth.users,
  reviewed_at timestamptz,
  rejection_reason text,
  
  -- Created account (after approval)
  created_shipper_account_id uuid REFERENCES accounts(id),
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 6. LSP account applications (for vendors creating LSP accounts)
CREATE TABLE IF NOT EXISTS public.lsp_account_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applicant_user_id uuid REFERENCES auth.users NOT NULL,
  originating_shipper_account_id uuid REFERENCES accounts(id), -- Which shipper they came from
  
  -- Company details (same as shipper)
  company_name text NOT NULL,
  company_email text NOT NULL,
  company_website text,
  company_phone text,
  company_address text,
  tax_id text,
  
  -- LSP-specific details
  service_types text[], -- ['ocean', 'air', 'road', 'rail']
  coverage_regions text[], -- ['APAC', 'EMEA', 'Americas']
  certifications text[], -- ['ISO9001', 'AEO', etc.]
  
  -- Selected pricing
  requested_pricing_tier_id uuid REFERENCES pricing_tiers(id),
  
  -- Status (same as shipper)
  status text DEFAULT 'draft' CHECK (status IN (
    'draft', 'submitted', 'documents_pending', 'under_review', 
    'approved', 'rejected', 'abandoned'
  )),
  
  -- Approval workflow
  submitted_at timestamptz,
  reviewed_by uuid REFERENCES auth.users,
  reviewed_at timestamptz,
  rejection_reason text,
  
  -- Created account (after approval)
  created_lsp_account_id uuid REFERENCES accounts(id),
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 7. Account documents for KYC/verification
CREATE TABLE IF NOT EXISTS public.account_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  
  -- Can be linked to either type of application
  shipper_application_id uuid REFERENCES shipper_account_applications(id),
  lsp_application_id uuid REFERENCES lsp_account_applications(id),
  
  -- Or to an existing account for ongoing compliance
  account_id uuid REFERENCES accounts(id),
  
  document_type text NOT NULL CHECK (document_type IN (
    'company_registration', 'tax_id', 'bank_statement', 
    'insurance_certificate', 'license', 'other'
  )),
  document_name text NOT NULL,
  file_name text NOT NULL,
  file_size integer,
  mime_type text,
  storage_path text NOT NULL,
  
  -- Verification
  status text DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
  verified_by uuid REFERENCES auth.users,
  verified_at timestamptz,
  verification_notes text,
  
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  
  -- Ensure document is linked to something
  CONSTRAINT account_documents_parent_check CHECK (
    (shipper_application_id IS NOT NULL AND lsp_application_id IS NULL AND account_id IS NULL) OR
    (shipper_application_id IS NULL AND lsp_application_id IS NOT NULL AND account_id IS NULL) OR
    (shipper_application_id IS NULL AND lsp_application_id IS NULL AND account_id IS NOT NULL)
  )
);

-- 8. Usage events for conversion tracking
CREATE TABLE IF NOT EXISTS public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id),
  user_id uuid REFERENCES auth.users,
  event_type text NOT NULL CHECK (event_type IN (
    'viewed_locked_validation', 'clicked_upgrade', 'viewed_pricing',
    'started_application', 'completed_application', 'uploaded_document'
  )),
  event_data jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now()
);

-- 9. Email sequences configuration
CREATE TABLE IF NOT EXISTS public.email_sequences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_key text UNIQUE NOT NULL, -- 'validation_interest', 'approaching_limit', etc.
  sequence_name text NOT NULL,
  description text,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.email_sequence_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sequence_id uuid REFERENCES email_sequences(id) ON DELETE CASCADE,
  step_number integer NOT NULL,
  delay_hours integer NOT NULL, -- Hours after trigger
  email_template text NOT NULL,
  subject_template text NOT NULL,
  body_template text NOT NULL,
  created_at timestamptz DEFAULT now(),
  UNIQUE(sequence_id, step_number)
);

-- Indexes for performance
CREATE INDEX idx_pricing_tiers_active ON pricing_tiers(account_type, is_active);
CREATE INDEX idx_account_subscriptions_status ON account_subscriptions(status);
CREATE INDEX idx_usage_tracking_period ON usage_tracking(account_id, period_start);
CREATE INDEX idx_shipper_applications_status ON shipper_account_applications(status);
CREATE INDEX idx_lsp_applications_status ON lsp_account_applications(status);
CREATE INDEX idx_account_documents_status ON account_documents(status);
CREATE INDEX idx_usage_events_account ON usage_events(account_id, created_at);

-- Enable RLS
ALTER TABLE public.pricing_tiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metered_pricing_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_tracking ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipper_account_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lsp_account_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_sequence_steps ENABLE ROW LEVEL SECURITY;

-- RLS Policies

-- Pricing tiers are public read
CREATE POLICY "pricing_tiers_public_read" ON public.pricing_tiers
  FOR SELECT TO authenticated
  USING (is_active = true);

-- Account subscriptions - users can see their own
CREATE POLICY "account_subscriptions_own_read" ON public.account_subscriptions
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Shipper applications - users can see and update their own
CREATE POLICY "shipper_applications_own_all" ON public.shipper_account_applications
  FOR ALL TO authenticated
  USING (applicant_user_id = auth.uid())
  WITH CHECK (applicant_user_id = auth.uid());

-- LSP applications - users can see and update their own
CREATE POLICY "lsp_applications_own_all" ON public.lsp_account_applications
  FOR ALL TO authenticated
  USING (applicant_user_id = auth.uid())
  WITH CHECK (applicant_user_id = auth.uid());

-- Account documents - users can manage their own application documents
CREATE POLICY "account_documents_own_applications" ON public.account_documents
  FOR ALL TO authenticated
  USING (
    shipper_application_id IN (
      SELECT id FROM shipper_account_applications WHERE applicant_user_id = auth.uid()
    ) OR
    lsp_application_id IN (
      SELECT id FROM lsp_account_applications WHERE applicant_user_id = auth.uid()
    ) OR
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    shipper_application_id IN (
      SELECT id FROM shipper_account_applications WHERE applicant_user_id = auth.uid()
    ) OR
    lsp_application_id IN (
      SELECT id FROM lsp_account_applications WHERE applicant_user_id = auth.uid()
    ) OR
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    )
  );

-- Usage events - write only (no read for privacy)
CREATE POLICY "usage_events_insert_only" ON public.usage_events
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- Function to track resource usage
CREATE OR REPLACE FUNCTION public.track_resource_usage(
  p_account_id uuid,
  p_resource_type text,
  p_quantity integer DEFAULT 1
) RETURNS void 
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_subscription record;
  v_included_limit integer;
BEGIN
  -- Get active subscription with pricing tier info
  SELECT 
    s.*,
    pt.included_monthly_invoices,
    pt.included_users,
    pt.included_customer_accounts,
    pt.included_lsp_connections
  INTO v_subscription
  FROM public.account_subscriptions s
  JOIN public.pricing_tiers pt ON pt.id = s.pricing_tier_id
  WHERE s.account_id = p_account_id
  AND s.status = 'active';
  
  IF NOT FOUND THEN
    -- No active subscription, track anyway for future billing
    INSERT INTO public.usage_tracking (
      account_id, resource_type, quantity, 
      period_start, period_end,
      included_quantity, billable_quantity
    ) VALUES (
      p_account_id, p_resource_type, p_quantity,
      CURRENT_DATE, (CURRENT_DATE + INTERVAL '1 month')::date,
      0, p_quantity
    )
    ON CONFLICT (account_id, resource_type, period_start)
    DO UPDATE SET
      quantity = usage_tracking.quantity + p_quantity,
      billable_quantity = usage_tracking.quantity + p_quantity,
      updated_at = now();
    RETURN;
  END IF;
  
  -- Get included limit based on resource type
  CASE p_resource_type
    WHEN 'invoice' THEN v_included_limit := v_subscription.included_monthly_invoices;
    WHEN 'user' THEN v_included_limit := v_subscription.included_users;
    WHEN 'customer_account' THEN v_included_limit := v_subscription.included_customer_accounts;
    WHEN 'lsp_connection' THEN v_included_limit := v_subscription.included_lsp_connections;
    ELSE v_included_limit := 0;
  END CASE;
  
  -- Update or insert usage tracking
  INSERT INTO public.usage_tracking (
    account_id, resource_type, quantity, 
    period_start, period_end,
    included_quantity, billable_quantity
  ) VALUES (
    p_account_id, p_resource_type, p_quantity,
    v_subscription.current_period_start, 
    v_subscription.current_period_end,
    LEAST(p_quantity, v_included_limit),
    GREATEST(0, p_quantity - v_included_limit)
  )
  ON CONFLICT (account_id, resource_type, period_start)
  DO UPDATE SET
    quantity = usage_tracking.quantity + p_quantity,
    included_quantity = LEAST(usage_tracking.quantity + p_quantity, v_included_limit),
    billable_quantity = GREATEST(0, usage_tracking.quantity + p_quantity - v_included_limit),
    updated_at = now();
    
  -- TODO: Check thresholds and trigger email sequences
END;
$$ LANGUAGE plpgsql;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.track_resource_usage TO authenticated;

-- Trigger to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language plpgsql;

CREATE TRIGGER update_pricing_tiers_updated_at BEFORE UPDATE ON public.pricing_tiers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_account_subscriptions_updated_at BEFORE UPDATE ON public.account_subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_usage_tracking_updated_at BEFORE UPDATE ON public.usage_tracking
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_shipper_applications_updated_at BEFORE UPDATE ON public.shipper_account_applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_lsp_applications_updated_at BEFORE UPDATE ON public.lsp_account_applications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Initial data population will be done in a separate migration