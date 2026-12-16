-- First, fix the personal account that has wrong account_type
UPDATE accounts
SET account_type = NULL
WHERE id = '353a07d1-e4a4-4e52-a500-e465c4af4a71'
AND is_personal_account = true;

-- Now create the proper shipper account for Ksheera Impex
INSERT INTO accounts (
  name,
  is_personal_account,
  account_type,
  primary_owner_user_id,
  public_data,
  created_at,
  updated_at
)
VALUES (
  'Ksheera Impex',
  false,
  'shipper',
  '353a07d1-e4a4-4e52-a500-e465c4af4a71', -- your user ID
  jsonb_build_object(
    'company_email', 'admin@sheera.com',
    'tax_id', NULL,
    'business_registration_number', NULL,
    'contact_phone', NULL,
    'contact_address', '1 king st, Melbourne, VIC 3000, Australia'
  ),
  NOW(),
  NOW()
)
ON CONFLICT (name, is_personal_account) DO NOTHING
RETURNING id, name;

-- Get the created account ID
WITH new_account AS (
  SELECT id 
  FROM accounts 
  WHERE name = 'Ksheera Impex' 
  AND account_type = 'shipper'
  AND is_personal_account = false
  LIMIT 1
)
-- Update the application with the created account ID
UPDATE shipper_account_applications
SET 
  application_data = COALESCE(application_data, '{}'::jsonb) || 
  jsonb_build_object(
    'created_account_id', (SELECT id FROM new_account),
    'account_created_at', NOW()::text
  ),
  updated_at = NOW()
WHERE id = 'e4ac6929-1ebc-489a-aecd-34b088836509';

-- Verify everything is set up correctly
SELECT 'Personal Account' as account_type, 
  id, name, email, account_type as type, is_personal_account
FROM accounts 
WHERE id = '353a07d1-e4a4-4e52-a500-e465c4af4a71'
UNION ALL
SELECT 'Shipper Account' as account_type,
  id, name, 
  public_data->>'company_email' as email, 
  account_type as type, 
  is_personal_account
FROM accounts 
WHERE name = 'Ksheera Impex' AND account_type = 'shipper'
UNION ALL
SELECT 'Your Memberships' as account_type,
  a.id, a.name, 
  COALESCE(a.email, a.public_data->>'company_email') as email,
  a.account_type as type,
  am.account_role as is_personal_account::text
FROM accounts a
JOIN accounts_memberships am ON a.id = am.account_id
WHERE am.user_id = '353a07d1-e4a4-4e52-a500-e465c4af4a71'
ORDER BY account_type;