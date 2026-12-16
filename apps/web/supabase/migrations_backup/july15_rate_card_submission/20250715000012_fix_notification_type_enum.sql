-- First, let's check what notification types exist
-- If rate_card_approval_request doesn't exist, we'll add it or use an existing type

-- Add the new notification type if it doesn't exist
DO $$ 
BEGIN
    IF NOT EXISTS (
        SELECT 1 
        FROM pg_enum 
        WHERE enumlabel = 'rate_card_approval_request' 
        AND enumtypid = 'public.notification_type'::regtype
    ) THEN
        -- Check if we can alter the enum (PostgreSQL 10+)
        BEGIN
            ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'rate_card_approval_request';
        EXCEPTION
            WHEN others THEN
                -- If that fails, we'll use a different approach
                RAISE NOTICE 'Could not add new enum value, will use existing types';
        END;
    END IF;
END $$;

-- Now let's find what's actually creating notifications with 'rate_card_approval_request'
-- and fix it to use a valid type

-- Search for and fix any functions that might be using this invalid type
CREATE OR REPLACE FUNCTION create_rate_card_notifications()
RETURNS TRIGGER AS $$
DECLARE
    v_notification_type notification_type;
BEGIN
    -- Determine the appropriate notification type
    -- Use 'info' as a safe default since we know it exists
    v_notification_type := 'info'::notification_type;
    
    -- Only create notifications when status changes to pending_approval
    IF OLD.approval_status = 'draft' AND NEW.approval_status = 'pending_approval' THEN
        -- Create notifications for approvers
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
        SELECT DISTINCT
            rca.user_id,
            NEW.account_id,
            v_notification_type,
            'Rate Card Approval Request',
            format('Rate card "%s" requires your approval', NEW.rate_card_name),
            format('/home/%s/rate-cards/%s', 
                (SELECT slug FROM accounts WHERE id = NEW.account_id),
                NEW.id
            ),
            'Review Rate Card',
            'rate_cards',
            NEW.id
        FROM rate_card_approvers rca
        WHERE rca.account_id = NEW.account_id
        AND rca.is_active = true
        AND rca.user_id != NEW.created_by;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Replace the problematic trigger with our fixed version
DROP TRIGGER IF EXISTS create_rate_card_notifications_trigger ON rate_cards;
CREATE TRIGGER create_rate_card_notifications_trigger
    AFTER UPDATE OF approval_status ON rate_cards
    FOR EACH ROW
    WHEN (OLD.approval_status = 'draft' AND NEW.approval_status = 'pending_approval')
    EXECUTE FUNCTION create_rate_card_notifications();

-- Also check and fix any other functions that might be inserting notifications
-- Let's look for the actual function causing the issue
DO $$
DECLARE
    func_name TEXT;
BEGIN
    -- Find functions that might be inserting into notifications
    FOR func_name IN 
        SELECT routine_name 
        FROM information_schema.routines 
        WHERE routine_definition LIKE '%notifications%' 
        AND routine_definition LIKE '%rate_card_approval_request%'
        AND routine_schema = 'public'
    LOOP
        RAISE NOTICE 'Found function using rate_card_approval_request: %', func_name;
    END LOOP;
END $$;