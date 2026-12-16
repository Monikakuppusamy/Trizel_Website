-- Function to copy vendor relationships to customer relationships when creating an LSP account
CREATE OR REPLACE FUNCTION public.copy_vendor_to_customer_relationships(
  p_personal_account_id uuid,
  p_lsp_account_id uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Validate that the personal account exists and is a personal account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = p_personal_account_id 
    AND is_personal_account = true
  ) THEN
    RAISE EXCEPTION 'Invalid personal account ID';
  END IF;

  -- Validate that the LSP account exists and is a team account
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = p_lsp_account_id 
    AND is_personal_account = false
  ) THEN
    RAISE EXCEPTION 'Invalid LSP team account ID';
  END IF;

  -- Validate that the user owns both accounts
  IF NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = p_personal_account_id 
    AND primary_owner_user_id = auth.uid()
  ) OR NOT EXISTS (
    SELECT 1 FROM public.accounts 
    WHERE id = p_lsp_account_id 
    AND primary_owner_user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You must own both accounts';
  END IF;

  -- Copy vendor relationships to customer relationships
  INSERT INTO public.customer_relationships (
    lsp_account_id,
    customer_account_id,
    customer_code,
    customer_status,
    customer_category,
    customer_tier,
    primary_contact_name,
    primary_contact_email,
    primary_contact_phone,
    created_at,
    updated_at,
    created_by
  )
  SELECT 
    p_lsp_account_id, -- The new LSP account becomes the LSP
    vr.shipper_account_id, -- The shipper becomes the customer
    vr.vendor_code, -- Keep the same code
    CASE 
      WHEN vr.vendor_status = 'active' THEN 'active'::text
      WHEN vr.vendor_status = 'inactive' THEN 'inactive'::text
      WHEN vr.vendor_status = 'suspended' THEN 'suspended'::text
      ELSE 'pending'::text
    END,
    vr.vendor_category,
    vr.vendor_tier,
    vr.primary_contact_name,
    vr.primary_contact_email,
    vr.primary_contact_phone,
    NOW(),
    NOW(),
    auth.uid()
  FROM public.vendor_relationships vr
  WHERE vr.vendor_account_id = p_personal_account_id
  AND vr.vendor_status != 'deleted'
  -- Only copy if not already exists
  AND NOT EXISTS (
    SELECT 1 FROM public.customer_relationships cr
    WHERE cr.lsp_account_id = p_lsp_account_id
    AND cr.customer_account_id = vr.shipper_account_id
  );

  -- Log the operation
  RAISE NOTICE 'Copied % vendor relationships to customer relationships', 
    (SELECT COUNT(*) FROM public.vendor_relationships 
     WHERE vendor_account_id = p_personal_account_id 
     AND vendor_status != 'deleted');

END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.copy_vendor_to_customer_relationships(uuid, uuid) TO authenticated;

-- Comment on the function
COMMENT ON FUNCTION public.copy_vendor_to_customer_relationships IS 'Copies vendor relationships from a personal account to customer relationships for an LSP team account during LSP onboarding';