-- =====================================================
-- LSP BUSINESS PROFILE SCHEMA
-- Core profile table for LSP accounts
-- =====================================================

-- Create LSP profiles table
CREATE TABLE IF NOT EXISTS public.lsp_profiles (
  id uuid PRIMARY KEY DEFAULT extensions.uuid_generate_v4(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE UNIQUE NOT NULL,
  
  -- Company Information
  legal_name text NOT NULL,
  trading_name text,
  tax_id text NOT NULL,
  date_established date,
  website_url text,
  company_size text CHECK (company_size IN ('small', 'medium', 'large', 'enterprise')),
  
  -- Services
  freight_modes text[] NOT NULL DEFAULT '{}', -- ['air', 'sea', 'road', 'rail']
  service_types text[] NOT NULL DEFAULT '{}', -- ['freight_forwarding', 'customs_clearance', 'warehousing']
  special_capabilities text[] DEFAULT '{}', -- ['dangerous_goods', 'cold_chain', 'oversized']
  
  -- Geographic Coverage (simplified for MVP)
  regions_covered jsonb DEFAULT '[]'::jsonb, -- [{name: 'Asia Pacific', countries: ['AU', 'NZ', 'SG']}]
  primary_ports text[] DEFAULT '{}',
  
  -- Certifications
  certifications jsonb DEFAULT '[]'::jsonb, -- [{type: 'ISO', number: '9001:2015', expiry_date: '2025-12-31', issuer: 'SGS'}]
  insurance_coverage jsonb DEFAULT '{}'::jsonb, -- {type: 'General Liability', amount: 5000000, currency: 'USD', expiry: '2025-12-31'}
  
  -- Banking (encrypted in future)
  banking_details jsonb DEFAULT '{}'::jsonb, -- Will be encrypted
  payment_terms text DEFAULT 'Net 30',
  preferred_currency text DEFAULT 'USD',
  
  -- Onboarding Status
  profile_complete boolean DEFAULT false NOT NULL,
  onboarding_step text DEFAULT 'company_info' CHECK (onboarding_step IN ('company_info', 'services', 'coverage', 'certifications', 'banking', 'complete')),
  onboarding_completed_at timestamptz,
  
  -- Verification Status
  verification_status text DEFAULT 'pending' CHECK (verification_status IN ('pending', 'under_review', 'verified', 'rejected')),
  verified_at timestamptz,
  verified_by uuid REFERENCES auth.users(id),
  verification_notes text,
  
  -- Timestamps
  created_at timestamptz DEFAULT now() NOT NULL,
  last_modified timestamptz DEFAULT now() NOT NULL,
  created_by uuid REFERENCES auth.users(id),
  updated_by uuid REFERENCES auth.users(id)
);

-- Add indexes
CREATE INDEX idx_lsp_profiles_account_id ON public.lsp_profiles(account_id);
CREATE INDEX idx_lsp_profiles_verification_status ON public.lsp_profiles(verification_status);
CREATE INDEX idx_lsp_profiles_profile_complete ON public.lsp_profiles(profile_complete);

-- Enable RLS
ALTER TABLE public.lsp_profiles ENABLE ROW LEVEL SECURITY;

-- RLS Policies
-- SELECT: LSP members can view their own profile
CREATE POLICY "lsp_profiles_select" ON public.lsp_profiles
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT account_id 
      FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- INSERT: Only during account creation (handled by trigger)
CREATE POLICY "lsp_profiles_insert" ON public.lsp_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    account_id IN (
      SELECT id 
      FROM public.accounts
      WHERE primary_owner_user_id = auth.uid()
      AND account_type = 'lsp'
    )
  );

-- UPDATE: LSP members with settings permission can update
CREATE POLICY "lsp_profiles_update" ON public.lsp_profiles
  FOR UPDATE TO authenticated
  USING (
    public.has_permission(auth.uid(), account_id, 'settings.manage'::app_permissions)
  )
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'settings.manage'::app_permissions)
  );

-- DELETE: Prevent deletion (only through account deletion cascade)
CREATE POLICY "lsp_profiles_no_delete" ON public.lsp_profiles
  FOR DELETE TO authenticated
  USING (false);

-- Function to auto-create LSP profile when LSP account is created
CREATE OR REPLACE FUNCTION kit.create_lsp_profile_on_account_creation()
RETURNS TRIGGER AS $$
BEGIN
  -- Only create profile for LSP accounts
  IF NEW.account_type = 'lsp' AND NEW.is_personal_account = false THEN
    INSERT INTO public.lsp_profiles (
      account_id,
      legal_name,
      tax_id,
      created_by
    ) VALUES (
      NEW.id,
      NEW.name,
      '', -- Tax ID to be filled during onboarding
      NEW.created_by
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to create LSP profile
CREATE TRIGGER create_lsp_profile_after_account
  AFTER INSERT ON public.accounts
  FOR EACH ROW
  EXECUTE FUNCTION kit.create_lsp_profile_on_account_creation();

-- Function to update last_modified timestamp
CREATE OR REPLACE FUNCTION kit.update_lsp_profile_last_modified()
RETURNS TRIGGER AS $$
BEGIN
  NEW.last_modified = now();
  NEW.updated_by = auth.uid();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger to update last_modified
CREATE TRIGGER update_lsp_profile_last_modified
  BEFORE UPDATE ON public.lsp_profiles
  FOR EACH ROW
  EXECUTE FUNCTION kit.update_lsp_profile_last_modified();

-- Create profiles for existing LSP accounts (one-time migration)
INSERT INTO public.lsp_profiles (
  account_id,
  legal_name,
  tax_id,
  created_by,
  created_at
)
SELECT 
  a.id,
  a.name,
  '', -- Tax ID to be filled
  a.created_by,
  a.created_at
FROM public.accounts a
LEFT JOIN public.lsp_profiles p ON a.id = p.account_id
WHERE a.account_type = 'lsp' 
  AND a.is_personal_account = false
  AND p.id IS NULL;

-- Function to check if LSP profile is complete
CREATE OR REPLACE FUNCTION public.is_lsp_profile_complete(p_account_id uuid)
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 
    FROM public.lsp_profiles
    WHERE account_id = p_account_id
    AND profile_complete = true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.is_lsp_profile_complete(uuid) TO authenticated;

-- Add helpful comments
COMMENT ON TABLE public.lsp_profiles IS 'Business profiles for LSP (Logistics Service Provider) accounts containing company information, services, and verification status';
COMMENT ON COLUMN public.lsp_profiles.freight_modes IS 'Array of freight modes supported: air, sea, road, rail';
COMMENT ON COLUMN public.lsp_profiles.service_types IS 'Array of services offered: freight_forwarding, customs_clearance, warehousing, etc';
COMMENT ON COLUMN public.lsp_profiles.regions_covered IS 'JSON array of regions with countries served';
COMMENT ON COLUMN public.lsp_profiles.onboarding_step IS 'Current step in onboarding wizard to resume progress';