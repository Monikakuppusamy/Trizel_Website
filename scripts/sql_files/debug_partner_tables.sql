-- Debug Partner Tables and Views
-- Run these queries in your Supabase SQL editor to verify the migration

-- 1. Check if partner_relationships table exists
SELECT 
    table_name,
    table_type
FROM information_schema.tables 
WHERE table_schema = 'public' 
    AND table_name LIKE '%partner%'
ORDER BY table_name;

-- 2. Check if partner_invitations table exists
SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' 
    AND table_name = 'partner_invitations'
ORDER BY ordinal_position;

-- 3. Check if lsp_partners_view exists
SELECT 
    table_name,
    view_definition
FROM information_schema.views
WHERE table_schema = 'public' 
    AND table_name = 'lsp_partners_view';

-- 4. Check partner_relationships table structure
SELECT 
    column_name,
    data_type,
    is_nullable
FROM information_schema.columns
WHERE table_schema = 'public' 
    AND table_name = 'partner_relationships'
ORDER BY ordinal_position;

-- 5. Verify if old subcontractor tables still exist
SELECT 
    table_name
FROM information_schema.tables 
WHERE table_schema = 'public' 
    AND table_name LIKE '%subcontractor%'
ORDER BY table_name;

-- 6. Check for partner-related functions
SELECT 
    routine_name,
    routine_type
FROM information_schema.routines
WHERE routine_schema = 'public' 
    AND routine_name LIKE '%partner%'
ORDER BY routine_name;

-- 7. Check RLS policies on partner tables
SELECT 
    schemaname,
    tablename,
    policyname,
    permissive,
    roles,
    cmd
FROM pg_policies
WHERE schemaname = 'public' 
    AND tablename IN ('partner_relationships', 'partner_invitations')
ORDER BY tablename, policyname;

-- 8. Quick data check - see if there's any data
SELECT 'partner_relationships' as table_name, COUNT(*) as row_count 
FROM public.partner_relationships
UNION ALL
SELECT 'partner_invitations', COUNT(*) 
FROM public.partner_invitations;

-- 9. Check if the view definition is correct (if view exists)
SELECT 
    definition 
FROM pg_views 
WHERE schemaname = 'public' 
    AND viewname = 'lsp_partners_view';

-- 10. Check if partner_rate_notifications table exists
SELECT 
    column_name,
    data_type
FROM information_schema.columns
WHERE table_schema = 'public' 
    AND table_name = 'partner_rate_notifications'
ORDER BY ordinal_position;