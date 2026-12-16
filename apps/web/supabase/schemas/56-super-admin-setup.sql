/*
 * -------------------------------------------------------
 * Section: Super Admin Setup
 * Set up super admin user and fix team creation functionality
 * -------------------------------------------------------
 */

-- Function to create super admin user
CREATE OR REPLACE FUNCTION public.create_super_admin_user(admin_email text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    admin_user_id uuid;
BEGIN
    -- Check if user already exists in auth.users
    SELECT id INTO admin_user_id 
    FROM auth.users 
    WHERE email = admin_email;
    
    IF admin_user_id IS NULL THEN
        RAISE EXCEPTION 'User with email % not found. Please register first.', admin_email;
    END IF;
    
    -- Update user's app_metadata to include super-admin role
    UPDATE auth.users 
    SET raw_app_meta_data = COALESCE(raw_app_meta_data, '{}'::jsonb) || '{"role": "super-admin"}'::jsonb
    WHERE id = admin_user_id;
    
    RAISE NOTICE 'Super admin role assigned to user %', admin_email;
END;
$$;

-- Grant execute permission to service_role (for admin operations)
GRANT EXECUTE ON FUNCTION public.create_super_admin_user(text) TO service_role;

-- Function to check if current user can create teams (simplified version)
CREATE OR REPLACE FUNCTION public.can_create_team_accounts()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    -- For now, allow team creation if user is authenticated
    -- This can be enhanced later with more complex logic
    RETURN auth.uid() IS NOT NULL;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.can_create_team_accounts() TO authenticated;

-- Create a simplified team creation function that doesn't require superadmin
CREATE OR REPLACE FUNCTION public.create_team_account_simple(account_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    new_account_id uuid;
    current_user_id uuid;
BEGIN
    -- Get current user
    current_user_id := auth.uid();
    
    IF current_user_id IS NULL THEN
        RAISE EXCEPTION 'User must be authenticated';
    END IF;
    
    -- Create the team account
    INSERT INTO public.accounts (
        name,
        slug,
        is_personal_account,
        primary_owner_user_id,
        created_by,
        updated_by
    ) VALUES (
        account_name,
        lower(replace(account_name, ' ', '-')),
        false,
        current_user_id,
        current_user_id,
        current_user_id
    ) RETURNING id INTO new_account_id;
    
    -- Add the creator as owner
    INSERT INTO public.accounts_memberships (
        account_id,
        user_id,
        account_role,
        created_by,
        updated_by
    ) VALUES (
        new_account_id,
        current_user_id,
        'owner',
        current_user_id,
        current_user_id
    );
    
    RETURN new_account_id;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_team_account_simple(text) TO authenticated;

-- Create super admin user for the specified email
-- This will be executed when the migration runs
DO $$
BEGIN
    -- Only create if the user exists in auth.users
    IF EXISTS (SELECT 1 FROM auth.users WHERE email = 'super-admin@trizel.ai') THEN
        PERFORM public.create_super_admin_user('super-admin@trizel.ai');
        RAISE NOTICE 'Super admin setup completed for super-admin@trizel.ai';
    ELSE
        RAISE NOTICE 'User super-admin@trizel.ai not found. Please register this user first, then run: SELECT public.create_super_admin_user(''super-admin@trizel.ai'');';
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Could not set up super admin automatically. After registering super-admin@trizel.ai, run: SELECT public.create_super_admin_user(''super-admin@trizel.ai'');';
END;
$$; 