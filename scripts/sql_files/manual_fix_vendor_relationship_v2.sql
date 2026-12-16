-- Fix vendor relationship creation
-- First verify the account exists
SELECT 
    id, 
    name, 
    email, 
    account_type, 
    is_personal_account,
    primary_owner_user_id
FROM accounts 
WHERE id = '43323eda-ae5a-4b7c-b4ab-d74935702253';

-- Now create the vendor relationship using the correct account ID
INSERT INTO vendor_relationships (
    shipper_account_id,
    vendor_account_id,
    vendor_name,
    vendor_code,
    vendor_status,
    primary_contact_email,
    vendor_data
) 
SELECT 
    '2f12d769-93a4-4ae5-af78-8c7641b4c040', -- Lovisa Corp (shipper)
    a.id, -- Use the actual account ID from the accounts table
    'ABC Logistics',
    'ABC-' || to_char(now(), 'MMDD') || '-' || substring(md5(random()::text) from 1 for 4),
    'active',
    'admin_abclogs@trizel.ai',
    jsonb_build_object(
        'joined_via', 'vendor_invitation',
        'joined_at', now(),
        'account_type', a.account_type,
        'is_personal_account', a.is_personal_account,
        'onboarding_completed', false
    )
FROM accounts a
WHERE a.primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
AND a.id = '43323eda-ae5a-4b7c-b4ab-d74935702253' -- For personal accounts, id = user_id
ON CONFLICT (shipper_account_id, vendor_account_id) DO UPDATE
SET 
    vendor_status = 'active',
    updated_at = now(),
    vendor_data = vendor_relationships.vendor_data || jsonb_build_object('manually_fixed_at', now());

-- Update the vendor invitation
UPDATE vendor_invitations
SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
WHERE vendor_email = 'admin_abclogs@trizel.ai'
AND shipper_account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040'
AND status = 'pending';

-- Verify the relationship was created
SELECT 
    vr.id,
    vr.vendor_code,
    vr.vendor_name,
    vr.vendor_status,
    vr.primary_contact_email,
    shipper.name as shipper_name,
    vendor.name as vendor_account_name,
    vendor.account_type as vendor_account_type
FROM vendor_relationships vr
JOIN accounts shipper ON shipper.id = vr.shipper_account_id
JOIN accounts vendor ON vendor.id = vr.vendor_account_id
WHERE vr.shipper_account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040'
AND vr.vendor_account_id = '43323eda-ae5a-4b7c-b4ab-d74935702253';