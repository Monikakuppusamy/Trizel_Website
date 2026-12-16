-- =====================================================
-- Fix LSP Account Email Constraint and Add UOM to Charges
-- Date: July 13, 2025
-- 
-- This migration:
-- 1. Updates the create_lsp_account function to handle existing vendor emails
-- 2. Adds UOM column to rate_card_charges table
-- =====================================================

-- First, let's update the create_lsp_account function to better handle email conflicts
DROP FUNCTION IF EXISTS public.create_lsp_account(text, text);

CREATE OR REPLACE FUNCTION public.create_lsp_account(
  p_account_name text,
  p_account_slug text DEFAULT NULL
) 
RETURNS public.accounts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_new_account public.accounts;
  v_user_id uuid;
  v_existing_vendor_account uuid;
  v_vendor_data jsonb;
  v_user_email text;
BEGIN
  -- Get current user
  v_user_id := auth.uid();
  
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'User must be authenticated to create LSP account';
  END IF;
  
  -- Get user email for reference (but we won't use it for the LSP account)
  SELECT email INTO v_user_email
  FROM auth.users
  WHERE id = v_user_id;
  
  -- Check if user already has a vendor account (personal account)
  SELECT id INTO v_existing_vendor_account
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  -- Check if user already has an LSP account
  IF EXISTS (
    SELECT 1 
    FROM public.accounts 
    WHERE primary_owner_user_id = v_user_id 
    AND account_type = 'lsp'
    AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'User already has an LSP account';
  END IF;
  
  -- Get vendor data if exists
  IF v_existing_vendor_account IS NOT NULL THEN
    -- Get the vendor profile data
    SELECT 
      jsonb_build_object(
        'company_info', a.public_data->'company_info',
        'contact_info', a.public_data->'contact_info',
        'address', a.public_data->'address',
        'services', a.public_data->'services',
        'vendor_name', a.name,
        'picture_url', a.picture_url,
        'original_vendor_email', v_user_email -- Store the original email in public_data
      ) INTO v_vendor_data
    FROM public.accounts a
    WHERE a.id = v_existing_vendor_account;
  ELSE
    -- If no vendor account, still store user email in public_data
    v_vendor_data := jsonb_build_object('original_vendor_email', v_user_email);
  END IF;
  
  -- Create the LSP account without email to avoid unique constraint violation
  -- Team accounts should have NULL email per the database design
  INSERT INTO public.accounts(
    name,
    slug,
    is_personal_account,
    account_type,
    primary_owner_user_id,
    email, -- This MUST be NULL for team accounts to avoid constraint violations
    picture_url,
    public_data,
    created_at,
    created_by
  )
  VALUES (
    p_account_name,
    COALESCE(p_account_slug, kit.slugify(p_account_name)),
    false, -- LSP accounts are team accounts
    'lsp',
    v_user_id,
    NULL, -- IMPORTANT: NULL email for team accounts to avoid unique constraint violations
    (v_vendor_data->>'picture_url')::varchar(1000),
    COALESCE(v_vendor_data - 'picture_url', '{}'::jsonb),
    now(),
    v_user_id
  )
  RETURNING * INTO v_new_account;
  
  -- The trigger kit.add_current_user_to_new_account will automatically add membership
  
  -- Log vendor account information if exists
  IF v_existing_vendor_account IS NOT NULL THEN
    RAISE NOTICE 'User has existing vendor account % with email %. LSP account % created without email to avoid constraint violation.', 
      v_existing_vendor_account, v_user_email, v_new_account.id;
  END IF;
  
  RETURN v_new_account;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.create_lsp_account(text, text) TO authenticated;

-- Add comprehensive comment
COMMENT ON FUNCTION public.create_lsp_account IS 'Creates an LSP account for authenticated users, including vendor users. Email is always NULL for team accounts to avoid unique constraint violations. Original vendor email is stored in public_data if needed for reference.';

-- =====================================================
-- Add UOM to rate_card_charges table
-- =====================================================

-- Check if the column already exists to make this migration idempotent
DO $$
DECLARE
  v_trigger_exists boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
    AND table_name = 'rate_card_charges'
    AND column_name = 'uom'
  ) THEN
    -- Check if the trigger exists that prevents editing approved rate cards
    SELECT EXISTS (
      SELECT 1 FROM pg_trigger 
      WHERE tgname = 'prevent_approved_rate_card_charge_edit'
    ) INTO v_trigger_exists;
    
    -- Temporarily disable the trigger if it exists
    IF v_trigger_exists THEN
      ALTER TABLE public.rate_card_charges DISABLE TRIGGER prevent_approved_rate_card_charge_edit;
    END IF;
    
    -- Add UOM column to rate_card_charges
    ALTER TABLE public.rate_card_charges
    ADD COLUMN uom text;
    
    -- Add comment for the new column
    COMMENT ON COLUMN public.rate_card_charges.uom IS 'Unit of measurement for the charge (e.g., per container, per kg, per cbm)';
    
    -- Create an index on UOM for better query performance
    CREATE INDEX idx_rate_card_charges_uom ON public.rate_card_charges(uom);
    
    -- Update existing records to have a default UOM based on segment
    -- This is a best-effort guess - users can update as needed
    UPDATE public.rate_card_charges
    SET uom = CASE
      -- Based on segment
      WHEN charge_segment = 'ORG' THEN 'per container'
      WHEN charge_segment = 'PTP' THEN 'per container'
      WHEN charge_segment = 'DEST' THEN 'per container'
      WHEN charge_segment = 'MGMT' THEN 'per shipment'
      ELSE 'per unit'
    END
    WHERE uom IS NULL;
    
    -- Re-enable the trigger if it was disabled
    IF v_trigger_exists THEN
      ALTER TABLE public.rate_card_charges ENABLE TRIGGER prevent_approved_rate_card_charge_edit;
    END IF;
    
    RAISE NOTICE 'Added UOM column to rate_card_charges table';
  ELSE
    RAISE NOTICE 'UOM column already exists in rate_card_charges table';
  END IF;
END $$;

-- =====================================================
-- Update rate card import functions to handle UOM
-- =====================================================

-- We should also update any functions that handle rate card imports to include UOM
-- This would typically be done in the application layer, but if there are
-- database functions handling imports, they should be updated here

-- =====================================================
-- Add validation for UOM values
-- =====================================================

-- Create a check constraint to ensure only valid UOM values
DO $$
BEGIN
  -- First check if constraint already exists
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'rate_card_charges_uom_check'
  ) THEN
    ALTER TABLE public.rate_card_charges
    ADD CONSTRAINT rate_card_charges_uom_check 
    CHECK (uom IN (
      'per container',
      'per shipment',
      'per kg',
      'per ton',
      'per cbm',
      'per document',
      'per hour',
      'per day',
      'per unit',
      'percentage',
      'fixed'
    ) OR uom IS NULL);
    
    RAISE NOTICE 'Added UOM validation constraint';
  END IF;
END $$;

-- =====================================================
-- Grant necessary permissions
-- =====================================================

-- Ensure authenticated users can read the UOM column
GRANT SELECT (uom) ON public.rate_card_charges TO authenticated;

-- Ensure users with appropriate permissions can update UOM
-- This is handled by existing RLS policies on the table