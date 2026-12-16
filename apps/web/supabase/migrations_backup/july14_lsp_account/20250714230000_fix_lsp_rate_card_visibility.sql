-- =====================================================
-- Fix LSP Rate Card Visibility After Account Creation
-- Date: July 14, 2025
-- 
-- This migration ensures rate cards are visible in LSP account
-- after vendor converts to LSP
-- =====================================================

-- Update the trigger to also transfer rate cards when LSP account is created
CREATE OR REPLACE FUNCTION public.update_vendor_relationships_to_lsp()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_vendor_account_id uuid;
  v_update_count integer;
  v_rate_card_count integer;
BEGIN
  -- Only process LSP accounts
  IF NEW.account_type != 'lsp' OR NEW.is_personal_account = true THEN
    RETURN NEW;
  END IF;
  
  -- Get the user ID who created this LSP account
  v_user_id := NEW.primary_owner_user_id;
  
  -- Find their personal vendor account
  SELECT id INTO v_vendor_account_id
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  -- If they have a vendor account, update all vendor relationships
  IF v_vendor_account_id IS NOT NULL THEN
    -- Update vendor relationships
    UPDATE public.vendor_relationships
    SET 
      vendor_account_id = NEW.id,
      updated_at = now(),
      updated_by = v_user_id
    WHERE vendor_account_id = v_vendor_account_id
    RETURNING count(*) INTO v_update_count;
    
    IF v_update_count > 0 THEN
      RAISE NOTICE 'Updated % vendor relationships from vendor account % to LSP account %', 
        v_update_count, v_vendor_account_id, NEW.id;
    END IF;
    
    -- Also update rate cards to be owned by the LSP account
    UPDATE public.rate_cards
    SET 
      vendor_account_id = NEW.id,
      last_modified = now(),
      updated_by = v_user_id
    WHERE vendor_account_id = v_vendor_account_id;
    
    GET DIAGNOSTICS v_rate_card_count = ROW_COUNT;
    
    -- Also update rate cards linked through vendor relationships
    UPDATE public.rate_cards rc
    SET 
      vendor_account_id = NEW.id,
      last_modified = now(),
      updated_by = v_user_id
    FROM public.vendor_relationships vr
    WHERE rc.vendor_relationship_id = vr.id
    AND vr.vendor_account_id = NEW.id  -- Use NEW.id since relationships were already updated
    AND rc.vendor_account_id IS NULL;  -- Only update if not already set
    
    IF v_rate_card_count > 0 THEN
      RAISE NOTICE 'Transferred % rate cards to LSP account %', v_rate_card_count, NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Fix for existing LSP accounts that were already created
CREATE OR REPLACE FUNCTION public.fix_lsp_rate_card_visibility()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_vendor_account_id uuid;
  v_lsp_account_id uuid;
  v_update_count integer := 0;
  v_rate_card_count integer := 0;
BEGIN
  -- Get current user
  v_user_id := auth.uid();
  
  -- Find user's personal vendor account
  SELECT id INTO v_vendor_account_id
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND is_personal_account = true
  LIMIT 1;
  
  -- Find user's LSP account
  SELECT id INTO v_lsp_account_id
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND account_type = 'lsp'
  AND is_personal_account = false
  LIMIT 1;
  
  IF v_vendor_account_id IS NULL OR v_lsp_account_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'No vendor or LSP account found for current user'
    );
  END IF;
  
  -- Update rate cards that have vendor_account_id
  UPDATE public.rate_cards
  SET 
    vendor_account_id = v_lsp_account_id,
    last_modified = now(),
    updated_by = v_user_id
  WHERE vendor_account_id = v_vendor_account_id;
  
  GET DIAGNOSTICS v_rate_card_count = ROW_COUNT;
  
  -- Also update rate cards linked through vendor relationships
  UPDATE public.rate_cards rc
  SET 
    vendor_account_id = v_lsp_account_id,
    last_modified = now(),
    updated_by = v_user_id
  FROM public.vendor_relationships vr
  WHERE rc.vendor_relationship_id = vr.id
  AND vr.vendor_account_id = v_lsp_account_id
  AND (rc.vendor_account_id IS NULL OR rc.vendor_account_id = v_vendor_account_id);
  
  GET DIAGNOSTICS v_update_count = ROW_COUNT;
  v_rate_card_count := v_rate_card_count + v_update_count;
  
  RETURN jsonb_build_object(
    'success', true,
    'rate_cards_transferred', v_rate_card_count,
    'vendor_account_id', v_vendor_account_id,
    'lsp_account_id', v_lsp_account_id
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.fix_lsp_rate_card_visibility() TO authenticated;

-- Add helpful comments
COMMENT ON FUNCTION public.fix_lsp_rate_card_visibility IS 
'Manually fix rate card visibility for users who already created LSP accounts. Transfers rate cards from vendor account to LSP account.';

-- Run the fix for any existing LSP accounts that need it
-- This is safe to run multiple times
DO $$
DECLARE
  v_lsp_accounts CURSOR FOR
    SELECT DISTINCT a.id as lsp_id, a.primary_owner_user_id, va.id as vendor_id
    FROM public.accounts a
    JOIN public.accounts va ON va.primary_owner_user_id = a.primary_owner_user_id
    WHERE a.account_type = 'lsp'
    AND a.is_personal_account = false
    AND va.is_personal_account = true;
  
  v_record RECORD;
  v_count integer;
BEGIN
  FOR v_record IN v_lsp_accounts LOOP
    -- Update rate cards
    UPDATE public.rate_cards
    SET vendor_account_id = v_record.lsp_id
    WHERE vendor_account_id = v_record.vendor_id;
    
    GET DIAGNOSTICS v_count = ROW_COUNT;
    
    IF v_count > 0 THEN
      RAISE NOTICE 'Transferred % rate cards from vendor % to LSP %', 
        v_count, v_record.vendor_id, v_record.lsp_id;
    END IF;
  END LOOP;
END;
$$;