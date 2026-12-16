-- Fix create_lsp_account RETURNING clause to avoid aggregate function error
-- The issue might be with generated columns in the accounts table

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
    v_lsp_profile_data jsonb;
    v_transport_modes text[];
    v_service_regions text[];
    v_service_types text[];
    v_special_capabilities text[];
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
    
    -- Get the vendor's profile data if it exists
    SELECT vendor_data INTO v_lsp_profile_data
    FROM public.accounts
    WHERE id = v_vendor_account_id
    AND vendor_data IS NOT NULL;
    
    -- Convert JSONB arrays to PostgreSQL arrays if vendor data exists
    IF v_lsp_profile_data IS NOT NULL THEN
        -- Extract arrays from JSONB
        v_transport_modes := ARRAY(
            SELECT jsonb_array_elements_text(
                COALESCE(v_lsp_profile_data->'capabilities'->'transport_modes', '[]'::jsonb)
            )
        );
        
        v_service_regions := ARRAY(
            SELECT jsonb_array_elements_text(
                COALESCE(v_lsp_profile_data->'capabilities'->'service_regions', '[]'::jsonb)
            )
        );
        
        v_service_types := ARRAY(
            SELECT jsonb_array_elements_text(
                COALESCE(v_lsp_profile_data->'capabilities'->'service_types', '[]'::jsonb)
            )
        );
        
        v_special_capabilities := ARRAY(
            SELECT jsonb_array_elements_text(
                COALESCE(v_lsp_profile_data->'capabilities'->'special_capabilities', '[]'::jsonb)
            )
        );
        
        -- Create LSP profile with migrated data
        INSERT INTO public.lsp_profiles (
            account_id,
            company_overview,
            year_established,
            employee_count,
            annual_revenue_usd,
            office_locations,
            warehouse_facilities,
            fleet_size,
            transport_modes,
            service_regions,
            service_types,
            special_capabilities,
            certifications,
            insurance_coverage,
            credit_rating,
            payment_terms,
            minimum_shipment_value,
            key_customers,
            website,
            linkedin_profile,
            created_by,
            updated_by
        ) VALUES (
            v_new_account.id,
            v_lsp_profile_data->>'business_description',
            (v_lsp_profile_data->>'year_established')::integer,
            v_lsp_profile_data->>'employee_count',
            (v_lsp_profile_data->>'annual_revenue')::numeric,
            v_lsp_profile_data->'office_locations',
            v_lsp_profile_data->'capabilities'->>'warehouse_sqft',
            (v_lsp_profile_data->'capabilities'->>'fleet_size')::integer,
            v_transport_modes,
            v_service_regions,
            v_service_types,
            v_special_capabilities,
            v_lsp_profile_data->'certifications',
            v_lsp_profile_data->'insurance',
            v_lsp_profile_data->>'credit_rating',
            v_lsp_profile_data->>'payment_terms',
            (v_lsp_profile_data->>'minimum_order_value')::numeric,
            v_lsp_profile_data->'references',
            v_lsp_profile_data->>'website',
            v_lsp_profile_data->>'linkedin_url',
            v_user_id,
            v_user_id
        );
    END IF;
    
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

-- Also check if accounts table has generated columns that might be causing issues
-- Let's see what columns exist
DO $$
DECLARE
    r RECORD;
BEGIN
    -- Log information about generated columns
    RAISE NOTICE 'Checking for generated columns in accounts table...';
    
    FOR r IN 
        SELECT column_name, is_generated, generation_expression
        FROM information_schema.columns
        WHERE table_schema = 'public' 
        AND table_name = 'accounts'
        AND is_generated = 'ALWAYS'
    LOOP
        RAISE NOTICE 'Generated column found: % with expression: %', r.column_name, r.generation_expression;
    END LOOP;
END $$;