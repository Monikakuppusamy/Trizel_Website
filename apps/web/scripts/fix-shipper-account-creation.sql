-- First, get the application details
WITH application_details AS (
  SELECT 
    id as app_id,
    user_id,
    company_name,
    company_email,
    tax_id,
    business_registration_number,
    contact_phone,
    contact_address,
    selected_tier_id,
    billing_cycle,
    application_data
  FROM shipper_account_applications
  WHERE company_email = 'admin@sheera.com'
  AND application_status = 'approved'
  LIMIT 1
)
-- Create the shipper account if it doesn't exist
INSERT INTO accounts (
  name,
  is_personal_account,
  account_type,
  primary_owner_user_id,
  public_data,
  created_at,
  updated_at
)
SELECT 
  company_name,
  false,
  'shipper',
  user_id,
  jsonb_build_object(
    'company_email', company_email,
    'tax_id', tax_id,
    'business_registration_number', business_registration_number,
    'contact_phone', contact_phone,
    'contact_address', contact_address
  ),
  NOW(),
  NOW()
FROM application_details
WHERE NOT EXISTS (
  SELECT 1 FROM accounts 
  WHERE name = (SELECT company_name FROM application_details)
  AND account_type = 'shipper'
)
RETURNING id, name;

-- Update the application with the created account ID
UPDATE shipper_account_applications
SET application_data = 
  COALESCE(application_data, '{}'::jsonb) || 
  jsonb_build_object(
    'created_account_id', (
      SELECT id FROM accounts 
      WHERE name = (
        SELECT company_name FROM shipper_account_applications 
        WHERE company_email = 'admin@sheera.com'
      )
      AND account_type = 'shipper'
      LIMIT 1
    ),
    'account_created_at', NOW()
  )
WHERE company_email = 'admin@sheera.com'
AND application_status = 'approved';

-- Verify the account was created and user has membership
SELECT 
  a.id,
  a.name,
  a.account_type,
  am.account_role,
  'Account created successfully' as status
FROM accounts a
LEFT JOIN accounts_memberships am ON a.id = am.account_id
WHERE a.name = (
  SELECT company_name FROM shipper_account_applications 
  WHERE company_email = 'admin@sheera.com'
)
AND a.account_type = 'shipper';