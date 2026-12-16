-- Remove the overly broad permissions we granted to public role
-- This restores security by ensuring unauthenticated users can't directly access the database

-- Revoke schema access
REVOKE USAGE ON SCHEMA public FROM public;

-- Revoke all table permissions
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM public;

-- Revoke all function permissions
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM public;

-- Revoke all sequence permissions
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM public;

-- Remove the public RLS policies we created
DROP POLICY IF EXISTS "Anyone can view approval request with valid magic token" ON public.invoice_approval_requests;
DROP POLICY IF EXISTS "Anyone can respond to approval request with valid magic token" ON public.invoice_approval_requests;

-- The approval system now works through:
-- 1. Next.js page using admin client to display the approval form
-- 2. API route using admin client to process the approval
-- 3. No direct database access for unauthenticated users
-- 4. Magic token serves as the authentication mechanism at the application layer