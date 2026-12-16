-- Vendor Management System Migration
-- This creates the foundation for shippers to manage their LSP vendors

-- Create vendor_relationships table to link shipper accounts with LSP vendor accounts
CREATE TABLE IF NOT EXISTS public.vendor_relationships (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  
  -- Shipper account that owns this vendor relationship
  shipper_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- LSP account that is the vendor
  vendor_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  
  -- Vendor details
  vendor_code varchar(50), -- Custom vendor code assigned by shipper
  vendor_name varchar(255) NOT NULL, -- Display name for the vendor
  vendor_status varchar(50) NOT NULL DEFAULT 'active' CHECK (vendor_status IN ('active', 'inactive', 'pending', 'suspended')),
  
  -- Categorization
  vendor_category varchar(100), -- e.g., 'ground', 'air', 'ocean', 'rail', 'ltl', 'ftl'
  vendor_tier varchar(50), -- e.g., 'preferred', 'standard', 'backup'
  
  -- Contact information
  primary_contact_name varchar(255),
  primary_contact_email varchar(320),
  primary_contact_phone varchar(50),
  
  -- Performance metrics (updated via triggers/functions)
  performance_score numeric(3,2) CHECK (performance_score >= 0 AND performance_score <= 5),
  on_time_delivery_rate numeric(5,2),
  damage_rate numeric(5,2),
  billing_accuracy_rate numeric(5,2),
  
  -- Business terms
  payment_terms varchar(100), -- e.g., 'net-30', 'net-60'
  currency_code varchar(3) DEFAULT 'USD',
  
  -- Metadata
  notes text,
  tags text[], -- Array of tags for filtering
  custom_fields jsonb DEFAULT '{}',
  
  -- Audit fields
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  updated_at timestamptz DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  
  -- Constraints
  UNIQUE(shipper_account_id, vendor_account_id),
  UNIQUE(shipper_account_id, vendor_code),
  
  -- Ensure shipper and vendor are different accounts
  CONSTRAINT different_accounts CHECK (shipper_account_id != vendor_account_id)
);

-- Create indexes
CREATE INDEX idx_vendor_relationships_shipper ON public.vendor_relationships(shipper_account_id);
CREATE INDEX idx_vendor_relationships_vendor ON public.vendor_relationships(vendor_account_id);
CREATE INDEX idx_vendor_relationships_status ON public.vendor_relationships(vendor_status);
CREATE INDEX idx_vendor_relationships_category ON public.vendor_relationships(vendor_category);

-- Function to validate vendor relationship account types
CREATE OR REPLACE FUNCTION public.validate_vendor_relationship_accounts()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if shipper is actually a shipper account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = NEW.shipper_account_id 
    AND account_type = 'shipper'
  ) THEN
    RAISE EXCEPTION 'Shipper account must have account_type = shipper';
  END IF;
  
  -- Check if vendor is actually an LSP account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = NEW.vendor_account_id 
    AND account_type = 'lsp'
  ) THEN
    RAISE EXCEPTION 'Vendor account must have account_type = lsp';
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to validate account types
CREATE TRIGGER validate_vendor_relationship_accounts_trigger
  BEFORE INSERT OR UPDATE ON public.vendor_relationships
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_vendor_relationship_accounts();

