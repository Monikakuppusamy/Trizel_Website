-- Add vendor_name column to rate_cards table
ALTER TABLE rate_cards ADD COLUMN IF NOT EXISTS vendor_name TEXT;

-- Update existing rate cards to populate vendor_name
-- For vendor relationship based cards
UPDATE rate_cards rc
SET vendor_name = vr.vendor_name
FROM vendor_relationships vr
WHERE rc.vendor_relationship_id = vr.id
  AND rc.vendor_name IS NULL;

-- For LSP-assigned cards, we need to get the vendor name from accounts table
-- Since we're running this as admin, we can access all accounts
UPDATE rate_cards rc
SET vendor_name = a.name
FROM accounts a
WHERE rc.vendor_account_id = a.id
  AND rc.vendor_relationship_id IS NULL
  AND rc.vendor_name IS NULL;

-- Create a trigger to automatically set vendor_name when inserting rate cards
CREATE OR REPLACE FUNCTION set_rate_card_vendor_name()
RETURNS TRIGGER AS $$
BEGIN
  -- If vendor_name is already provided, use it
  IF NEW.vendor_name IS NOT NULL THEN
    RETURN NEW;
  END IF;
  
  -- If it's a vendor relationship based card
  IF NEW.vendor_relationship_id IS NOT NULL THEN
    SELECT vendor_name INTO NEW.vendor_name
    FROM vendor_relationships
    WHERE id = NEW.vendor_relationship_id;
  -- If it's an LSP-assigned card
  ELSIF NEW.vendor_account_id IS NOT NULL THEN
    SELECT name INTO NEW.vendor_name
    FROM accounts
    WHERE id = NEW.vendor_account_id;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for insert
CREATE TRIGGER set_vendor_name_on_rate_card_insert
  BEFORE INSERT ON rate_cards
  FOR EACH ROW
  EXECUTE FUNCTION set_rate_card_vendor_name();

-- Create trigger for update (in case vendor_relationship_id or vendor_account_id changes)
CREATE TRIGGER set_vendor_name_on_rate_card_update
  BEFORE UPDATE ON rate_cards
  FOR EACH ROW
  WHEN (OLD.vendor_relationship_id IS DISTINCT FROM NEW.vendor_relationship_id 
        OR OLD.vendor_account_id IS DISTINCT FROM NEW.vendor_account_id)
  EXECUTE FUNCTION set_rate_card_vendor_name();