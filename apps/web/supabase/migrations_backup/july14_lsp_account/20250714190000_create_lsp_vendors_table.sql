-- Create lsp_vendors table to link vendor accounts to LSP accounts
CREATE TABLE IF NOT EXISTS public.lsp_vendors (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    lsp_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    vendor_account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid REFERENCES auth.users(id),
    UNIQUE(lsp_account_id, vendor_account_id)
);

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_lsp_vendors_lsp_account_id ON public.lsp_vendors(lsp_account_id);
CREATE INDEX IF NOT EXISTS idx_lsp_vendors_vendor_account_id ON public.lsp_vendors(vendor_account_id);

-- Enable RLS
ALTER TABLE public.lsp_vendors ENABLE ROW LEVEL SECURITY;

-- RLS policies
-- Users can view lsp_vendors entries for their accounts
CREATE POLICY "lsp_vendors_select" ON public.lsp_vendors
    FOR SELECT TO authenticated
    USING (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
        OR
        vendor_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- Users can insert if they have access to the LSP account
CREATE POLICY "lsp_vendors_insert" ON public.lsp_vendors
    FOR INSERT TO authenticated
    WITH CHECK (
        lsp_account_id IN (
            SELECT account_id 
            FROM public.accounts_memberships 
            WHERE user_id = auth.uid()
        )
    );

-- Grant permissions
GRANT SELECT, INSERT ON public.lsp_vendors TO authenticated;

-- Add comment
COMMENT ON TABLE public.lsp_vendors IS 'Links vendor accounts to their corresponding LSP accounts when vendors upgrade to LSP';

-- Now also fix the create_lsp_account function to handle the case where lsp_vendors might not exist
-- Update it to skip the lsp_vendors insert if it fails
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

CREATE OR REPLACE FUNCTION public.create_lsp_account(
    account_name text,
    account_email text DEFAULT NULL
)
RETURNS public.accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_vendor_account_id uuid;
    v_new_account public.accounts;
    v_new_account_id uuid;
    v_final_email text;
BEGIN
    -- Get the current user ID
    v_user_id := auth.uid();
    
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;
    
    -- Get the vendor's personal account ID
    SELECT id INTO v_vendor_account_id
    FROM public.accounts
    WHERE primary_owner_user_id = v_user_id
    AND is_personal_account = true
    LIMIT 1;
    
    IF v_vendor_account_id IS NULL THEN
        RAISE EXCEPTION 'No vendor account found for user';
    END IF;
    
    -- Check if user already has an LSP account
    IF EXISTS (
        SELECT 1 
        FROM public.accounts a
        JOIN public.accounts_memberships am ON a.id = am.account_id
        WHERE am.user_id = v_user_id
        AND a.account_type = 'lsp'
        AND a.is_personal_account = false
    ) THEN
        RAISE EXCEPTION 'User already has an LSP account';
    END IF;
    
    -- Handle email - if provided email already exists, set to NULL
    v_final_email := account_email;
    IF v_final_email IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.accounts WHERE email = v_final_email
    ) THEN
        -- Email already exists, set to NULL for LSP account
        v_final_email := NULL;
    END IF;
    
    -- Create the LSP account - return only the ID to avoid issues with generated columns
    INSERT INTO public.accounts (
        name,
        email,
        is_personal_account,
        account_type,
        primary_owner_user_id
    ) VALUES (
        account_name,
        v_final_email,
        false,
        'lsp',
        v_user_id
    ) RETURNING id INTO v_new_account_id;
    
    -- Now fetch the complete account record
    SELECT * INTO v_new_account
    FROM public.accounts
    WHERE id = v_new_account_id;
    
    -- Create LSP profile with required fields
    INSERT INTO public.lsp_profiles (
        account_id,
        legal_name,
        tax_id,
        freight_modes,
        service_types,
        profile_complete,
        onboarding_step,
        verification_status,
        created_by,
        updated_by
    ) VALUES (
        v_new_account.id,
        account_name,  -- Use account name as initial legal name
        NULL,          -- NULL tax ID - user must update during onboarding
        '{}',          -- Empty array for freight modes
        '{}',          -- Empty array for service types
        false,         -- Profile not complete
        'company_info', -- Start at first onboarding step
        'pending',     -- Pending verification
        v_user_id,
        v_user_id
    ) ON CONFLICT (account_id) DO NOTHING;
    
    -- Create a record in lsp_vendors table to link vendor account to LSP account
    -- Use a BEGIN/EXCEPTION block to handle if table doesn't exist
    BEGIN
        INSERT INTO public.lsp_vendors (
            lsp_account_id,
            vendor_account_id,
            created_by
        ) VALUES (
            v_new_account.id,
            v_vendor_account_id,
            v_user_id
        );
    EXCEPTION WHEN undefined_table THEN
        -- Table doesn't exist, just log and continue
        RAISE NOTICE 'lsp_vendors table does not exist, skipping vendor link';
    END;
    
    RETURN v_new_account;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;