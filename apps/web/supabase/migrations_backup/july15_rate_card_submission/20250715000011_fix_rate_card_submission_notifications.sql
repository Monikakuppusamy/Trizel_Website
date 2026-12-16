-- Fix rate card submission notifications to use correct column names
CREATE OR REPLACE FUNCTION notify_rate_card_submission()
RETURNS TRIGGER AS $$
BEGIN
  -- Insert notifications for all users with rate_cards.approve permission
  INSERT INTO notifications (
    user_id,
    account_id,
    type,
    title,
    body,  -- Use 'body' instead of 'message'
    link_url,
    link_text,
    related_entity,
    related_entity_id
  )
  SELECT DISTINCT
    am.user_id,
    NEW.account_id,
    'info'::notification_type,  -- Use the enum value
    'New Rate Card Submission',
    format('Rate card "%s" has been submitted for approval', NEW.rate_card_name),
    format('/home/%s/rate-cards/%s', 
      (SELECT slug FROM accounts WHERE id = NEW.account_id),
      NEW.id
    ),
    'View Rate Card',
    'rate_cards',
    NEW.id
  FROM accounts_memberships am
  JOIN role_permissions rp ON am.account_role = rp.role
  WHERE am.account_id = NEW.account_id
    AND rp.permission = 'rate_cards.approve'
    AND am.user_id != NEW.created_by;  -- Don't notify the submitter
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Recreate trigger
DROP TRIGGER IF EXISTS notify_rate_card_submission_trigger ON rate_cards;
CREATE TRIGGER notify_rate_card_submission_trigger
  AFTER UPDATE OF approval_status ON rate_cards
  FOR EACH ROW
  WHEN (OLD.approval_status = 'draft' AND NEW.approval_status = 'pending_approval')
  EXECUTE FUNCTION notify_rate_card_submission();

-- Also create function for approval notifications
CREATE OR REPLACE FUNCTION notify_rate_card_approval()
RETURNS TRIGGER AS $$
BEGIN
  -- Notify the rate card creator when their rate card is approved/rejected
  IF NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval' THEN
    INSERT INTO notifications (
      user_id,
      account_id,
      type,
      title,
      body,
      link_url,
      link_text,
      related_entity,
      related_entity_id
    )
    VALUES (
      NEW.created_by,
      NEW.account_id,
      CASE 
        WHEN NEW.approval_status = 'approved' THEN 'success'::notification_type
        ELSE 'error'::notification_type
      END,
      CASE 
        WHEN NEW.approval_status = 'approved' THEN 'Rate Card Approved'
        ELSE 'Rate Card Rejected'
      END,
      format('Your rate card "%s" has been %s', 
        NEW.rate_card_name,
        NEW.approval_status
      ),
      format('/home/%s/rate-cards/%s', 
        (SELECT slug FROM accounts WHERE id = NEW.account_id),
        NEW.id
      ),
      'View Rate Card',
      'rate_cards',
      NEW.id
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger for approval notifications
DROP TRIGGER IF EXISTS notify_rate_card_approval_trigger ON rate_cards;
CREATE TRIGGER notify_rate_card_approval_trigger
  AFTER UPDATE OF approval_status ON rate_cards
  FOR EACH ROW
  WHEN (NEW.approval_status IN ('approved', 'rejected') AND OLD.approval_status = 'pending_approval')
  EXECUTE FUNCTION notify_rate_card_approval();