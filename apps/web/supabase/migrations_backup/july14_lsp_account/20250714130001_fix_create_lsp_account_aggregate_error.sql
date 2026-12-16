-- Fix create_lsp_account function - aggregate functions not allowed in RETURNING
-- The error occurs because we're trying to use ARRAY(SELECT jsonb_array_elements_text(...))
-- in an UPDATE statement that follows an INSERT with RETURNING

-- Drop and recreate the function with the fix
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

CREATE OR REPLACE FUNCTION public.create_lsp_account(account_name text, account_email text)
RETURNS public.accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid;
    v_vendor_account_id uuid;
    v_new_account public.accounts;
    v_lsp_profile_data jsonb;
    v_transport_modes text[];
    v_service_regions text[];
    v_service_types text[];
    v_special_capabilities text[];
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
    
    -- Create the LSP account
    INSERT INTO public.accounts (
        name,
        email,
        is_personal_account,
        account_type,
        primary_owner_user_id
    ) VALUES (
        account_name,
        account_email,
        false,
        'lsp',
        v_user_id
    ) RETURNING * INTO v_new_account;
    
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

-- Also fix the migrate_vendor_data_to_lsp function if it exists
DROP FUNCTION IF EXISTS public.migrate_vendor_data_to_lsp(uuid, uuid);

CREATE OR REPLACE FUNCTION public.migrate_vendor_data_to_lsp(p_vendor_account_id uuid, p_lsp_account_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_vendor_data jsonb;
    v_transport_modes text[];
    v_service_regions text[];
    v_service_types text[];
    v_special_capabilities text[];
BEGIN
    -- Get vendor data
    SELECT vendor_data INTO v_vendor_data
    FROM public.accounts
    WHERE id = p_vendor_account_id
    AND vendor_data IS NOT NULL;
    
    IF v_vendor_data IS NULL THEN
        RETURN false;
    END IF;
    
    -- Convert JSONB arrays to PostgreSQL arrays
    v_transport_modes := ARRAY(
        SELECT jsonb_array_elements_text(
            COALESCE(v_vendor_data->'capabilities'->'transport_modes', '[]'::jsonb)
        )
    );
    
    v_service_regions := ARRAY(
        SELECT jsonb_array_elements_text(
            COALESCE(v_vendor_data->'capabilities'->'service_regions', '[]'::jsonb)
        )
    );
    
    v_service_types := ARRAY(
        SELECT jsonb_array_elements_text(
            COALESCE(v_vendor_data->'capabilities'->'service_types', '[]'::jsonb)
        )
    );
    
    v_special_capabilities := ARRAY(
        SELECT jsonb_array_elements_text(
            COALESCE(v_vendor_data->'capabilities'->'special_capabilities', '[]'::jsonb)
        )
    );
    
    -- Create or update LSP profile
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
        p_lsp_account_id,
        v_vendor_data->>'business_description',
        (v_vendor_data->>'year_established')::integer,
        v_vendor_data->>'employee_count',
        (v_vendor_data->>'annual_revenue')::numeric,
        v_vendor_data->'office_locations',
        v_vendor_data->'capabilities'->>'warehouse_sqft',
        (v_vendor_data->'capabilities'->>'fleet_size')::integer,
        v_transport_modes,
        v_service_regions,
        v_service_types,
        v_special_capabilities,
        v_vendor_data->'certifications',
        v_vendor_data->'insurance',
        v_vendor_data->>'credit_rating',
        v_vendor_data->>'payment_terms',
        (v_vendor_data->>'minimum_order_value')::numeric,
        v_vendor_data->'references',
        v_vendor_data->>'website',
        v_vendor_data->>'linkedin_url',
        auth.uid(),
        auth.uid()
    )
    ON CONFLICT (account_id) DO UPDATE SET
        company_overview = EXCLUDED.company_overview,
        year_established = EXCLUDED.year_established,
        employee_count = EXCLUDED.employee_count,
        annual_revenue_usd = EXCLUDED.annual_revenue_usd,
        office_locations = EXCLUDED.office_locations,
        warehouse_facilities = EXCLUDED.warehouse_facilities,
        fleet_size = EXCLUDED.fleet_size,
        transport_modes = EXCLUDED.transport_modes,
        service_regions = EXCLUDED.service_regions,
        service_types = EXCLUDED.service_types,
        special_capabilities = EXCLUDED.special_capabilities,
        certifications = EXCLUDED.certifications,
        insurance_coverage = EXCLUDED.insurance_coverage,
        credit_rating = EXCLUDED.credit_rating,
        payment_terms = EXCLUDED.payment_terms,
        minimum_shipment_value = EXCLUDED.minimum_shipment_value,
        key_customers = EXCLUDED.key_customers,
        website = EXCLUDED.website,
        linkedin_profile = EXCLUDED.linkedin_profile,
        updated_by = auth.uid(),
        updated_at = now();
    
    RETURN true;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.migrate_vendor_data_to_lsp(uuid, uuid) TO authenticated;