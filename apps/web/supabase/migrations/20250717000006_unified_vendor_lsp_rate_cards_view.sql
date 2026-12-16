-- Create a unified view for rate cards that works for both vendors and LSPs
-- This addresses the root issue: vendors and LSPs need to see their rate cards regardless of how they were created

-- First, let's document the problem we're solving:
-- 1. Vendors create rate cards via vendor_relationships (linked to shipper accounts)
-- 2. When they become LSPs, they can't see these cards in their LSP dashboard
-- 3. Managing rate cards from multiple vendor portals doesn't scale
-- 4. We need ONE view that shows all rate cards a vendor/LSP manages

CREATE OR REPLACE VIEW public.unified_rate_cards_view AS
WITH user_accounts AS (
  -- Get all accounts (personal and LSP) for the current user
  SELECT 
    a.id as account_id,
    a.account_type,
    a.is_personal_account,
    a.primary_owner_user_id
  FROM public.accounts a
  WHERE a.primary_owner_user_id = auth.uid()
)
SELECT DISTINCT
  rc.id,
  rc.rate_card_id,
  rc.rate_card_name,
  rc.supplier_code,
  rc.forwarder_name,
  rc.base_currency,
  rc.effective_from,
  rc.effective_to,
  rc.approval_status,
  rc.is_active,
  rc.created_at,
  rc.last_modified as updated_at,
  rc.account_id as customer_account_id,
  rc.vendor_relationship_id,
  rc.vendor_account_id,
  rc.version_number,
  rc.is_latest_version,
  
  -- Card origin (how it was created)
  CASE 
    WHEN rc.vendor_relationship_id IS NOT NULL THEN 'vendor_submitted'
    WHEN rc.vendor_account_id IS NOT NULL THEN 'lsp_assigned'
    ELSE 'direct_created'
  END as card_origin,
  
  -- Customer information (who the rate card is for)
  COALESCE(ship_acc.name, cust_acc.name) as customer_name,
  COALESCE(ship_acc.slug, cust_acc.slug) as customer_slug,
  COALESCE(ship_acc.account_type, cust_acc.account_type) as customer_type,
  
  -- Vendor/LSP information (who created/manages the card)
  CASE
    WHEN vr.id IS NOT NULL THEN vr.vendor_name
    WHEN vendor_acc.id IS NOT NULL THEN vendor_acc.name
    ELSE creator_acc.name
  END as vendor_name,
  
  -- Can the current user manage this card?
  CASE
    WHEN rc.vendor_relationship_id IS NOT NULL THEN
      -- For vendor-submitted cards, check if user owns the vendor account
      EXISTS (
        SELECT 1 FROM user_accounts ua 
        WHERE ua.account_id = vr.vendor_account_id
      )
    WHEN rc.vendor_account_id IS NOT NULL THEN
      -- For LSP-assigned cards, check if user owns the LSP account
      EXISTS (
        SELECT 1 FROM user_accounts ua 
        WHERE ua.account_id = rc.vendor_account_id
      )
    ELSE
      -- For direct-created cards, check account ownership
      EXISTS (
        SELECT 1 FROM user_accounts ua 
        WHERE ua.account_id = rc.account_id
      )
  END as can_manage
  
FROM public.rate_cards rc

-- Join vendor relationships for vendor-submitted cards
LEFT JOIN public.vendor_relationships vr ON vr.id = rc.vendor_relationship_id
LEFT JOIN public.accounts ship_acc ON ship_acc.id = vr.shipper_account_id

-- Join customer account for LSP-assigned cards
LEFT JOIN public.accounts cust_acc ON cust_acc.id = rc.account_id

-- Join vendor/LSP account
LEFT JOIN public.accounts vendor_acc ON vendor_acc.id = rc.vendor_account_id

-- Join creator account (fallback)
LEFT JOIN public.accounts creator_acc ON creator_acc.id = rc.account_id

-- Only show cards the user can access
WHERE 
  -- User created as vendor
  EXISTS (
    SELECT 1 FROM user_accounts ua 
    WHERE ua.account_id = vr.vendor_account_id
  )
  OR
  -- User created as LSP
  EXISTS (
    SELECT 1 FROM user_accounts ua 
    WHERE ua.account_id = rc.vendor_account_id
  )
  OR
  -- User is member of the customer account
  EXISTS (
    SELECT 1 FROM public.accounts_memberships am
    WHERE am.user_id = auth.uid()
    AND am.account_id = rc.account_id
  );

-- Grant permissions
GRANT SELECT ON public.unified_rate_cards_view TO authenticated;

-- Enable RLS
ALTER VIEW public.unified_rate_cards_view SET (security_invoker = true);

-- Create a function to get rate cards for vendor/LSP dashboard
CREATE OR REPLACE FUNCTION public.get_unified_rate_cards(
  p_account_id uuid,
  p_filters jsonb DEFAULT '{}'::jsonb
)
RETURNS SETOF public.unified_rate_cards_view
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RETURN QUERY
  SELECT urc.*
  FROM public.unified_rate_cards_view urc
  WHERE 
    -- If viewing from vendor personal account or LSP account
    (
      -- Check if this account belongs to the current user
      EXISTS (
        SELECT 1 FROM public.accounts a
        WHERE a.id = p_account_id
        AND a.primary_owner_user_id = auth.uid()
      )
    )
    -- Apply filters
    AND (
      p_filters->>'customer_name' IS NULL OR 
      urc.customer_name ILIKE '%' || (p_filters->>'customer_name') || '%'
    )
    AND (
      p_filters->>'approval_status' IS NULL OR 
      urc.approval_status = p_filters->>'approval_status'
    )
    AND (
      p_filters->>'is_active' IS NULL OR 
      urc.is_active = (p_filters->>'is_active')::boolean
    )
  ORDER BY urc.created_at DESC;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_unified_rate_cards(uuid, jsonb) TO authenticated;

-- Add helpful comments
COMMENT ON VIEW public.unified_rate_cards_view IS 'Unified view showing all rate cards a vendor/LSP manages, regardless of how they were created';
COMMENT ON FUNCTION public.get_unified_rate_cards IS 'Get all rate cards for a vendor/LSP account with optional filtering';