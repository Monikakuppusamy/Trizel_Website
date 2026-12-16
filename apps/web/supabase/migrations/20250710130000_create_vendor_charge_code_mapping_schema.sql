-- Helper function to check if a user is a member of an account
CREATE OR REPLACE FUNCTION public.is_member_of(account_id uuid)
RETURNS boolean AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.accounts_memberships
    WHERE accounts_memberships.account_id = is_member_of.account_id
      AND accounts_memberships.user_id = auth.uid()
  );
$$ LANGUAGE sql SECURITY DEFINER;

-- Create the table for vendor-specific charge code mappings
CREATE TABLE public.vendor_charge_code_mappings (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    vendor_charge_code text NOT NULL,
    trizel_charge_code_id uuid NOT NULL REFERENCES public.charge_codes(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    -- A vendor can only map their specific charge code to one Trizel code.
    CONSTRAINT unique_vendor_charge_code_mapping UNIQUE (vendor_account_id, vendor_charge_code)
);

-- Add indexes for performance
CREATE INDEX idx_vendor_charge_code_mappings_vendor_id ON public.vendor_charge_code_mappings(vendor_account_id);

-- Add comments to the table and columns
COMMENT ON TABLE public.vendor_charge_code_mappings IS 'Maps a vendor-specific charge code string to a standardized Trizel charge code.';
COMMENT ON COLUMN public.vendor_charge_code_mappings.vendor_charge_code IS 'The charge code as it appears on the vendor_s invoice (e.g., "1024", "ADM").';
COMMENT ON COLUMN public.vendor_charge_code_mappings.trizel_charge_code_id IS 'The corresponding standardized charge code in the Trizel system.';

-- Enable RLS
ALTER TABLE public.vendor_charge_code_mappings ENABLE ROW LEVEL SECURITY;

-- RLS Policies
CREATE POLICY "Allow vendors to manage their own mappings"
ON public.vendor_charge_code_mappings
FOR ALL
USING (public.is_member_of(vendor_account_id));

CREATE POLICY "Allow service_role to bypass RLS"
ON public.vendor_charge_code_mappings
FOR ALL
USING (auth.role() = 'service_role');

-- Trigger to update the updated_at timestamp
CREATE TRIGGER set_vendor_charge_code_mappings_updated_at
BEFORE UPDATE ON public.vendor_charge_code_mappings
FOR EACH ROW
EXECUTE FUNCTION public.set_current_timestamp_updated_at();