-- Just update the vendor relationship to mark onboarding as completed for ABC Logistics
UPDATE vendor_relationships
SET vendor_data = vendor_data || jsonb_build_object('onboarding_completed', true)
WHERE id = '59759d4d-53c6-410a-b537-017c49a93b8d'
  AND linked_lsp_account_id = '88d118fa-fea3-455b-9822-f9cf00218585';

-- Verify the update
SELECT 
  vr.id,
  va.name as vendor_personal_account,
  la.name as linked_lsp_name,
  vr.vendor_data->>'onboarding_completed' as onboarding_completed,
  vr.vendor_data->>'lsp_profile_linked' as lsp_profile_linked,
  EXISTS(
    SELECT 1 FROM lsp_profiles 
    WHERE account_id = vr.linked_lsp_account_id
  ) as has_lsp_profile
FROM vendor_relationships vr
JOIN accounts va ON va.id = vr.vendor_account_id
LEFT JOIN accounts la ON la.id = vr.linked_lsp_account_id
WHERE vr.id = '59759d4d-53c6-410a-b537-017c49a93b8d';