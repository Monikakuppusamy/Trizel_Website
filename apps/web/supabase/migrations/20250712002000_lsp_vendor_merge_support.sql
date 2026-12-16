-- =====================================================
-- LSP VENDOR MERGE SUPPORT
-- Handle cases where LSP was previously a vendor
-- =====================================================

-- First add vendor_account_id column to rate_cards if it doesn't exist
-- This tracks which account owns the rate card
ALTER TABLE public.rate_cards 
ADD COLUMN IF NOT EXISTS vendor_account_id uuid REFERENCES public.accounts(id);

-- Update existing rate cards to set vendor_account_id based on vendor_relationship
UPDATE public.rate_cards rc
SET vendor_account_id = vr.vendor_account_id
FROM public.vendor_relationships vr
WHERE rc.vendor_relationship_id = vr.id
AND rc.vendor_account_id IS NULL;

-- Function to merge vendor rate cards to LSP account
CREATE OR REPLACE FUNCTION public.merge_vendor_rate_cards_to_lsp(
  p_vendor_account_id uuid,
  p_lsp_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_merged_count integer := 0;
  v_vendor_relationships jsonb := '[]'::jsonb;
  v_rate_cards_from_relationships integer := 0;
BEGIN
  -- Check if both accounts exist
  IF NOT EXISTS (SELECT 1 FROM public.accounts WHERE id = p_vendor_account_id) THEN
    RAISE EXCEPTION 'Vendor account not found';
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM public.accounts WHERE id = p_lsp_account_id AND account_type = 'lsp') THEN
    RAISE EXCEPTION 'LSP account not found or not an LSP type';
  END IF;
  
  -- Check permission - user must be owner of both accounts
  IF NOT public.is_account_owner(p_vendor_account_id) OR NOT public.is_account_owner(p_lsp_account_id) THEN
    RAISE EXCEPTION 'You must be the owner of both accounts to merge';
  END IF;
  
  -- Get all vendor relationships for this vendor account
  SELECT jsonb_agg(jsonb_build_object(
    'shipper_id', shipper_account_id,
    'shipper_name', s.name,
    'vendor_code', vendor_code
  ))
  INTO v_vendor_relationships
  FROM public.vendor_relationships vr
  JOIN public.accounts s ON s.id = vr.shipper_account_id
  WHERE vr.vendor_account_id = p_vendor_account_id;
  
  -- Update rate cards that have vendor_account_id
  UPDATE public.rate_cards
  SET 
    vendor_account_id = p_lsp_account_id,
    last_modified = now(),
    updated_by = auth.uid()
  WHERE vendor_account_id = p_vendor_account_id;
  
  GET DIAGNOSTICS v_merged_count = ROW_COUNT;
  
  -- Also update rate cards linked through vendor relationships
  UPDATE public.rate_cards rc
  SET 
    vendor_account_id = p_lsp_account_id,
    last_modified = now(),
    updated_by = auth.uid()
  FROM public.vendor_relationships vr
  WHERE rc.vendor_relationship_id = vr.id
  AND vr.vendor_account_id = p_vendor_account_id;
  
  GET DIAGNOSTICS v_rate_cards_from_relationships = ROW_COUNT;
  v_merged_count := v_merged_count + v_rate_cards_from_relationships;
  
  -- Update vendor relationships to point to LSP account
  UPDATE public.vendor_relationships
  SET 
    vendor_account_id = p_lsp_account_id,
    updated_at = now()
  WHERE vendor_account_id = p_vendor_account_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'merged_rate_cards', v_merged_count,
    'vendor_relationships', v_vendor_relationships
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.merge_vendor_rate_cards_to_lsp(uuid, uuid) TO authenticated;

-- Function to check if an account has vendor relationships
CREATE OR REPLACE FUNCTION public.check_vendor_relationships(
  p_account_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'is_vendor', EXISTS (
      SELECT 1 
      FROM public.vendor_relationships 
      WHERE vendor_account_id = p_account_id
    ),
    'vendor_relationships', COALESCE(
      jsonb_agg(jsonb_build_object(
        'relationship_id', vr.id,
        'shipper_id', vr.shipper_account_id,
        'shipper_name', s.name,
        'vendor_code', vr.vendor_code,
        'status', vr.vendor_status
      )),
      '[]'::jsonb
    ),
    'rate_card_count', (
      SELECT COUNT(*)
      FROM public.rate_cards
      WHERE vendor_account_id = p_account_id
    )
  )
  INTO v_result
  FROM public.vendor_relationships vr
  LEFT JOIN public.accounts s ON s.id = vr.shipper_account_id
  WHERE vr.vendor_account_id = p_account_id;
  
  -- If no vendor relationships found, return empty result
  IF v_result IS NULL THEN
    v_result := jsonb_build_object(
      'is_vendor', false,
      'vendor_relationships', '[]'::jsonb,
      'rate_card_count', 0
    );
  END IF;
  
  RETURN v_result;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.check_vendor_relationships(uuid) TO authenticated;

-- Add index for better performance (now that column exists)
CREATE INDEX IF NOT EXISTS idx_rate_cards_vendor_account_id 
ON public.rate_cards(vendor_account_id);

-- Add comment
COMMENT ON FUNCTION public.merge_vendor_rate_cards_to_lsp IS 'Merges rate cards from a vendor account to an LSP account when the same entity has both account types';
COMMENT ON FUNCTION public.check_vendor_relationships IS 'Checks if an account has vendor relationships and returns details';