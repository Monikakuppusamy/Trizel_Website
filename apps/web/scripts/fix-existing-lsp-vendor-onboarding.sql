-- Check if ABC Logistics has an LSP profile
SELECT 
  a.id as account_id,
  a.name,
  lp.id as profile_id,
  lp.service_types,
  lp.coverage_regions
FROM accounts a
LEFT JOIN lsp_profiles lp ON lp.account_id = a.id
WHERE a.name = 'ABC Logistics' AND a.account_type = 'lsp';

-- Update the specific vendor relationship to set onboarding_completed to true
UPDATE vendor_relationships
SET vendor_data = vendor_data || jsonb_build_object('onboarding_completed', true)
WHERE id = '59759d4d-53c6-410a-b537-017c49a93b8d'
  AND linked_lsp_account_id = '88d118fa-fea3-455b-9822-f9cf00218585';

-- Verify the update
SELECT 
  id,
  vendor_data->>'onboarding_completed' as onboarding_completed,
  vendor_data->>'lsp_profile_linked' as lsp_profile_linked
FROM vendor_relationships
WHERE id = '59759d4d-53c6-410a-b537-017c49a93b8d';