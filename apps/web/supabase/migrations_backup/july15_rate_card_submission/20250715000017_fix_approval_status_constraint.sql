-- First, let's check the current constraint
-- Then update it to include 'pending_approval'

-- Drop the existing constraint
ALTER TABLE rate_cards 
DROP CONSTRAINT IF EXISTS rate_cards_approval_status_check;

-- Add the updated constraint that includes 'pending_approval'
ALTER TABLE rate_cards 
ADD CONSTRAINT rate_cards_approval_status_check 
CHECK (approval_status IN ('draft', 'pending_approval', 'approved', 'rejected', 'archived'));

-- Also check if there are any rate cards with invalid status and fix them
UPDATE rate_cards 
SET approval_status = 'draft' 
WHERE approval_status NOT IN ('draft', 'pending_approval', 'approved', 'rejected', 'archived');