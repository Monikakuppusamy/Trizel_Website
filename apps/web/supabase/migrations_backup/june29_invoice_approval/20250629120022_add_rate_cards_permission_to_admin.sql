-- Add rate_cards.manage permission to admin role if it exists
-- This ensures that users with the 'admin' role can manage rate cards

-- First check if admin role exists and add rate_cards permissions
DO $$
BEGIN
    -- Check if admin role exists
    IF EXISTS (SELECT 1 FROM public.roles WHERE name = 'admin') THEN
        -- Add rate_cards permissions to admin role
        INSERT INTO public.role_permissions (role, permission) VALUES
            ('admin', 'rate_cards.view'),
            ('admin', 'rate_cards.manage')
        ON CONFLICT (role, permission) DO NOTHING;
    END IF;
END $$;

-- Also ensure member role has at least view permission for rate cards
INSERT INTO public.role_permissions (role, permission) VALUES
    ('member', 'rate_cards.view')
ON CONFLICT (role, permission) DO NOTHING;