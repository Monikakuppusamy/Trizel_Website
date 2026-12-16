-- Add link_url column to notifications table if it doesn't exist
ALTER TABLE public.notifications 
ADD COLUMN IF NOT EXISTS link_url text;

-- Update existing notifications to add link URLs based on their content
-- This is a one-time update for existing notifications
UPDATE public.notifications
SET link_url = 
    CASE 
        -- For invoice-related notifications, extract invoice ID and account slug
        WHEN body LIKE '%Invoice%' AND link_url IS NULL THEN
            -- This is a placeholder - in production you'd need to parse the actual invoice ID and account slug
            NULL
        ELSE link_url
    END
WHERE link_url IS NULL;

-- Create a function to create notifications with links
CREATE OR REPLACE FUNCTION public.create_notification_with_link(
    p_user_id uuid,
    p_type text,
    p_body text,
    p_link_url text DEFAULT NULL,
    p_channel text DEFAULT 'in_app'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_notification_id uuid;
BEGIN
    INSERT INTO public.notifications (
        account_id,
        user_id,
        channel,
        type,
        body,
        link_url,
        dismissed,
        created_at
    ) VALUES (
        p_user_id, -- For personal notifications, account_id is the user_id
        p_user_id,
        p_channel,
        p_type,
        p_body,
        p_link_url,
        false,
        NOW()
    )
    RETURNING id INTO v_notification_id;
    
    RETURN v_notification_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_notification_with_link(uuid, text, text, text, text) TO authenticated, service_role;