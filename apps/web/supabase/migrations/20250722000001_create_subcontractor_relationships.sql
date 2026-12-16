-- =====================================================
-- LSP Subcontractor Relationships System
-- =====================================================
-- This migration creates the infrastructure for LSP-to-LSP subcontractor relationships,
-- allowing LSPs to outsource to other LSPs with markup management and rate card aggregation.

-- Create subcontractor invitations table (similar to vendor_invitations)
CREATE TABLE IF NOT EXISTS public.subcontractor_invitations (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  
  -- Primary LSP that is inviting the subcontractor
  primary_lsp_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Subcontractor details
  subcontractor_email VARCHAR(255) NOT NULL,
  subcontractor_name VARCHAR(255) NOT NULL,
  
  -- Invitation tracking
  invitation_token UUID DEFAULT gen_random_uuid() NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '30 days'),
  responded_at TIMESTAMPTZ,
  
  -- Set when invitation is accepted
  subcontractor_account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  
  -- Optional invitation message
  invitation_message TEXT,
  
  -- Audit fields
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_by UUID REFERENCES auth.users(id),
  
  -- Ensure unique pending invitation per email/primary LSP combination
  CONSTRAINT unique_pending_subcontractor_invitation UNIQUE (primary_lsp_account_id, subcontractor_email, status) 
    DEFERRABLE INITIALLY DEFERRED
);

-- Create subcontractor relationships table
CREATE TABLE IF NOT EXISTS public.subcontractor_relationships (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  
  -- Primary LSP (the one outsourcing)
  primary_lsp_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Subcontractor LSP (the one providing services)
  subcontractor_account_id UUID NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Unique subcontractor code (e.g., SUB-001, SUB-002)
  subcontractor_code VARCHAR(20) NOT NULL,
  
  -- Relationship status
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'pending', 'suspended')),
  
  -- Markup configuration
  markup_percentage NUMERIC(5,2) DEFAULT 0.00 CHECK (markup_percentage >= 0 AND markup_percentage <= 100),
  markup_type TEXT DEFAULT 'percentage' CHECK (markup_type IN ('percentage', 'fixed', 'tiered')),
  
  -- Business terms
  payment_terms TEXT,
  credit_limit NUMERIC(15,2),
  
  -- Performance metrics
  performance_score NUMERIC(3,2) CHECK (performance_score >= 0 AND performance_score <= 100),
  on_time_delivery_rate NUMERIC(5,2) CHECK (on_time_delivery_rate >= 0 AND on_time_delivery_rate <= 100),
  quality_rating NUMERIC(3,2) CHECK (quality_rating >= 0 AND quality_rating <= 5),
  
  -- Contact information
  primary_contact_name VARCHAR(255),
  primary_contact_email VARCHAR(255),
  primary_contact_phone VARCHAR(50),
  
  -- Flexible data storage for additional relationship metadata
  relationship_data JSONB DEFAULT '{}',
  
  -- Audit fields
  created_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ DEFAULT NOW() NOT NULL,
  updated_by UUID REFERENCES auth.users(id),
  
  -- Ensure unique relationship between two LSPs
  CONSTRAINT unique_subcontractor_relationship UNIQUE (primary_lsp_account_id, subcontractor_account_id)
);

-- Create indexes for performance
CREATE INDEX idx_subcontractor_invitations_primary_lsp ON public.subcontractor_invitations(primary_lsp_account_id);
CREATE INDEX idx_subcontractor_invitations_email ON public.subcontractor_invitations(subcontractor_email);
CREATE INDEX idx_subcontractor_invitations_status ON public.subcontractor_invitations(status);
CREATE INDEX idx_subcontractor_invitations_token ON public.subcontractor_invitations(invitation_token);

CREATE INDEX idx_subcontractor_relationships_primary_lsp ON public.subcontractor_relationships(primary_lsp_account_id);
CREATE INDEX idx_subcontractor_relationships_subcontractor ON public.subcontractor_relationships(subcontractor_account_id);
CREATE INDEX idx_subcontractor_relationships_status ON public.subcontractor_relationships(status);
CREATE INDEX idx_subcontractor_relationships_code ON public.subcontractor_relationships(subcontractor_code);

