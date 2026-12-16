-- Manual fix to create the vendor relationship for the user who accepted the invitation
-- This directly creates the relationship without modifying any account data

-- Create the vendor relationship
INSERT INTO vendor_relationships (
    shipper_account_id,
    vendor_account_id,
    vendor_name,
    vendor_code,
    vendor_status,
    primary_contact_email,
    vendor_data
) VALUES (
    '2f12d769-93a4-4ae5-af78-8c7641b4c040', -- Lovisa Corp (shipper)
    '43323eda-ae5a-4b7c-b4ab-d74935702253', -- ABC Logistics vendor (using their personal account ID)
    'ABC Logistics',
    'ABC-0801-' || substring(md5(random()::text) from 1 for 4),
    'active',
    'admin_abclogs@trizel.ai',
    jsonb_build_object(
        'joined_via', 'vendor_invitation',
        'joined_at', now(),
        'account_type', 'shipper', -- This is fine - it's their personal account type
        'is_personal_account', true,
        'onboarding_completed', false
    )
) ON CONFLICT (shipper_account_id, vendor_account_id) DO NOTHING;

-- Update the vendor invitation to mark it as accepted
UPDATE vendor_invitations
SET 
    status = 'accepted',
    responded_at = now(),
    vendor_account_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
WHERE vendor_email = 'admin_abclogs@trizel.ai'
AND shipper_account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040'
AND status = 'pending';

-- Verify the fix
SELECT 
    vr.*,
    shipper.name as shipper_name,
    vendor.name as vendor_name
FROM vendor_relationships vr
JOIN accounts shipper ON shipper.id = vr.shipper_account_id
JOIN accounts vendor ON vendor.id = vr.vendor_account_id
WHERE vr.vendor_account_id = '43323eda-ae5a-4b7c-b4ab-d74935702253';