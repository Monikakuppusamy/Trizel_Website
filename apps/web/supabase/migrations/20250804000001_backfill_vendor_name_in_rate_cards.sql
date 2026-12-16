-- Backfill vendor_name in rate_cards table for existing records
-- This migration populates the vendor_name field for rate cards where it's currently null

-- Update rate cards that have vendor_account_id (LSP-created cards)
UPDATE rate_cards rc
SET vendor_name = va.name
FROM accounts va
WHERE rc.vendor_account_id = va.id
  AND rc.vendor_name IS NULL
  AND rc.vendor_account_id IS NOT NULL;

-- Update rate cards that have vendor_relationship_id (vendor-created cards)
UPDATE rate_cards rc
SET vendor_name = vr.vendor_name
FROM vendor_relationships vr
WHERE rc.vendor_relationship_id = vr.id
  AND rc.vendor_name IS NULL
  AND rc.vendor_relationship_id IS NOT NULL;

-- For vendor relationships where vendor_name is also null, use the vendor account name
UPDATE rate_cards rc
SET vendor_name = va.name
FROM vendor_relationships vr
JOIN accounts va ON vr.vendor_account_id = va.id
WHERE rc.vendor_relationship_id = vr.id
  AND rc.vendor_name IS NULL
  AND vr.vendor_name IS NULL
  AND rc.vendor_relationship_id IS NOT NULL;

-- Add a comment explaining the purpose of vendor_name field
COMMENT ON COLUMN rate_cards.vendor_name IS 'Cached vendor/LSP name for quick display without joins. Populated when rate card is created by a vendor or LSP.';