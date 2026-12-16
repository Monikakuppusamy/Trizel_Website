-- Create shipper_profiles table for storing shipper-specific data
CREATE TABLE IF NOT EXISTS public.shipper_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE UNIQUE NOT NULL,
  
  -- Company Information
  legal_name text NOT NULL,
  trading_name text,
  description text,
  business_registration_number text,
  tax_id text NOT NULL,
  date_established date,
  website_url text,
  logo_url text,
  company_size text CHECK (company_size IN ('small', 'medium', 'large', 'enterprise')),
  
  -- Contact Information
  primary_contact_name text,
  primary_contact_email text,
  primary_contact_phone text,
  billing_email text,
  billing_phone text,
  
  -- Address (structured for better querying)
  address jsonb DEFAULT '{}'::jsonb, -- {line1, line2, city, state, postal_code, country}
  billing_address jsonb DEFAULT '{}'::jsonb,
  
  -- Industry & Business
  industry_type text[], -- Flexible array for now, can be normalized later
  primary_commodities text[], -- Types of goods they typically ship
  annual_shipping_volume text CHECK (annual_shipping_volume IN (
    'less_than_100', '100_500', '500_1000', '1000_5000', 'more_than_5000'
  )),
  annual_spend_usd numeric(15,2),
  
  -- Shipping Preferences
  preferred_shipping_modes text[] DEFAULT '{}', -- ['air', 'sea', 'road', 'rail']
  preferred_incoterms text[] DEFAULT '{}', -- ['FOB', 'CIF', 'EXW', 'DDP', etc.]
  typical_shipment_frequency text CHECK (typical_shipment_frequency IN (
    'daily', 'weekly', 'monthly', 'quarterly', 'adhoc'
  )),
  preferred_lanes jsonb DEFAULT '[]'::jsonb, -- [{origin: 'CN', destination: 'US', mode: 'sea'}]
  
  -- Compliance & KYC (similar to LSP profiles)
  certifications jsonb DEFAULT '[]'::jsonb, -- Business certifications
  kyc_status text DEFAULT 'pending' CHECK (kyc_status IN (
    'pending', 'submitted', 'in_review', 'verified', 'rejected', 'expired'
  )),
  kyc_verified_at timestamptz,
  kyc_verified_by uuid REFERENCES auth.users,
  
  -- Metrics (auto-calculated from shipments)
  total_shipments_processed integer DEFAULT 0,
  average_shipment_value numeric(15,2),
  total_spend_ytd numeric(15,2),
  total_spend_all_time numeric(15,2),
  
  -- Integration Settings (for future ERP/EDI integrations)
  integration_settings jsonb DEFAULT '{
    "erp": {"enabled": false, "type": null, "config": {}},
    "edi": {"enabled": false, "config": {}},
    "api": {"enabled": false, "webhook_url": null}
  }'::jsonb,
  
  -- Notification Preferences  
  notification_preferences jsonb DEFAULT '{
    "rate_updates": true,
    "invoice_validations": true,
    "shipment_tracking": true,
    "vendor_updates": true,
    "system_alerts": true,
    "channels": {
      "email": true,
      "sms": false,
      "in_app": true
    }
  }'::jsonb,
  
  -- Profile Status
  onboarding_completed boolean DEFAULT false,
  onboarding_completed_at timestamptz,
  profile_completion_percentage integer DEFAULT 0,
  is_active boolean DEFAULT true,
  
  -- Metadata
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  created_by uuid REFERENCES auth.users,
  updated_by uuid REFERENCES auth.users
);

-- Enable RLS on shipper_profiles
ALTER TABLE public.shipper_profiles ENABLE ROW LEVEL SECURITY;

-- Create indexes for performance
CREATE INDEX idx_shipper_profiles_account_id ON public.shipper_profiles(account_id);
CREATE INDEX idx_shipper_profiles_kyc_status ON public.shipper_profiles(kyc_status);
CREATE INDEX idx_shipper_profiles_industry ON public.shipper_profiles USING GIN(industry_type);
CREATE INDEX idx_shipper_profiles_active ON public.shipper_profiles(is_active);

-- RLS Policies for shipper_profiles

