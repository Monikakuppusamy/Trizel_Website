-- Fix create_lsp_account function to provide required fields for lsp_profiles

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
    -- Use the account name as legal_name initially (user can update later)
    -- Set tax_id to 'PENDING' as a placeholder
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
        'PENDING',     -- Placeholder tax ID - user must update during onboarding
        '{}',          -- Empty array for freight modes
        '{}',          -- Empty array for service types
        false,         -- Profile not complete
        'company_info', -- Start at first onboarding step
        'pending',     -- Pending verification
        v_user_id,
        v_user_id
    ) ON CONFLICT (account_id) DO NOTHING;
    
    -- Create a record in lsp_vendors table to link vendor account to LSP account
    INSERT INTO public.lsp_vendors (
        lsp_account_id,
        vendor_account_id,
        created_by
    ) VALUES (
        v_new_account.id,
        v_vendor_account_id,
        v_user_id
    );
    
    RETURN v_new_account;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;

-- Add comment about required fields
COMMENT ON FUNCTION public.create_lsp_account(text, text) IS 
'Creates an LSP account for a vendor user. Sets required fields (legal_name, tax_id) with initial values that must be updated during onboarding.';

-- Also, let's make tax_id nullable since it might not be available at creation time
-- This is a better approach than using a placeholder
ALTER TABLE public.lsp_profiles 
ALTER COLUMN tax_id DROP NOT NULL;

-- Add a comment to explain
COMMENT ON COLUMN public.lsp_profiles.tax_id IS 
'Tax identification number. Made nullable to allow LSP creation before full onboarding.';