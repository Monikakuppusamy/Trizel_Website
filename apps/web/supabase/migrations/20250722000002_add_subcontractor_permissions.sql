-- =====================================================
-- Add Subcontractor Management Permissions
-- =====================================================
-- Note: The subcontractors.manage permission is already added in the previous migration

-- Add subcontractor management permission to owner role
-- Note: We only add to 'owner' role as 'admin' role may not exist in all setups
INSERT INTO public.role_permissions (role, permission)
SELECT r.name, 'subcontractors.manage'
FROM public.roles r
WHERE r.name IN ('owner', 'admin')
  AND EXISTS (SELECT 1 FROM public.roles WHERE name = r.name)
ON CONFLICT (role, permission) DO NOTHING;

-- Create a view to easily query subcontractor relationships with account details
CREATE OR REPLACE VIEW public.lsp_subcontractors_view AS
SELECT 
  sr.id,
  sr.primary_lsp_account_id,
  sr.subcontractor_account_id,
  sr.subcontractor_code,
  sr.status,
  sr.markup_percentage,
  sr.markup_type,
  sr.payment_terms,
  sr.performance_score,
  sr.on_time_delivery_rate,
  sr.quality_rating,
  sr.primary_contact_name,
  sr.primary_contact_email,
  sr.primary_contact_phone,
  sr.relationship_data,
  sr.created_at,
  sr.updated_at,
  -- Primary LSP details
  pa.name AS primary_lsp_name,
  pa.slug AS primary_lsp_slug,
  pa.picture_url AS primary_lsp_picture_url,
  -- Subcontractor details
  sa.name AS subcontractor_name,
  sa.slug AS subcontractor_slug,
  sa.picture_url AS subcontractor_picture_url,
  sa.email AS subcontractor_email,
  -- Subcontractor LSP profile details
  slp.legal_name AS subcontractor_legal_name,
  slp.tax_id AS subcontractor_tax_id,
  slp.website_url AS subcontractor_website,
  slp.freight_modes AS subcontractor_freight_modes,
  slp.service_types AS subcontractor_service_types,
  slp.regions_covered AS subcontractor_regions
FROM 
  public.subcontractor_relationships sr
  INNER JOIN public.accounts pa ON sr.primary_lsp_account_id = pa.id
  INNER JOIN public.accounts sa ON sr.subcontractor_account_id = sa.id
  LEFT JOIN public.lsp_profiles slp ON sr.subcontractor_account_id = slp.account_id
WHERE 
  pa.account_type = 'lsp' 
  AND sa.account_type = 'lsp';

-- Enable RLS on the view
ALTER VIEW public.lsp_subcontractors_view SET (security_invoker = true);

-- Grant access to the view
GRANT SELECT ON public.lsp_subcontractors_view TO authenticated;

-- Create a function to handle subcontractor invitation acceptance
-- This will create the relationship and add the user to the team with subcontractor role
CREATE OR REPLACE FUNCTION public.accept_subcontractor_invitation(
  p_invitation_token UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_invitation RECORD;
  v_user_account RECORD;
  v_relationship_id UUID;
  v_result JSONB;
BEGIN
  -- Get the invitation
  SELECT * INTO v_invitation
  FROM public.subcontractor_invitations
  WHERE invitation_token = p_invitation_token
  AND status = 'pending'
  AND expires_at > NOW();
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid or expired invitation';
  END IF;
  
  -- Get the user's LSP account
  SELECT a.* INTO v_user_account
  FROM public.accounts a
  INNER JOIN public.accounts_memberships am ON a.id = am.account_id
  WHERE am.user_id = auth.uid()
  AND a.account_type = 'lsp'
  AND a.is_personal_account = false
  LIMIT 1;
  
  IF NOT FOUND THEN
    RAISE EXCEPTION 'You must have an LSP account to accept this invitation';
  END IF;
  
  -- Check if relationship already exists
  IF EXISTS (
    SELECT 1 FROM public.subcontractor_relationships
    WHERE primary_lsp_account_id = v_invitation.primary_lsp_account_id
    AND subcontractor_account_id = v_user_account.id
  ) THEN
    RAISE EXCEPTION 'Relationship already exists';
  END IF;
  
  -- Begin transaction
  BEGIN
    -- Update invitation
    UPDATE public.subcontractor_invitations
    SET 
      status = 'accepted',
      responded_at = NOW(),
      subcontractor_account_id = v_user_account.id,
      updated_at = NOW(),
      updated_by = auth.uid()
    WHERE id = v_invitation.id;
    
    -- Create subcontractor relationship
    INSERT INTO public.subcontractor_relationships (
      primary_lsp_account_id,
      subcontractor_account_id,
      status,
      created_by,
      updated_by
    ) VALUES (
      v_invitation.primary_lsp_account_id,
      v_user_account.id,
      'active',
      auth.uid(),
      auth.uid()
    )
    RETURNING id INTO v_relationship_id;
    
    -- Note: Unlike vendor relationships, we don't add team membership here
    -- Subcontractors access their own LSP account, not the primary LSP's account
    
    v_result := jsonb_build_object(
      'success', true,
      'relationship_id', v_relationship_id,
      'primary_lsp_account_id', v_invitation.primary_lsp_account_id,
      'subcontractor_account_id', v_user_account.id
    );
    
    RETURN v_result;
  EXCEPTION
    WHEN OTHERS THEN
      -- Rollback will happen automatically
      RAISE;
  END;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.accept_subcontractor_invitation TO authenticated;