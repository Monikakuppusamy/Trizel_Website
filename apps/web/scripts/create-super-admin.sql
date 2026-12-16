-- Script to create super admin user
-- Run this in Supabase SQL Editor or via psql after the user has registered

-- Replace 'super-admin@trizel.ai' with the actual email if different
SELECT public.create_super_admin_user('super-admin@trizel.ai');

-- Verify the user has been assigned the super-admin role
SELECT 
    email, 
    raw_app_meta_data->>'role' as role
FROM auth.users 
WHERE email = 'super-admin@trizel.ai'; 