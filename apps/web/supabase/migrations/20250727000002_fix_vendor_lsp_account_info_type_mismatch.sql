-- Drop the existing function first
DROP FUNCTION IF EXISTS public.get_vendor_lsp_account_info(UUID);

-- Recreate the get_vendor_lsp_account_info function to handle varchar(255) type
CREATE FUNCTION public.get_vendor_lsp_account_info(
  p_vendor_relationship_id UUID
)
RETURNS TABLE (
  lsp_account_id UUID,
  lsp_account_name VARCHAR(255),  -- Changed from TEXT to VARCHAR(255)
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
GRANT EXECUTE ON FUNCTION public.get_vendor_lsp_account_info(UUID) TO authenticated;