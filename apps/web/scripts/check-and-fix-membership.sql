-- Check if you have membership to Ksheera Impex
SELECT 
  a.id,
  a.name,
  a.account_type,
  am.account_role,
  am.created_at as membership_created
FROM accounts a
LEFT JOIN accounts_memberships am ON a.id = am.account_id AND am.user_id = '353a07d1-e4a4-4e52-a500-e465c4af4a71'
WHERE a.id = '72692d46-4190-4872-9bf6-b633548dc37e';

-- If no membership exists, create it
INSERT INTO accounts_memberships (user_id, account_id, account_role, created_at, updated_at)
SELECT 
  '353a07d1-e4a4-4e52-a500-e465c4af4a71',
  '72692d46-4190-4872-9bf6-b633548dc37e',
  'owner',
  NOW(),
  NOW()
WHERE NOT EXISTS (
  SELECT 1 FROM accounts_memberships 
  WHERE user_id = '353a07d1-e4a4-4e52-a500-e465c4af4a71'
  AND account_id = '72692d46-4190-4872-9bf6-b633548dc37e'
)
RETURNING *;

-- Update the application to track the created account
UPDATE shipper_account_applications
SET 
  application_data = COALESCE(application_data, '{}'::jsonb) || 
  jsonb_build_object(
    'created_account_id', '72692d46-4190-4872-9bf6-b633548dc37e',
    'account_created_at', NOW()::text
  )
WHERE id = 'e4ac6929-1ebc-489a-aecd-34b088836509';

-- Verify all your memberships
SELECT 
  a.id,
  a.name,
  a.account_type,
  a.is_personal_account,
  am.account_role,
  CASE 
    WHEN a.is_personal_account THEN 'Personal'
    ELSE 'Team'
  END as account_category
FROM accounts a
JOIN accounts_memberships am ON a.id = am.account_id
WHERE am.user_id = '353a07d1-e4a4-4e52-a500-e465c4af4a71'
ORDER BY a.is_personal_account DESC, a.created_at DESC;