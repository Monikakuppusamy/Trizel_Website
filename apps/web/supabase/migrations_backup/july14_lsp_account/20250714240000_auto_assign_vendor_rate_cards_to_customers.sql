-- =====================================================
-- Auto-assign vendor rate cards to original customers
-- Date: July 14, 2025
-- 
-- When vendor converts to LSP, automatically create
-- customer assignments for their existing rate cards
-- =====================================================

-- Update the vendor-to-LSP conversion trigger to include auto-assignment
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
  v_assignment_count integer;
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
    
    -- Update rate cards to be owned by the LSP account
    UPDATE public.rate_cards
    SET 
      vendor_account_id = NEW.id,
      last_modified = now(),
      updated_by = v_user_id
    WHERE vendor_account_id = v_vendor_account_id;
    
    GET DIAGNOSTICS v_rate_card_count = ROW_COUNT;
    
    -- Update rate cards linked through vendor relationships
    UPDATE public.rate_cards rc
    SET 
      vendor_account_id = NEW.id,
      last_modified = now(),
      updated_by = v_user_id
    FROM public.vendor_relationships vr
    WHERE rc.vendor_relationship_id = vr.id
    AND vr.vendor_account_id = NEW.id
    AND rc.vendor_account_id IS NULL;
    
    -- Auto-assign rate cards to their original customers (shippers)
    INSERT INTO public.rate_card_customer_assignments (
      rate_card_id,
      customer_account_id,
      lsp_account_id,
      assigned_by,
      notes
    )
    SELECT DISTINCT
      rc.id,
      rc.account_id, -- The shipper account that was linked via vendor relationship
      NEW.id, -- The new LSP account
      v_user_id,
      'Auto-assigned from vendor relationship during LSP conversion'
    FROM public.rate_cards rc
    WHERE rc.vendor_account_id = NEW.id
    AND rc.vendor_relationship_id IS NOT NULL
    AND rc.account_id IS NOT NULL
    ON CONFLICT (rate_card_id, customer_account_id) DO NOTHING;
    
    GET DIAGNOSTICS v_assignment_count = ROW_COUNT;
    
    IF v_assignment_count > 0 THEN
      RAISE NOTICE 'Created % customer assignments for LSP account %', v_assignment_count, NEW.id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Function to create assignments for existing LSP accounts
CREATE OR REPLACE FUNCTION public.create_customer_assignments_for_existing_lsp()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user_id uuid;
  v_lsp_account_id uuid;
  v_assignment_count integer := 0;
BEGIN
  -- Get current user
  v_user_id := auth.uid();
  
  -- Find user's LSP account
  SELECT id INTO v_lsp_account_id
  FROM public.accounts
  WHERE primary_owner_user_id = v_user_id
  AND account_type = 'lsp'
  AND is_personal_account = false
  LIMIT 1;
  
  IF v_lsp_account_id IS NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'No LSP account found for current user'
    );
  END IF;
  
  -- Create assignments for rate cards that came from vendor relationships
  INSERT INTO public.rate_card_customer_assignments (
    rate_card_id,
    customer_account_id,
    lsp_account_id,
    assigned_by,
    notes
  )
  SELECT DISTINCT
    rc.id,
    rc.account_id, -- The shipper account
    v_lsp_account_id,
    v_user_id,
    'Auto-assigned from vendor relationship'
  FROM public.rate_cards rc
  WHERE rc.vendor_account_id = v_lsp_account_id
  AND rc.vendor_relationship_id IS NOT NULL
  AND rc.account_id IS NOT NULL
  AND NOT EXISTS (
    -- Don't create duplicate assignments
    SELECT 1 
    FROM public.rate_card_customer_assignments rca
    WHERE rca.rate_card_id = rc.id
    AND rca.customer_account_id = rc.account_id
  );
  
  GET DIAGNOSTICS v_assignment_count = ROW_COUNT;
  
  RETURN jsonb_build_object(
    'success', true,
    'assignments_created', v_assignment_count,
    'lsp_account_id', v_lsp_account_id
  );
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.create_customer_assignments_for_existing_lsp() TO authenticated;

-- Create a view to show LSP rate cards with customer assignments
CREATE OR REPLACE VIEW public.lsp_rate_cards_with_customers AS
SELECT 
  rc.id,
  rc.rate_card_id,
  rc.rate_card_name,
  rc.vendor_account_id as lsp_account_id,
  rc.approval_status,
  rc.is_active,
  rc.effective_from,
  rc.effective_to,
  -- Get assigned customers
  COALESCE(
    jsonb_agg(
      DISTINCT jsonb_build_object(
        'customer_id', rca.customer_account_id,
        'customer_name', ca.name,
        'assigned_at', rca.assigned_at
      )
    ) FILTER (WHERE rca.id IS NOT NULL),
    '[]'::jsonb
  ) as assigned_customers,
  -- Original shipper if from vendor relationship
  CASE 
    WHEN rc.vendor_relationship_id IS NOT NULL THEN
      jsonb_build_object(
        'shipper_id', rc.account_id,
        'shipper_name', sa.name,
        'relationship_id', rc.vendor_relationship_id
      )
    ELSE NULL
  END as original_shipper
FROM public.rate_cards rc
LEFT JOIN public.rate_card_customer_assignments rca 
  ON rca.rate_card_id = rc.id AND rca.is_active = true
LEFT JOIN public.accounts ca 
  ON ca.id = rca.customer_account_id
LEFT JOIN public.accounts sa 
  ON sa.id = rc.account_id
WHERE rc.vendor_account_id IS NOT NULL
GROUP BY 
  rc.id, 
  rc.rate_card_id, 
  rc.rate_card_name,
  rc.vendor_account_id,
  rc.approval_status,
  rc.is_active,
  rc.effective_from,
  rc.effective_to,
  rc.vendor_relationship_id,
  rc.account_id,
  sa.name;

-- Grant access to the view
GRANT SELECT ON public.lsp_rate_cards_with_customers TO authenticated;

-- Add RLS to the view
ALTER VIEW public.lsp_rate_cards_with_customers SET (security_invoker = true);

-- Run auto-assignment for any existing data
DO $$
DECLARE
  v_lsp_accounts CURSOR FOR
    SELECT DISTINCT rc.vendor_account_id as lsp_id
    FROM public.rate_cards rc
    WHERE rc.vendor_account_id IS NOT NULL
    AND rc.vendor_relationship_id IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.accounts 
      WHERE id = rc.vendor_account_id 
      AND account_type = 'lsp'
    );
  
  v_record RECORD;
  v_count integer;
BEGIN
  FOR v_record IN v_lsp_accounts LOOP
    -- Create assignments
    INSERT INTO public.rate_card_customer_assignments (
      rate_card_id,
      customer_account_id,
      lsp_account_id,
      notes
    )
    SELECT DISTINCT
      rc.id,
      rc.account_id,
      v_record.lsp_id,
      'Auto-assigned from vendor relationship during migration'
    FROM public.rate_cards rc
    WHERE rc.vendor_account_id = v_record.lsp_id
    AND rc.vendor_relationship_id IS NOT NULL
    AND rc.account_id IS NOT NULL
    ON CONFLICT (rate_card_id, customer_account_id) DO NOTHING;
    
    GET DIAGNOSTICS v_count = ROW_COUNT;
    
    IF v_count > 0 THEN
      RAISE NOTICE 'Created % customer assignments for LSP %', v_count, v_record.lsp_id;
    END IF;
  END LOOP;
END;
$$;