-- Debug why vendor relationship wasn't created
-- User: 43323eda-ae5a-4b7c-b4ab-d74935702253
-- Shipper Account: 2f12d769-93a4-4ae5-af78-8c7641b4c040

-- 1. Check if the user is actually a member of the shipper account with vendor role
SELECT 
    am.user_id,
    am.account_id,
    am.account_role,
    am.created_at,
    u.email as user_email,
    a.name as account_name,
    a.account_type
FROM accounts_memberships am
JOIN auth.users u ON u.id = am.user_id
JOIN accounts a ON a.id = am.account_id
WHERE am.user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
AND am.account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040';

-- 2. Check all accounts owned by this user
SELECT 
    id,
    name,
    email,
    account_type,
    is_personal_account,
    primary_owner_user_id,
    created_at
FROM accounts
WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253';

-- 3. Check if there's any vendor relationship for this user (regardless of shipper)
SELECT 
    vr.*,
    shipper.name as shipper_name,
    vendor.name as vendor_name
FROM vendor_relationships vr
JOIN accounts shipper ON shipper.id = vr.shipper_account_id
JOIN accounts vendor ON vendor.id = vr.vendor_account_id
WHERE vr.primary_contact_email = 'admin_abclogs@trizel.ai'
OR vr.vendor_account_id IN (
    SELECT id FROM accounts WHERE primary_owner_user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253'
);

-- 4. Check vendor invitations
SELECT * FROM vendor_invitations
WHERE vendor_email = 'admin_abclogs@trizel.ai'
AND shipper_account_id = '2f12d769-93a4-4ae5-af78-8c7641b4c040';

-- 5. Run the manual fix function to create the missing vendor relationship
SELECT * FROM public.fix_missing_vendor_relationships()
WHERE user_id = '43323eda-ae5a-4b7c-b4ab-d74935702253';