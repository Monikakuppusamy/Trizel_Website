-- Manual SQL Query to Fix Vendor Relationships After LSP Conversion
-- Run this query in Supabase SQL Editor
-- 
-- This query updates vendor relationships to point to the new LSP account
-- when a vendor has converted to an LSP

-- First, let's check what needs to be fixed
WITH lsp_vendors AS (
  -- Find all LSP accounts and their owners
  SELECT 
    lsp.id as lsp_account_id,
    lsp.primary_owner_user_id,
    lsp.name as lsp_name,
    vendor.id as vendor_account_id,
    vendor.name as vendor_name
  FROM accounts lsp
  -- Join to find the personal vendor account of the same user
  LEFT JOIN accounts vendor ON (
    vendor.primary_owner_user_id = lsp.primary_owner_user_id
    AND vendor.is_personal_account = true
  )
  WHERE lsp.account_type = 'lsp'
  AND lsp.is_personal_account = false
)
SELECT 
  lv.*,
  vr.id as relationship_id,
  vr.shipper_account_id,
  vr.vendor_name,
  vr.vendor_status
FROM lsp_vendors lv
LEFT JOIN vendor_relationships vr ON vr.vendor_account_id = lv.vendor_account_id
WHERE vr.id IS NOT NULL;

-- If the above query shows relationships that need updating, run this UPDATE:
WITH lsp_vendors AS (
  -- Find all LSP accounts and their owners
  SELECT 
    lsp.id as lsp_account_id,
    lsp.primary_owner_user_id,
    vendor.id as vendor_account_id
  FROM accounts lsp
  -- Join to find the personal vendor account of the same user
  INNER JOIN accounts vendor ON (
    vendor.primary_owner_user_id = lsp.primary_owner_user_id
    AND vendor.is_personal_account = true
  )
  WHERE lsp.account_type = 'lsp'
  AND lsp.is_personal_account = false
)
UPDATE vendor_relationships vr
SET 
  vendor_account_id = lv.lsp_account_id,
  updated_at = now()
FROM lsp_vendors lv
WHERE vr.vendor_account_id = lv.vendor_account_id;

-- Verify the update worked:
SELECT 
  vr.*,
  vendor_acc.name as vendor_name,
  vendor_acc.account_type as vendor_type,
  shipper_acc.name as shipper_name
FROM vendor_relationships vr
JOIN accounts vendor_acc ON vendor_acc.id = vr.vendor_account_id
JOIN accounts shipper_acc ON shipper_acc.id = vr.shipper_account_id
WHERE vendor_acc.account_type = 'lsp';