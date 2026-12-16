-- Fix the partner notification trigger to use correct column names
DROP TRIGGER IF EXISTS notify_partner_on_rate_card_change_trigger ON public.rate_cards;
DROP FUNCTION IF EXISTS public.notify_partner_on_rate_card_change();

-- Recreate the function with correct column names
CREATE OR REPLACE FUNCTION public.notify_partner_on_rate_card_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_partner_user_id uuid;
    v_message text;
    v_notification_type text;
BEGIN
    -- Only proceed if this is a partner's rate card and status changed
    IF NEW.partner_relationship_id IS NOT NULL AND 
       (OLD.approval_status IS DISTINCT FROM NEW.approval_status) THEN
        
        -- Get partner user ID from relationship
        SELECT partner_user_id INTO v_partner_user_id
        FROM public.partner_relationships
        WHERE id = NEW.partner_relationship_id;
        
        IF v_partner_user_id IS NOT NULL THEN
            -- Determine notification type and message
            IF NEW.approval_status = 'approved' THEN
                v_notification_type := 'rate_card_approved';
                v_message := format('Your rate card "%s" has been approved', NEW.rate_card_name);
            ELSIF NEW.approval_status = 'rejected' THEN
                v_notification_type := 'rate_card_rejected';
                v_message := format('Your rate card "%s" has been rejected', NEW.rate_card_name);
            ELSIF NEW.approval_status = 'submitted' THEN
                v_notification_type := 'rate_card_submitted';
                v_message := format('Your rate card "%s" has been submitted for approval', NEW.rate_card_name);
            ELSE
                RETURN NEW; -- Don't notify for other status changes
            END IF;
            
            -- Create notification (if the function exists)
            IF EXISTS (
                SELECT 1 FROM pg_proc 
                WHERE proname = 'create_partner_notification'
            ) THEN
                PERFORM public.create_partner_notification(
                    v_partner_user_id,
                    NEW.account_id,  -- Use correct column name
                    v_notification_type,
                    v_message,
                    NEW.id
                );
            END IF;
        END IF;
    END IF;
    
    RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER notify_partner_on_rate_card_change_trigger
    AFTER UPDATE ON public.rate_cards
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_partner_on_rate_card_change();

-- Also drop the created_by_partner_id column if it exists (we use partner_relationship_id)
ALTER TABLE public.rate_cards 
DROP COLUMN IF EXISTS created_by_partner_id;