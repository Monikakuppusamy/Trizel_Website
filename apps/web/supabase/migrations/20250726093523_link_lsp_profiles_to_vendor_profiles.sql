-- Add LSP account reference to vendor relationships
ALTER TABLE vendor_relationships
ADD COLUMN IF NOT EXISTS linked_lsp_account_id UUID REFERENCES accounts(id);

-- Add index for performance
CREATE INDEX IF NOT EXISTS idx_vendor_relationships_linked_lsp_account 
ON vendor_relationships(linked_lsp_account_id);

-- Function to detect if a user has an LSP account
CREATE OR REPLACE FUNCTION public.detect_lsp_account_for_user(
  p_user_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lsp_account_id UUID;
BEGIN
  -- Check if user owns or is a member of an LSP account
  SELECT a.id INTO v_lsp_account_id
  FROM public.accounts a
  LEFT JOIN public.accounts_memberships am ON am.account_id = a.id
  WHERE a.account_type = 'lsp'
    AND (a.primary_owner_user_id = p_user_id OR am.user_id = p_user_id)
    AND a.is_personal_account = false
  ORDER BY 
    CASE WHEN a.primary_owner_user_id = p_user_id THEN 0 ELSE 1 END,
    a.created_at DESC
  LIMIT 1;
  
  RETURN v_lsp_account_id;
END;
$$;

-- Function to automatically link LSP account when vendor relationship is created
CREATE OR REPLACE FUNCTION public.auto_link_lsp_to_vendor_relationship()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_lsp_account_id UUID;
  v_user_id UUID;
BEGIN
  -- Get the user ID from the vendor account
  SELECT primary_owner_user_id INTO v_user_id
  FROM public.accounts
  WHERE id = NEW.vendor_account_id;
  
  -- Detect if this user has an LSP account
  v_lsp_account_id := public.detect_lsp_account_for_user(v_user_id);
  
  -- If LSP account found, link it
  IF v_lsp_account_id IS NOT NULL THEN
    NEW.linked_lsp_account_id := v_lsp_account_id;
    
    -- Also populate vendor_data with LSP info
    NEW.vendor_data := COALESCE(NEW.vendor_data, '{}'::jsonb) || jsonb_build_object(
      'is_lsp', true,
      'lsp_account_id', v_lsp_account_id,
      'lsp_profile_linked', true
    );
    
    -- Log the linking
    RAISE NOTICE 'Linked vendor relationship % to LSP account %', NEW.id, v_lsp_account_id;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger to auto-link LSP accounts
DROP TRIGGER IF EXISTS auto_link_lsp_on_vendor_create ON vendor_relationships;
CREATE TRIGGER auto_link_lsp_on_vendor_create
BEFORE INSERT ON vendor_relationships
FOR EACH ROW
EXECUTE FUNCTION public.auto_link_lsp_to_vendor_relationship();

-- Function to check if vendor should show LSP profile
CREATE OR REPLACE FUNCTION public.vendor_should_show_lsp_profile(
  p_vendor_relationship_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_has_lsp BOOLEAN;
BEGIN
  SELECT 
    linked_lsp_account_id IS NOT NULL
  INTO v_has_lsp
  FROM public.vendor_relationships
  WHERE id = p_vendor_relationship_id;
  
  RETURN COALESCE(v_has_lsp, false);
END;
$$;

-- Function to get vendor's LSP account info
CREATE OR REPLACE FUNCTION public.get_vendor_lsp_account_info(
  p_vendor_relationship_id UUID
)
RETURNS TABLE (
  lsp_account_id UUID,
  lsp_account_name TEXT,
  lsp_account_slug TEXT,
  has_lsp_profile BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    vr.linked_lsp_account_id as lsp_account_id,
    a.name as lsp_account_name,
    a.slug as lsp_account_slug,
    EXISTS(SELECT 1 FROM public.lsp_profiles WHERE account_id = vr.linked_lsp_account_id) as has_lsp_profile
  FROM public.vendor_relationships vr
  LEFT JOIN public.accounts a ON a.id = vr.linked_lsp_account_id
  WHERE vr.id = p_vendor_relationship_id
    AND vr.linked_lsp_account_id IS NOT NULL;
END;
$$;

-- Grant permissions
GRANT EXECUTE ON FUNCTION public.detect_lsp_account_for_user(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.vendor_should_show_lsp_profile(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_vendor_lsp_account_info(UUID) TO authenticated;

-- Update existing vendor relationships to link LSP accounts
DO $$
DECLARE
  v_vendor RECORD;
  v_lsp_account_id UUID;
  v_user_id UUID;
BEGIN
  FOR v_vendor IN 
    SELECT vr.id, vr.vendor_account_id
    FROM vendor_relationships vr
    WHERE vr.linked_lsp_account_id IS NULL
  LOOP
    -- Get the user ID from the vendor account
    SELECT primary_owner_user_id INTO v_user_id
    FROM accounts
    WHERE id = v_vendor.vendor_account_id;
    
    -- Detect LSP account
    v_lsp_account_id := public.detect_lsp_account_for_user(v_user_id);
    
    -- Update if found
    IF v_lsp_account_id IS NOT NULL THEN
      UPDATE vendor_relationships
      SET linked_lsp_account_id = v_lsp_account_id,
          vendor_data = COALESCE(vendor_data, '{}'::jsonb) || jsonb_build_object(
            'is_lsp', true,
            'lsp_account_id', v_lsp_account_id,
            'lsp_profile_linked', true
          )
      WHERE id = v_vendor.id;
      
      RAISE NOTICE 'Updated vendor relationship % with LSP account %', v_vendor.id, v_lsp_account_id;
    END IF;
  END LOOP;
END $$;

COMMENT ON COLUMN vendor_relationships.linked_lsp_account_id IS 'Reference to the LSP account if the vendor is also an LSP';
COMMENT ON FUNCTION public.detect_lsp_account_for_user IS 'Detects if a user has an LSP account';
COMMENT ON FUNCTION public.vendor_should_show_lsp_profile IS 'Checks if vendor should display LSP profile option';
COMMENT ON FUNCTION public.get_vendor_lsp_account_info IS 'Gets LSP account info for a vendor relationship';