-- Enable RLS
ALTER TABLE public.subcontractor_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subcontractor_relationships ENABLE ROW LEVEL SECURITY;

-- RLS Policies for subcontractor_invitations

-- Primary LSP members can view their invitations
CREATE POLICY "subcontractor_invitations_view_own" ON public.subcontractor_invitations
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.accounts_memberships
      WHERE account_id = subcontractor_invitations.primary_lsp_account_id
      AND user_id = auth.uid()
    )
  );

-- Primary LSP members with appropriate permissions can create invitations
CREATE POLICY "subcontractor_invitations_create" ON public.subcontractor_invitations
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  );

-- Primary LSP members with appropriate permissions can update their invitations
CREATE POLICY "subcontractor_invitations_update" ON public.subcontractor_invitations
  FOR UPDATE TO authenticated
  USING (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  );

-- RLS Policies for subcontractor_relationships

-- Both primary LSP and subcontractor members can view the relationship
CREATE POLICY "subcontractor_relationships_view" ON public.subcontractor_relationships
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.accounts_memberships
      WHERE (
        account_id = subcontractor_relationships.primary_lsp_account_id
        OR account_id = subcontractor_relationships.subcontractor_account_id
      )
      AND user_id = auth.uid()
    )
  );

-- Primary LSP members with permissions can create relationships
CREATE POLICY "subcontractor_relationships_create" ON public.subcontractor_relationships
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  );

-- Primary LSP members with permissions can update relationships
CREATE POLICY "subcontractor_relationships_update" ON public.subcontractor_relationships
  FOR UPDATE TO authenticated
  USING (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  );

-- Primary LSP members with permissions can delete relationships
CREATE POLICY "subcontractor_relationships_delete" ON public.subcontractor_relationships
  FOR DELETE TO authenticated
  USING (
    public.has_permission(auth.uid(), primary_lsp_account_id, 'subcontractors.manage'::app_permissions)
  );

-- Function to generate unique subcontractor code
CREATE OR REPLACE FUNCTION public.generate_subcontractor_code(p_primary_lsp_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_count INTEGER;
  v_code TEXT;
BEGIN
  -- Get the count of existing subcontractors for this LSP
  SELECT COUNT(*) + 1 INTO v_count
  FROM public.subcontractor_relationships
  WHERE primary_lsp_account_id = p_primary_lsp_id;
  
  -- Generate code like SUB-001, SUB-002, etc.
  v_code := 'SUB-' || LPAD(v_count::TEXT, 3, '0');
  
  -- Check if code already exists (in case of concurrent inserts)
  WHILE EXISTS (
    SELECT 1 FROM public.subcontractor_relationships 
    WHERE primary_lsp_account_id = p_primary_lsp_id 
    AND subcontractor_code = v_code
  ) LOOP
    v_count := v_count + 1;
    v_code := 'SUB-' || LPAD(v_count::TEXT, 3, '0');
  END LOOP;
  
  RETURN v_code;
END;
$$;

-- Trigger to automatically generate subcontractor code
CREATE OR REPLACE FUNCTION public.set_subcontractor_code()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.subcontractor_code IS NULL THEN
    NEW.subcontractor_code := public.generate_subcontractor_code(NEW.primary_lsp_account_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER set_subcontractor_code_trigger
  BEFORE INSERT ON public.subcontractor_relationships
  FOR EACH ROW
  EXECUTE FUNCTION public.set_subcontractor_code();

-- Function to check if user has subcontractor role
CREATE OR REPLACE FUNCTION public.is_subcontractor(p_subcontractor_account_id UUID, p_primary_lsp_account_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.subcontractor_relationships
    WHERE subcontractor_account_id = p_subcontractor_account_id
    AND primary_lsp_account_id = p_primary_lsp_account_id
    AND status = 'active'
  );
$$;

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE ON public.subcontractor_invitations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subcontractor_relationships TO authenticated;
GRANT EXECUTE ON FUNCTION public.generate_subcontractor_code TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_subcontractor TO authenticated;

-- Add update triggers for audit fields
CREATE TRIGGER update_subcontractor_invitations_updated_at
  BEFORE UPDATE ON public.subcontractor_invitations
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_subcontractor_relationships_updated_at
  BEFORE UPDATE ON public.subcontractor_relationships
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();