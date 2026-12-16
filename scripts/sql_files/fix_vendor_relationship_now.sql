-- Manually create the vendor relationship for the user who just accepted the invitation
-- This is a temporary fix while we debug why the trigger didn't work

DO $$
DECLARE
    v_user_id uuid := '43323eda-ae5a-4b7c-b4ab-d74935702253';
    v_shipper_account_id uuid := '2f12d769-93a4-4ae5-af78-8c7641b4c040';
    v_user_email text := 'admin_abclogs@trizel.ai';
    v_vendor_account record;
    v_vendor_code text;
BEGIN
    -- Find the vendor's account
    SELECT * INTO v_vendor_account
    FROM accounts
    WHERE primary_owner_user_id = v_user_id
    ORDER BY
        CASE WHEN account_type = 'lsp' THEN 0 ELSE 1 END,
        CASE WHEN is_personal_account = false THEN 0 ELSE 1 END,
        created_at DESC
    LIMIT 1;
    
    IF v_vendor_account.id IS NULL THEN
        RAISE NOTICE 'No account found for user %', v_user_id;
        RETURN;
    END IF;
    
    RAISE NOTICE 'Found vendor account: % (type: %, personal: %)', 
        v_vendor_account.id, v_vendor_account.account_type, v_vendor_account.is_personal_account;
    
    -- Generate vendor code
    v_vendor_code := 'ABC-0801-' || substring(md5(random()::text) from 1 for 4);
    
    -- Create vendor relationship
    INSERT INTO vendor_relationships (
        shipper_account_id,
        vendor_account_id,
        vendor_name,
        vendor_code,
        vendor_status,
        primary_contact_email,
        vendor_data
    ) VALUES (
        v_shipper_account_id,
        v_vendor_account.id,
        COALESCE(v_vendor_account.name, 'ABC Logistics'),
        v_vendor_code,
        'active',
        v_user_email,
        jsonb_build_object(
            'joined_via', 'manual_fix',
            'fixed_at', now(),
            'account_type', v_vendor_account.account_type,
            'is_personal_account', v_vendor_account.is_personal_account,
            'onboarding_completed', false
        )
    ) ON CONFLICT (shipper_account_id, vendor_account_id)
    DO UPDATE SET
        vendor_status = 'active',
        updated_at = now(),
        vendor_data = vendor_relationships.vendor_data || 
            jsonb_build_object('manual_fix_applied_at', now());
    
    RAISE NOTICE 'Vendor relationship created/updated successfully';
END;
$$;