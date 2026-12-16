-- Drop the existing trigger function
DROP FUNCTION IF EXISTS kit.add_current_user_to_new_account() CASCADE;

-- Create an improved trigger function that always adds the primary owner
CREATE OR REPLACE FUNCTION kit.add_current_user_to_new_account() 
RETURNS trigger 
LANGUAGE plpgsql 
SECURITY DEFINER
SET search_path = '' 
AS $$
BEGIN
    -- For team accounts, always add the primary owner as a member
    -- This ensures membership is created even when account is created by admin
    IF NEW.is_personal_account = false AND NEW.primary_owner_user_id IS NOT NULL THEN
        INSERT INTO public.accounts_memberships(
            account_id,
            user_id,
            account_role,
            created_at,
            updated_at
        )
        VALUES(
            NEW.id,
            NEW.primary_owner_user_id,  -- Use primary_owner_user_id instead of auth.uid()
            public.get_upper_system_role(),
            NOW(),
            NOW()
        )
        ON CONFLICT (user_id, account_id) DO NOTHING;  -- Prevent duplicate memberships
    END IF;

    RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER add_current_user_to_new_account
AFTER INSERT ON public.accounts 
FOR EACH ROW
WHEN (NEW.is_personal_account = false)
EXECUTE FUNCTION kit.add_current_user_to_new_account();

-- Fix any existing team accounts without memberships
INSERT INTO public.accounts_memberships (account_id, user_id, account_role, created_at, updated_at)
SELECT 
    a.id,
    a.primary_owner_user_id,
    public.get_upper_system_role(),
    COALESCE(a.created_at, NOW()),
    NOW()
FROM public.accounts a
LEFT JOIN public.accounts_memberships am ON a.id = am.account_id AND am.user_id = a.primary_owner_user_id
WHERE a.is_personal_account = false
AND a.primary_owner_user_id IS NOT NULL
AND am.account_id IS NULL
ON CONFLICT (user_id, account_id) DO NOTHING;

-- Verify the fix
SELECT 
    'Fixed memberships for' as status,
    COUNT(*) as accounts_fixed
FROM public.accounts a
LEFT JOIN public.accounts_memberships am ON a.id = am.account_id AND am.user_id = a.primary_owner_user_id
WHERE a.is_personal_account = false
AND a.primary_owner_user_id IS NOT NULL
AND am.account_id IS NULL;