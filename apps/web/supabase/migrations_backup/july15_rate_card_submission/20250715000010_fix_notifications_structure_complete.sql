-- Comprehensive fix for notifications table structure
-- Add all potentially missing columns

-- First check if we need to add message column
ALTER TABLE notifications 
ADD COLUMN IF NOT EXISTS message TEXT;

-- Ensure all other required columns exist
ALTER TABLE notifications 
ADD COLUMN IF NOT EXISTS title TEXT,
ADD COLUMN IF NOT EXISTS description TEXT,
ADD COLUMN IF NOT EXISTS type VARCHAR(50),
ADD COLUMN IF NOT EXISTS data JSONB DEFAULT '{}',
ADD COLUMN IF NOT EXISTS read_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS link_url TEXT,
ADD COLUMN IF NOT EXISTS link_text TEXT,
ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT NOW(),
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ DEFAULT NOW();

-- Recreate the notification function with proper column names
CREATE OR REPLACE FUNCTION notify_rate_card_submission()
RETURNS TRIGGER AS $$
BEGIN
  -- Check which columns actually exist in notifications table
  IF EXISTS (
    SELECT 1 
    FROM information_schema.columns 
    WHERE table_name = 'notifications' 
    AND column_name = 'message'
  ) THEN
    -- Insert with message column
    INSERT INTO notifications (
      user_id,
      account_id,
      type,
      title,
      message,
      data,
      link_url,
      link_text
    )
    SELECT DISTINCT
      am.user_id,
      NEW.account_id,
      'rate_card_submission',
      'New Rate Card Submission',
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
      AND am.user_id != NEW.created_by;
  ELSE
    -- Insert without message column (use description instead)
    INSERT INTO notifications (
      user_id,
      account_id,
      type,
      title,
      description,
      data,
      link_url,
      link_text
    )
    SELECT DISTINCT
      am.user_id,
      NEW.account_id,
      'rate_card_submission',
      'New Rate Card Submission',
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
      AND am.user_id != NEW.created_by;
  END IF;
  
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

-- Also fix the email queue function if it exists
CREATE OR REPLACE FUNCTION queue_rate_card_approval_email()
RETURNS TRIGGER AS $$
DECLARE
  v_account_name TEXT;
  v_submitter_name TEXT;
  v_approver_emails TEXT[];
  v_vendor_name TEXT;
BEGIN
  -- Only proceed if status changed to pending_approval
  IF OLD.approval_status = 'draft' AND NEW.approval_status = 'pending_approval' THEN
    -- Get account name
    SELECT name INTO v_account_name
    FROM accounts
    WHERE id = NEW.account_id;
    
    -- Get submitter name
    SELECT name INTO v_submitter_name
    FROM accounts
    WHERE id = NEW.created_by;
    
    -- Get vendor name
    v_vendor_name := COALESCE(NEW.vendor_name, NEW.forwarder_name, NEW.supplier_code, 'Unknown Vendor');
    
    -- Get approver emails
    SELECT ARRAY_AGG(DISTINCT u.email)
    INTO v_approver_emails
    FROM rate_card_approvers rca
    JOIN auth.users u ON u.id = rca.user_id
    WHERE rca.account_id = NEW.account_id
    AND rca.is_active = true;
    
    -- Only queue email if we have approvers
    IF v_approver_emails IS NOT NULL AND array_length(v_approver_emails, 1) > 0 THEN
      INSERT INTO email_queue (
        to_emails,
        template_id,
        template_data,
        scheduled_at,
        account_id
      ) VALUES (
        v_approver_emails,
        'rate-card-approval-request',
        jsonb_build_object(
          'rateCardId', NEW.id,
          'rateCardName', NEW.rate_card_name,
          'vendorName', v_vendor_name,
          'accountName', v_account_name,
          'submittedBy', v_submitter_name,
          'submittedAt', NEW.submitted_at,
          'approvalUrl', format('/approve/rate-card?token=%s&rateCardId=%s', 
            encode(gen_random_bytes(32), 'hex'), 
            NEW.id
          )
        ),
        NOW(),
        NEW.account_id
      );
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Ensure trigger exists
DROP TRIGGER IF EXISTS queue_rate_card_approval_email_trigger ON rate_cards;
CREATE TRIGGER queue_rate_card_approval_email_trigger
  AFTER UPDATE OF approval_status ON rate_cards
  FOR EACH ROW
  WHEN (OLD.approval_status IS DISTINCT FROM NEW.approval_status)
  EXECUTE FUNCTION queue_rate_card_approval_email();