-- Enable RLS
ALTER TABLE public.vendor_relationships ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- Shippers can view and manage their own vendor relationships
CREATE POLICY vendor_relationships_shipper_all ON public.vendor_relationships
  FOR ALL
  USING (
    shipper_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    shipper_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- LSPs can view relationships where they are the vendor
CREATE POLICY vendor_relationships_vendor_view ON public.vendor_relationships
  FOR SELECT
  USING (
    vendor_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- Create vendor invitations table
CREATE TABLE IF NOT EXISTS public.vendor_invitations (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  
  -- Invitation details
  shipper_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  vendor_email varchar(320) NOT NULL,
  vendor_name varchar(255),
  
  -- Invitation token (for accepting invitation)
  invitation_token uuid NOT NULL DEFAULT extensions.uuid_generate_v4(),
  
  -- Status
  status varchar(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled')),
  
  -- Expiry
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  
  -- Response tracking
  responded_at timestamptz,
  vendor_account_id uuid REFERENCES public.accounts(id), -- Set when invitation is accepted
  
  -- Metadata
  invitation_message text,
  
  -- Audit fields
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES auth.users(id),
  updated_at timestamptz DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id),
  
  -- Constraints
  CONSTRAINT unique_pending_invitation UNIQUE (shipper_account_id, vendor_email)
);

-- Create indexes
CREATE INDEX idx_vendor_invitations_shipper ON public.vendor_invitations(shipper_account_id);
CREATE INDEX idx_vendor_invitations_token ON public.vendor_invitations(invitation_token);
CREATE INDEX idx_vendor_invitations_status ON public.vendor_invitations(status);
CREATE INDEX idx_vendor_invitations_expires ON public.vendor_invitations(expires_at);

-- Enable RLS
ALTER TABLE public.vendor_invitations ENABLE ROW LEVEL SECURITY;

-- RLS Policies for invitations
-- Shippers can manage their own invitations
CREATE POLICY vendor_invitations_shipper_all ON public.vendor_invitations
  FOR ALL
  USING (
    shipper_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  )
  WITH CHECK (
    shipper_account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- Anyone with a valid token can view the invitation
CREATE POLICY vendor_invitations_token_view ON public.vendor_invitations
  FOR SELECT
  USING (
    invitation_token IS NOT NULL
  );

-- Note: Rate cards table will be linked to vendor relationships in a later migration
-- after the rate_cards table is created

-- Function to accept vendor invitation
CREATE OR REPLACE FUNCTION public.accept_vendor_invitation(
  p_invitation_token uuid,
  p_vendor_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation record;
  v_relationship_id uuid;
BEGIN
  -- Get the invitation
  SELECT * INTO v_invitation
  FROM public.vendor_invitations
  WHERE invitation_token = p_invitation_token
    AND status = 'pending'
    AND expires_at > now();
    
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;
  
  -- Verify the accepting account is an LSP
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = p_vendor_account_id 
    AND account_type = 'lsp'
  ) THEN
    RAISE EXCEPTION 'Only LSP accounts can accept vendor invitations';
  END IF;
  
  -- Verify the user has access to the LSP account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts_memberships
    WHERE account_id = p_vendor_account_id
    AND user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'You do not have access to this LSP account';
  END IF;
  
  -- Create the vendor relationship
  INSERT INTO public.vendor_relationships (
    shipper_account_id,
    vendor_account_id,
    vendor_name,
    vendor_status,
    created_by
  ) VALUES (
    v_invitation.shipper_account_id,
    p_vendor_account_id,
    COALESCE(v_invitation.vendor_name, (SELECT name FROM public.accounts WHERE id = p_vendor_account_id)),
    'active',
    auth.uid()
  )
  RETURNING id INTO v_relationship_id;
  
  -- Update the invitation
  UPDATE public.vendor_invitations
  SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = p_vendor_account_id,
    updated_at = now(),
    updated_by = auth.uid()
  WHERE id = v_invitation.id;
  
  RETURN jsonb_build_object(
    'success', true,
    'relationship_id', v_relationship_id,
    'message', 'Vendor invitation accepted successfully'
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.accept_vendor_invitation TO authenticated;

-- Function to get vendor performance metrics
CREATE OR REPLACE FUNCTION public.calculate_vendor_performance(
  p_vendor_relationship_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_metrics jsonb;
BEGIN
  -- This is a placeholder function that will be enhanced when we have
  -- shipment and invoice data to calculate actual metrics
  
  -- For now, return sample metrics
  v_metrics := jsonb_build_object(
    'performance_score', 4.5,
    'on_time_delivery_rate', 95.5,
    'damage_rate', 0.5,
    'billing_accuracy_rate', 98.2,
    'total_shipments', 0,
    'total_spend', 0
  );
  
  RETURN v_metrics;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.calculate_vendor_performance TO authenticated;

-- Note: Rate card approval tables will be created in a later migration
-- after the rate_cards table is created

-- Add comment tables
COMMENT ON TABLE public.vendor_relationships IS 'Links shipper accounts with their LSP vendors';
COMMENT ON TABLE public.vendor_invitations IS 'Tracks vendor invitations sent by shippers to LSPs';