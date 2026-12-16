-- Check all ABC Logistics accounts
SELECT 
  id,
  name,
  account_type,
  is_personal_account,
  primary_owner_user_id,
  created_at
FROM accounts
WHERE name LIKE '%ABC Logistics%'
ORDER BY created_at;

-- Check LSP profiles
SELECT 
  lp.id as profile_id,
  lp.account_id,
  a.id as account_id_from_accounts,
  a.name as account_name,
  lp.legal_name,
  lp.profile_complete
FROM lsp_profiles lp
JOIN accounts a ON a.id = lp.account_id
WHERE a.name LIKE '%ABC Logistics%' OR lp.legal_name LIKE '%ABC Logistics%';

-- Check vendor relationships for ABC Logistics users
SELECT 
  vr.id as relationship_id,
  vr.linked_lsp_account_id,
  va.id as vendor_account_id,
  va.name as vendor_name,
  va.primary_owner_user_id,
  la.id as linked_lsp_id,
  la.name as linked_lsp_name
FROM vendor_relationships vr
JOIN accounts va ON va.id = vr.vendor_account_id
LEFT JOIN accounts la ON la.id = vr.linked_lsp_account_id
WHERE va.primary_owner_user_id = '6077f43e-5360-4fe4-b8ab-0138a9061b54';

-- Fix the LSP profile to point to the correct account
UPDATE lsp_profiles
SET account_id = '88d118fa-fea3-455b-9822-f9cf00218585'
WHERE account_id IN (
  SELECT id 
  FROM accounts 
  WHERE name = 'ABC Logistics' 
    AND account_type = 'lsp'
    AND id != '88d118fa-fea3-455b-9822-f9cf00218585'
);

-- Delete the duplicate ABC Logistics account if it exists
DELETE FROM accounts
WHERE name = 'ABC Logistics'
  AND account_type = 'lsp'
  AND id = '220f2673-712e-40a4-8a10-05da256b5f6a'
  AND NOT EXISTS (
    SELECT 1 FROM lsp_profiles WHERE account_id = '220f2673-712e-40a4-8a10-05da256b5f6a'
  );

-- Verify the fix
SELECT 
  a.id,
  a.name,
  a.account_type,
  lp.id as profile_id,
  lp.profile_complete
FROM accounts a
LEFT JOIN lsp_profiles lp ON lp.account_id = a.id
WHERE a.name = 'ABC Logistics' AND a.account_type = 'lsp';