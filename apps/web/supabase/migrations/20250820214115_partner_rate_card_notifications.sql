-- Partner rate card notifications table
CREATE TABLE IF NOT EXISTS public.partner_rate_notifications (
    id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
    partner_user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    lsp_account_id uuid REFERENCES public.accounts(id) ON DELETE CASCADE NOT NULL,
    notification_type text NOT NULL CHECK (notification_type IN ('rate_card_approved', 'rate_card_rejected', 'rate_card_expiring', 'new_rate_request')),
    rate_card_id uuid REFERENCES public.rate_cards(id) ON DELETE CASCADE,
    message text NOT NULL,
    status text DEFAULT 'unread' CHECK (status IN ('unread', 'read', 'archived')),
    metadata jsonb DEFAULT '{}'::jsonb,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.partner_rate_notifications ENABLE ROW LEVEL SECURITY;

-- RLS policies
CREATE POLICY "Partners can view their own notifications" ON public.partner_rate_notifications
    FOR SELECT TO authenticated
    USING (partner_user_id = auth.uid());

CREATE POLICY "Partners can update their own notifications" ON public.partner_rate_notifications
    FOR UPDATE TO authenticated
    USING (partner_user_id = auth.uid())
    WITH CHECK (partner_user_id = auth.uid());

CREATE POLICY "System can create notifications" ON public.partner_rate_notifications
    FOR INSERT TO authenticated
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.partner_relationships
            WHERE partner_user_id = partner_rate_notifications.partner_user_id
            AND primary_lsp_account_id = partner_rate_notifications.lsp_account_id
        )
    );

-- Indexes
CREATE INDEX IF NOT EXISTS idx_partner_notifications_user ON public.partner_rate_notifications(partner_user_id);
CREATE INDEX IF NOT EXISTS idx_partner_notifications_lsp ON public.partner_rate_notifications(lsp_account_id);
CREATE INDEX IF NOT EXISTS idx_partner_notifications_status ON public.partner_rate_notifications(status);
CREATE INDEX IF NOT EXISTS idx_partner_notifications_created ON public.partner_rate_notifications(created_at DESC);

-- Function to create partner notification
CREATE OR REPLACE FUNCTION public.create_partner_notification(
    p_partner_user_id uuid,
    p_lsp_account_id uuid,
    p_notification_type text,
    p_message text,
    p_rate_card_id uuid DEFAULT NULL,
    p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_notification_id uuid;
BEGIN
    INSERT INTO public.partner_rate_notifications (
        partner_user_id,
        lsp_account_id,
        notification_type,
        message,
        rate_card_id,
        metadata
    ) VALUES (
        p_partner_user_id,
        p_lsp_account_id,
        p_notification_type,
        p_message,
        p_rate_card_id,
        p_metadata
    ) RETURNING id INTO v_notification_id;

    RETURN v_notification_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_partner_notification TO authenticated;

-- Trigger to notify partners when rate cards are approved/rejected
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
    IF NEW.created_by_partner_id IS NOT NULL AND OLD.approval_status != NEW.approval_status THEN
        -- Get partner user ID from relationship
        SELECT partner_user_id INTO v_partner_user_id
        FROM public.partner_relationships
        WHERE id = NEW.created_by_partner_id;

        IF v_partner_user_id IS NOT NULL THEN
            -- Determine notification type and message
            IF NEW.approval_status = 'approved' THEN
                v_notification_type := 'rate_card_approved';
                v_message := format('Your rate card "%s" has been approved', NEW.name);
            ELSIF NEW.approval_status = 'rejected' THEN
                v_notification_type := 'rate_card_rejected';
                v_message := format('Your rate card "%s" has been rejected', NEW.name);
            ELSE
                RETURN NEW; -- Don't notify for other status changes
            END IF;

            -- Create notification
            PERFORM public.create_partner_notification(
                v_partner_user_id,
                NEW.owner_account_id,
                v_notification_type,
                v_message,
                NEW.id
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- Create trigger
DROP TRIGGER IF EXISTS notify_partner_on_rate_card_change_trigger ON public.rate_cards;
CREATE TRIGGER notify_partner_on_rate_card_change_trigger
    AFTER UPDATE ON public.rate_cards
    FOR EACH ROW
    EXECUTE FUNCTION public.notify_partner_on_rate_card_change();

-- Add created_by_partner_id column to rate_cards if not exists
ALTER TABLE public.rate_cards
ADD COLUMN IF NOT EXISTS created_by_partner_id uuid REFERENCES public.partner_relationships(id);