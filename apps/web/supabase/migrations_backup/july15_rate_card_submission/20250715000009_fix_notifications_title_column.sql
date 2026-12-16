-- Fix notifications table by adding missing title column
ALTER TABLE notifications 
ADD COLUMN IF NOT EXISTS title TEXT;

-- Also ensure all required columns exist
ALTER TABLE notifications 
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS link_url TEXT,
ADD COLUMN IF NOT EXISTS link_text TEXT;

-- Update any functions that insert into notifications to include title
-- Find and fix the rate card submission notification function
CREATE OR REPLACE FUNCTION notify_rate_card_submission()
RETURNS TRIGGER AS $$
BEGIN
  -- Notify all users with rate_cards.approve permission
  INSERT INTO notifications (
    user_id,
    account_id,
    type,
    title,  -- Add title
    message,
    data,
    link_url,
    link_text
  )
  SELECT DISTINCT
    am.user_id,
    NEW.account_id,
    'rate_card_submission',
    'New Rate Card Submission',  -- Add title value
    format('Rate card "%s" has been submitted for approval', NEW.rate_card_name),
    jsonb_build_object(
      'rate_card_id', NEW.id,
      'rate_card_name', NEW.rate_card_name,
      'submitted_by', NEW.created_by
    ),
    format('/home/%s/rate-cards/%s', 
      (SELECT slug FROM accounts WHERE id = NEW.account_id),
      NEW.id
    ),
    'View Rate Card'
  FROM accounts_memberships am
  JOIN role_permissions rp ON am.account_role = rp.role
  WHERE am.account_id = NEW.account_id
    AND rp.permission = 'rate_cards.approve'
    AND am.user_id != NEW.created_by;  -- Don't notify the submitter
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Ensure the trigger exists
DROP TRIGGER IF EXISTS notify_rate_card_submission_trigger ON rate_cards;
CREATE TRIGGER notify_rate_card_submission_trigger
  AFTER UPDATE OF approval_status ON rate_cards
  FOR EACH ROW
  WHEN (OLD.approval_status = 'draft' AND NEW.approval_status = 'pending_approval')
  EXECUTE FUNCTION notify_rate_card_submission();