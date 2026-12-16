-- Check if ABC Logistics exists as an LSP
SELECT 
  id,
  name,
  account_type,
  primary_owner_user_id
FROM accounts
WHERE name = 'ABC Logistics'
  AND account_type = 'lsp';

-- Check vendor relationships for ABC Logistics users
SELECT 
  vr.id as relationship_id,
  vr.vendor_account_id,
  va.name as vendor_name,
  va.primary_owner_user_id as vendor_user_id,
  vr.shipper_account_id,
  sa.name as shipper_name,
  vr.linked_lsp_account_id,
  vr.vendor_data
FROM vendor_relationships vr
JOIN accounts va ON va.id = vr.vendor_account_id
JOIN accounts sa ON sa.id = vr.shipper_account_id
WHERE va.primary_owner_user_id IN (
  SELECT primary_owner_user_id 
  FROM accounts 
  WHERE name = 'ABC Logistics' AND account_type = 'lsp'
  
  UNION
  
  SELECT user_id
  FROM accounts_memberships am
  JOIN accounts a ON a.id = am.account_id
  WHERE a.name = 'ABC Logistics' AND a.account_type = 'lsp'
);

-- Manually link ABC Logistics LSP to vendor relationships if not already linked
DO $$
DECLARE
  v_lsp_account_id UUID;
  v_vendor_rel RECORD;
BEGIN
  -- Get ABC Logistics LSP account ID
  SELECT id INTO v_lsp_account_id
  FROM accounts
  WHERE name = 'ABC Logistics' AND account_type = 'lsp'
  LIMIT 1;
  
  IF v_lsp_account_id IS NOT NULL THEN
    -- Update vendor relationships for ABC Logistics users
    FOR v_vendor_rel IN 
      SELECT vr.id, va.primary_owner_user_id
      FROM vendor_relationships vr
      JOIN accounts va ON va.id = vr.vendor_account_id
      WHERE vr.linked_lsp_account_id IS NULL
        AND va.primary_owner_user_id IN (
          SELECT primary_owner_user_id 
          FROM accounts 
          WHERE id = v_lsp_account_id
          
          UNION
          
          SELECT user_id
          FROM accounts_memberships
          WHERE account_id = v_lsp_account_id
        )
    LOOP
      UPDATE vendor_relationships
      SET 
        linked_lsp_account_id = v_lsp_account_id,
        vendor_data = COALESCE(vendor_data, '{}'::jsonb) || jsonb_build_object(
          'is_lsp', true,
          'lsp_account_id', v_lsp_account_id,
          'lsp_profile_linked', true,
          'onboarding_completed', true
        )
      WHERE id = v_vendor_rel.id;
      
      RAISE NOTICE 'Linked vendor relationship % to ABC Logistics LSP %', v_vendor_rel.id, v_lsp_account_id;
    END LOOP;
  END IF;
END $$;

-- Verify the linking
SELECT 
  vr.id as relationship_id,
  va.name as vendor_name,
  sa.name as shipper_name,
  vr.linked_lsp_account_id,
  la.name as linked_lsp_name,
  vr.vendor_data->>'lsp_profile_linked' as profile_linked,
  vr.vendor_data->>'onboarding_completed' as onboarding_completed
FROM vendor_relationships vr
JOIN accounts va ON va.id = vr.vendor_account_id
JOIN accounts sa ON sa.id = vr.shipper_account_id
LEFT JOIN accounts la ON la.id = vr.linked_lsp_account_id
WHERE vr.linked_lsp_account_id IS NOT NULL
   OR vr.vendor_data->>'is_lsp' = 'true';