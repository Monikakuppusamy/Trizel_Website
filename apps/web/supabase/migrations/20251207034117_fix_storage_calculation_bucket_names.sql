-- =====================================================
-- Migration: Fix storage_gb Calculation Bucket Names
-- =====================================================
-- This migration updates the calculate_storage_usage() function
-- to reference the correct storage bucket names.
--
-- Problem: The function references incorrect bucket names:
--   - 'invoices', 'documents', 'rate_cards' (incorrect)
--
-- Solution: Update to use the actual bucket names:
--   - 'invoices' (correct - exists)
--   - 'account-documents' (correct name for 'documents')
--   - 'email-attachments' (additional bucket to track)
--   - 'account_image' (profile images - optional, usually small)
--
-- Note: The function also needs to handle different path patterns
-- for each bucket type:
--   - invoices: account_id/... (files organized by account)
--   - account-documents: shipper-applications/app_id/... or lsp-applications/app_id/...
--   - email-attachments: account_id/... (files organized by account)
-- =====================================================

-- Drop and recreate the function with correct bucket names
CREATE OR REPLACE FUNCTION public.calculate_storage_usage(
  p_account_id uuid
)
RETURNS decimal
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_storage_gb decimal;
  v_current_date date := CURRENT_DATE;
BEGIN
  -- Calculate total storage in GB from all relevant buckets
  -- The metadata->>'size' contains the file size in bytes
  --
  -- Bucket path patterns:
  -- - invoices: account_id/filename (direct account folder)
  -- - email-attachments: account_id/filename (direct account folder)
  -- - account-documents: Different structure - linked to applications, not directly to accounts
  --   Note: account-documents uses application IDs in paths, not account IDs
  --         So we only track invoices and email-attachments for direct account storage
  --
  SELECT
    COALESCE(SUM((metadata->>'size')::numeric) / 1024 / 1024 / 1024, 0)::decimal(10,4)
  INTO v_storage_gb
  FROM storage.objects
  WHERE (
    -- Invoice files stored under account_id folder
    (bucket_id = 'invoices' AND name LIKE p_account_id::text || '/%')
    OR
    -- Email attachment files stored under account_id folder
    (bucket_id = 'email-attachments' AND name LIKE p_account_id::text || '/%')
    OR
    -- Account profile images (small but included for completeness)
    (bucket_id = 'account_image' AND name LIKE p_account_id::text || '%')
  );

  -- Update usage tracking with the calculated storage
  INSERT INTO usage_tracking (
    account_id,
    metric_type,
    quantity,
    unit,
    period_start,
    period_end,
    metadata
  ) VALUES (
    p_account_id,
    'storage_gb',
    v_storage_gb,
    'GB',
    v_current_date,
    v_current_date,
    jsonb_build_object(
      'calculated_at', NOW(),
      'buckets_checked', ARRAY['invoices', 'email-attachments', 'account_image']
    )
  )
  ON CONFLICT (account_id, metric_type, period_start, period_end)
  DO UPDATE SET
    quantity = EXCLUDED.quantity,
    metadata = usage_tracking.metadata || EXCLUDED.metadata,
    updated_at = now();

  RETURN v_storage_gb;
END;
$$;

-- Add helpful comment
COMMENT ON FUNCTION public.calculate_storage_usage IS
  'Calculate and update storage usage for an account. Checks invoices, email-attachments, and account_image buckets. Called by schedule_process_usage_events() scheduled job.';

-- Grant execute permissions (keeping same as original)
GRANT EXECUTE ON FUNCTION public.calculate_storage_usage(uuid) TO service_role;

-- Recalculate storage for all active accounts to fix any incorrect values
DO $$
DECLARE
  v_account RECORD;
  v_storage_gb decimal;
  v_updated_count INTEGER := 0;
BEGIN
  RAISE NOTICE 'Recalculating storage usage for all non-personal accounts...';

  -- For each non-personal account created in the last 90 days
  -- (same filter as schedule_process_usage_events uses)
  FOR v_account IN
    SELECT id, name
    FROM accounts
    WHERE created_at > CURRENT_DATE - interval '90 days'
      AND is_personal_account = false
    ORDER BY created_at
  LOOP
    -- Calculate storage for this account
    v_storage_gb := calculate_storage_usage(v_account.id);
    v_updated_count := v_updated_count + 1;

    IF v_storage_gb > 0 THEN
      RAISE NOTICE 'Account %: %.4f GB', v_account.name, v_storage_gb;
    END IF;
  END LOOP;

  RAISE NOTICE 'Storage recalculation complete: % accounts processed', v_updated_count;
END $$;
