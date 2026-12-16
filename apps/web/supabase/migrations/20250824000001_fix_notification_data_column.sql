-- Fix send_rate_card_approval_notification function to remove non-existent 'data' column
CREATE OR REPLACE FUNCTION public.send_rate_card_approval_notification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_vendor_name text;
    v_account_id uuid;
    v_message text;
BEGIN
    -- Only proceed if this is a notification-worthy status change
    IF NEW.approval_status NOT IN ('submitted', 'approved', 'rejected') THEN
        RETURN NEW;
    END IF;
    
    -- Get rate card details including partner relationship
    SELECT 
        rc.account_id,
        CASE
            -- Partner rate cards - get name from partner's account
            WHEN rc.partner_relationship_id IS NOT NULL THEN 
                COALESCE(
                    (SELECT name FROM public.accounts 
                     WHERE primary_owner_user_id = pr.partner_user_id 
                     AND is_personal_account = true),
                    pr.partner_code,
                    'Partner'
                )
            -- Vendor relationship rate cards
            WHEN rc.vendor_relationship_id IS NOT NULL THEN 
                COALESCE(vr.vendor_name, rc.vendor_name)
            -- LSP-assigned rate cards
            ELSE 
                rc.vendor_name
        END
    INTO v_account_id, v_vendor_name
    FROM public.rate_cards rc
    LEFT JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
    LEFT JOIN public.partner_relationships pr ON pr.id = rc.partner_relationship_id
    WHERE rc.id = NEW.id;
    
    -- Create appropriate message based on status
    IF NEW.approval_status = 'submitted' THEN
        v_message := format('Rate card "%s" from %s has been submitted for approval', 
                           NEW.rate_card_name, v_vendor_name);
    ELSIF NEW.approval_status = 'approved' THEN
        v_message := format('Rate card "%s" from %s has been approved', 
                           NEW.rate_card_name, v_vendor_name);
    ELSIF NEW.approval_status = 'rejected' THEN
        v_message := format('Rate card "%s" from %s has been rejected', 
                           NEW.rate_card_name, v_vendor_name);
    END IF;
    
    -- Insert notification for team members (without 'data' column)
    INSERT INTO public.notifications (
        account_id,
        user_id,
        type,
        title,
        message,
        link,
        is_read,
        expires_at
    )
    SELECT 
        v_account_id,
        am.user_id,
        'rate_card_' || NEW.approval_status,
        'Rate Card ' || initcap(NEW.approval_status),
        v_message,
        format('/home/%s/rate-cards/%s', 
               (SELECT slug FROM public.accounts WHERE id = v_account_id), 
               NEW.id),
        false,
        NOW() + INTERVAL '30 days'
    FROM public.accounts_memberships am
    WHERE am.account_id = v_account_id
    AND am.user_id != auth.uid()  -- Don't notify the user who made the change
    AND EXISTS (
        SELECT 1 FROM public.role_permissions rp
        WHERE rp.role = am.account_role
        AND rp.permission = 'billing.manage'::app_permissions
    );
    
    RETURN NEW;
END;
$$;

-- Ensure the trigger is properly attached
DROP TRIGGER IF EXISTS send_rate_card_approval_notification_trigger ON public.rate_cards;
CREATE TRIGGER send_rate_card_approval_notification_trigger
    AFTER UPDATE OF approval_status ON public.rate_cards
    FOR EACH ROW
    EXECUTE FUNCTION public.send_rate_card_approval_notification();