-- =====================================================
-- TEST: Admin Account Creation Function
-- =====================================================

-- Start a transaction so we can rollback after testing
BEGIN;

-- Create a test superadmin user
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES (
  '11111111-1111-1111-1111-111111111111'::uuid,
  'test-admin@trizel.com',
  jsonb_build_object(
    'is_super_admin', true,
    'name', 'Test Admin'
  )
);

-- Set the current user as the test admin
SELECT set_config('request.jwt.claims', 
  json_build_object(
    'sub', '11111111-1111-1111-1111-111111111111',
    'email', 'test-admin@trizel.com',
    'role', 'authenticated'
  )::text, true);

-- Test 1: Create LSP Account
DO $$
DECLARE
  v_result jsonb;
BEGIN
  RAISE NOTICE 'Test 1: Creating LSP account...';
  
  v_result := public.create_account_for_business(
    'Test Logistics Company',
    'lsp',
    'lsp-contact@example.com',
    'John Doe'
  );
  
  -- Verify the result
  IF v_result->>'account_id' IS NULL THEN
    RAISE EXCEPTION 'Test 1 Failed: No account ID returned';
  END IF;
  
  IF v_result->>'account_type' != 'lsp' THEN
    RAISE EXCEPTION 'Test 1 Failed: Wrong account type';
  END IF;
  
  IF v_result->>'invitation_token' IS NULL THEN
    RAISE EXCEPTION 'Test 1 Failed: No invitation token generated';
  END IF;
  
  RAISE NOTICE 'Test 1 Passed: LSP account created successfully';
  RAISE NOTICE 'Account ID: %', v_result->>'account_id';
  RAISE NOTICE 'Account Slug: %', v_result->>'account_slug';
  RAISE NOTICE 'Invitation URL: %', v_result->>'invitation_url';
END $$;

-- Test 2: Create Shipper Account
DO $$
DECLARE
  v_result jsonb;
BEGIN
  RAISE NOTICE 'Test 2: Creating Shipper account...';
  
  v_result := public.create_account_for_business(
    'Test Manufacturing Co',
    'shipper',
    'shipper-contact@example.com',
    'Jane Smith'
  );
  
  -- Verify the result
  IF v_result->>'account_id' IS NULL THEN
    RAISE EXCEPTION 'Test 2 Failed: No account ID returned';
  END IF;
  
  IF v_result->>'account_type' != 'shipper' THEN
    RAISE EXCEPTION 'Test 2 Failed: Wrong account type';
  END IF;
  
  RAISE NOTICE 'Test 2 Passed: Shipper account created successfully';
END $$;

-- Test 3: Try with non-admin user (should fail)
DO $$
DECLARE
  v_result jsonb;
BEGIN
  RAISE NOTICE 'Test 3: Testing non-admin access...';
  
  -- Create a regular user
  INSERT INTO auth.users (id, email)
  VALUES (
    '22222222-2222-2222-2222-222222222222'::uuid,
    'regular-user@example.com'
  );
  
  -- Set as current user
  PERFORM set_config('request.jwt.claims', 
    json_build_object(
      'sub', '22222222-2222-2222-2222-222222222222',
      'email', 'regular-user@example.com',
      'role', 'authenticated'
    )::text, true);
  
  -- This should fail
  BEGIN
    v_result := public.create_account_for_business(
      'Should Fail',
      'shipper',
      'fail@example.com',
      NULL
    );
    RAISE EXCEPTION 'Test 3 Failed: Non-admin was able to create account';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%Only superadmin can create accounts for businesses%' THEN
        RAISE NOTICE 'Test 3 Passed: Non-admin correctly rejected';
      ELSE
        RAISE EXCEPTION 'Test 3 Failed with unexpected error: %', SQLERRM;
      END IF;
  END;
END $$;

-- Test 4: Invalid account type (should fail)
DO $$
DECLARE
  v_result jsonb;
BEGIN
  RAISE NOTICE 'Test 4: Testing invalid account type...';
  
  -- Set back to admin
  PERFORM set_config('request.jwt.claims', 
    json_build_object(
      'sub', '11111111-1111-1111-1111-111111111111',
      'email', 'test-admin@trizel.com',
      'role', 'authenticated'
    )::text, true);
  
  BEGIN
    v_result := public.create_account_for_business(
      'Invalid Type Test',
      'invalid_type',
      'invalid@example.com',
      NULL
    );
    RAISE EXCEPTION 'Test 4 Failed: Invalid account type was accepted';
  EXCEPTION
    WHEN OTHERS THEN
      IF SQLERRM LIKE '%Invalid account type%' THEN
        RAISE NOTICE 'Test 4 Passed: Invalid account type correctly rejected';
      ELSE
        RAISE EXCEPTION 'Test 4 Failed with unexpected error: %', SQLERRM;
      END IF;
  END;
END $$;

-- Test 5: Verify invitation was created
DO $$
DECLARE
  v_invitation_count integer;
BEGIN
  RAISE NOTICE 'Test 5: Verifying invitations...';
  
  SELECT COUNT(*) INTO v_invitation_count
  FROM public.invitations
  WHERE invitation_type = 'account_owner'
  AND email IN ('lsp-contact@example.com', 'shipper-contact@example.com');
  
  IF v_invitation_count = 2 THEN
    RAISE NOTICE 'Test 5 Passed: Found % invitations', v_invitation_count;
  ELSE
    RAISE EXCEPTION 'Test 5 Failed: Expected 2 invitations, found %', v_invitation_count;
  END IF;
END $$;

-- Test 6: Verify admin is temporary owner but not a member
DO $$
DECLARE
  v_owner_count integer;
  v_member_count integer;
BEGIN
  RAISE NOTICE 'Test 6: Verifying ownership and membership...';
  
  -- Check that admin is set as primary owner
  SELECT COUNT(*) INTO v_owner_count
  FROM public.accounts
  WHERE primary_owner_user_id = '11111111-1111-1111-1111-111111111111'::uuid
  AND is_personal_account = false
  AND email IN ('lsp-contact@example.com', 'shipper-contact@example.com');
  
  -- Check that admin is NOT in memberships
  SELECT COUNT(*) INTO v_member_count
  FROM public.accounts_memberships am
  JOIN public.accounts a ON a.id = am.account_id
  WHERE am.user_id = '11111111-1111-1111-1111-111111111111'::uuid
  AND a.is_personal_account = false
  AND a.email IN ('lsp-contact@example.com', 'shipper-contact@example.com');
  
  IF v_owner_count = 2 AND v_member_count = 0 THEN
    RAISE NOTICE 'Test 6 Passed: Admin is temporary owner but not a member';
  ELSE
    RAISE EXCEPTION 'Test 6 Failed: Owner count = %, Member count = %', v_owner_count, v_member_count;
  END IF;
END $$;

RAISE NOTICE '';
RAISE NOTICE '============================================';
RAISE NOTICE 'All tests completed successfully!';
RAISE NOTICE '============================================';

-- Rollback to clean up test data
ROLLBACK;