-- SELECT: Users can view profiles for accounts they have access to
CREATE POLICY "shipper_profiles_select" ON public.shipper_profiles
  FOR SELECT TO authenticated
  USING (
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
    ) 
    OR public.has_role_on_account(account_id)
    OR public.is_super_admin()
  );

-- INSERT: Only super admins and account owners can create profiles
CREATE POLICY "shipper_profiles_insert" ON public.shipper_profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_account_owner(account_id)
    OR public.is_super_admin()
  );

-- UPDATE: Users with settings.manage permission can update
CREATE POLICY "shipper_profiles_update" ON public.shipper_profiles
  FOR UPDATE TO authenticated
  USING (
    public.has_permission(auth.uid(), account_id, 'settings.manage'::app_permissions)
    OR public.is_super_admin()
  )
  WITH CHECK (
    public.has_permission(auth.uid(), account_id, 'settings.manage'::app_permissions)
    OR public.is_super_admin()
  );

-- DELETE: Only super admins can delete profiles
CREATE POLICY "shipper_profiles_delete" ON public.shipper_profiles
  FOR DELETE TO authenticated
  USING (public.is_super_admin());

-- Update vendor_relationships table for preferred vendor tracking
ALTER TABLE vendor_relationships 
ADD COLUMN IF NOT EXISTS is_preferred boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS preference_rank integer,
ADD COLUMN IF NOT EXISTS credit_limit numeric(15,2),
ADD COLUMN IF NOT EXISTS payment_terms text CHECK (payment_terms IN (
  'prepaid', 'net_15', 'net_30', 'net_45', 'net_60', 'custom'
)),
ADD COLUMN IF NOT EXISTS custom_payment_terms text,
ADD COLUMN IF NOT EXISTS relationship_start_date date DEFAULT CURRENT_DATE,
ADD COLUMN IF NOT EXISTS annual_volume numeric(15,2),
ADD COLUMN IF NOT EXISTS ytd_spend numeric(15,2);

-- Create function to calculate profile completion percentage
CREATE OR REPLACE FUNCTION calculate_shipper_profile_completion(profile_id uuid)
RETURNS integer AS $$
DECLARE
  profile shipper_profiles%ROWTYPE;
  completion_score integer := 0;
  total_fields integer := 10;
BEGIN
  SELECT * INTO profile FROM shipper_profiles WHERE id = profile_id;
  
  IF profile IS NULL THEN
    RETURN 0;
  END IF;
  
  -- Check required fields (each worth 10%)
  IF profile.legal_name IS NOT NULL AND profile.legal_name != '' THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.tax_id IS NOT NULL AND profile.tax_id != '' THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.primary_contact_email IS NOT NULL THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.address IS NOT NULL AND profile.address != '{}'::jsonb THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.industry_type IS NOT NULL AND array_length(profile.industry_type, 1) > 0 THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.preferred_shipping_modes IS NOT NULL AND array_length(profile.preferred_shipping_modes, 1) > 0 THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.business_registration_number IS NOT NULL THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.kyc_status = 'verified' THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.annual_shipping_volume IS NOT NULL THEN
    completion_score := completion_score + 10;
  END IF;
  
  IF profile.notification_preferences IS NOT NULL THEN
    completion_score := completion_score + 10;
  END IF;
  
  RETURN completion_score;
END;
$$ LANGUAGE plpgsql;

