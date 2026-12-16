-- =====================================================
-- RUN LSP PROFILE MIGRATIONS
-- Run this in your Supabase SQL editor to apply changes
-- =====================================================

-- 1. First run the LSP profiles table migration
-- Copy contents from: /apps/web/supabase/migrations/20250112000000_lsp_profiles.sql

-- 2. Then run the encryption migration
-- Copy contents from: /apps/web/supabase/migrations/20250112001000_add_lsp_profile_encryption.sql

-- 3. Verify the setup
SELECT 
  a.id as account_id,
  a.name as account_name,
  a.account_type,
  p.id as profile_id,
  p.profile_complete,
  p.onboarding_step
FROM public.accounts a
LEFT JOIN public.lsp_profiles p ON a.id = p.account_id
WHERE a.account_type = 'lsp' 
  AND a.is_personal_account = false;

-- 4. Test the encryption function (optional)
-- SELECT public.encrypt_banking_details(
--   '{"bank_name": "Test Bank", "account_number": "123456"}'::jsonb,
--   'your-account-uuid-here'::uuid
-- );