-- Create trigger to update timestamps
CREATE OR REPLACE FUNCTION update_shipper_profile_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  NEW.profile_completion_percentage = calculate_shipper_profile_completion(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_shipper_profiles_updated_at
  BEFORE UPDATE ON shipper_profiles
  FOR EACH ROW
  EXECUTE FUNCTION update_shipper_profile_updated_at();

-- Create trigger to set initial profile completion on insert
CREATE OR REPLACE FUNCTION set_initial_shipper_profile_completion()
RETURNS TRIGGER AS $$
BEGIN
  NEW.profile_completion_percentage = calculate_shipper_profile_completion(NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER set_shipper_profile_initial_completion
  BEFORE INSERT ON shipper_profiles
  FOR EACH ROW
  EXECUTE FUNCTION set_initial_shipper_profile_completion();

-- Add comment for documentation
COMMENT ON TABLE public.shipper_profiles IS 'Stores detailed profile information for shipper accounts including company details, preferences, and KYC status';

-- Grant permissions on functions
GRANT EXECUTE ON FUNCTION calculate_shipper_profile_completion(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION update_shipper_profile_updated_at() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION set_initial_shipper_profile_completion() TO authenticated, service_role;

-- Add missing columns to account_documents table if they don't exist
ALTER TABLE public.account_documents 
ADD COLUMN IF NOT EXISTS uploaded_by uuid REFERENCES auth.users,
ADD COLUMN IF NOT EXISTS notes text;

-- Update RLS policy to ensure users can insert documents for their accounts
DROP POLICY IF EXISTS "account_documents_own_applications" ON public.account_documents;

CREATE POLICY "account_documents_access" ON public.account_documents
  FOR ALL TO authenticated
  USING (
    -- For existing records, check access
    shipper_application_id IN (
      SELECT id FROM shipper_account_applications WHERE user_id = auth.uid()
    ) OR
    lsp_application_id IN (
      SELECT id FROM lsp_account_applications WHERE applicant_user_id = auth.uid()
    ) OR
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    ) OR
    public.is_super_admin()
  )
  WITH CHECK (
    -- For new records, check access
    shipper_application_id IN (
      SELECT id FROM shipper_account_applications WHERE user_id = auth.uid()
    ) OR
    lsp_application_id IN (
      SELECT id FROM lsp_account_applications WHERE applicant_user_id = auth.uid()
    ) OR
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
      UNION
      SELECT account_id FROM accounts_memberships WHERE user_id = auth.uid()
    ) OR
    public.is_super_admin()
  );

-- Specific DELETE policy for account_documents (more restrictive)
DROP POLICY IF EXISTS "account_documents_delete" ON public.account_documents;

CREATE POLICY "account_documents_delete" ON public.account_documents
  FOR DELETE TO authenticated
  USING (
    -- Only account owners and super admins can delete documents
    account_id IN (
      SELECT id FROM accounts WHERE primary_owner_user_id = auth.uid()
    ) OR
    public.is_super_admin()
  );

-- Create storage bucket for account documents if it doesn't exist
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'account_documents', 
  'account_documents', 
  false, -- Private bucket
  10485760, -- 10MB limit
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/jpg']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Storage policies for account-documents bucket (using existing bucket)
-- Note: The account-documents bucket already exists with proper policies
-- We just need to ensure the correct policies are in place

-- Drop any conflicting policies
DROP POLICY IF EXISTS "Users can upload their account documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can view their account documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their account documents" ON storage.objects;

-- Create/update policies for account-documents bucket
DROP POLICY IF EXISTS "Users can upload to their account folder" ON storage.objects;
CREATE POLICY "Users can upload to their account folder" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'account-documents' 
  AND (
    EXISTS (
      SELECT 1 FROM accounts 
      WHERE accounts.id::text = (string_to_array(objects.name, '/'))[1]
      AND (
        accounts.primary_owner_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM accounts_memberships
          WHERE accounts_memberships.account_id = accounts.id
          AND accounts_memberships.user_id = auth.uid()
        )
      )
    )
    OR public.is_super_admin()
  )
);

DROP POLICY IF EXISTS "Users can view their account folder documents" ON storage.objects;
CREATE POLICY "Users can view their account folder documents" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'account-documents'
  AND (
    EXISTS (
      SELECT 1 FROM accounts 
      WHERE accounts.id::text = (string_to_array(objects.name, '/'))[1]
      AND (
        accounts.primary_owner_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM accounts_memberships
          WHERE accounts_memberships.account_id = accounts.id
          AND accounts_memberships.user_id = auth.uid()
        )
      )
    )
    OR public.is_super_admin()
  )
);

DROP POLICY IF EXISTS "Users can delete their account folder documents" ON storage.objects;
CREATE POLICY "Users can delete their account folder documents" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'account-documents'
  AND (
    EXISTS (
      SELECT 1 FROM accounts 
      WHERE accounts.id::text = (string_to_array(objects.name, '/'))[1]
      AND accounts.primary_owner_user_id = auth.uid()
    )
    OR public.is_super_admin()
  )
);