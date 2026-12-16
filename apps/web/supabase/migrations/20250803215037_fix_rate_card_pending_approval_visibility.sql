-- Fix rate card visibility for pending approval cards in customer view
-- The issue: When LSP submits a rate card for approval to a customer, the customer
-- can see the count in stats (e.g., "4 total, 1 pending") but cannot see the 
-- pending approval card in the list, and therefore cannot approve/reject it.

-- First, let's understand the data model:
-- 1. LSP creates rate cards with account_id = customer account, vendor_account_id = LSP account
-- 2. When submitted for approval, approval_status changes from 'draft' to 'pending_approval'
-- 3. Customer needs to see these pending approval cards to take action

-- Create a function to get rate cards for a customer that includes pending approvals
CREATE OR REPLACE FUNCTION public.get_customer_rate_cards(
  p_customer_account_id uuid,
  p_include_personal_account boolean DEFAULT true
)
RETURNS TABLE (
  id uuid,
  rate_card_id text,
  rate_card_name text,
  supplier_code text,
  forwarder_name text,
  effective_from date,
  effective_to date,
  base_currency text,
  approval_status text,
  is_active boolean,
  vendor_relationship_id uuid,
  created_at timestamptz,
  account_id uuid,
  vendor_account_id uuid,
  vendor_name text,
  version_number integer,
  parent_rate_card_id uuid,
  is_latest_version boolean,
  version_notes text,
  lane_pairs_count bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_personal_account_id uuid;
BEGIN
  -- Get the user's personal account if requested
  IF p_include_personal_account THEN
    SELECT a.id INTO v_personal_account_id
    FROM accounts a
    WHERE a.primary_owner_user_id = auth.uid()
    AND a.is_personal_account = true;
  END IF;

  RETURN QUERY
  WITH customer_assignments AS (
    -- Get rate cards assigned to the customer account or personal account
    SELECT DISTINCT rca.rate_card_id
    FROM rate_card_customer_assignments rca
    WHERE rca.is_active = true
    AND (
      rca.customer_account_id = p_customer_account_id 
      OR (p_include_personal_account AND rca.customer_account_id = v_personal_account_id)
    )
  ),
  pending_approvals AS (
    -- Get rate cards with pending approvals where the customer should see them
    SELECT DISTINCT rc.id
    FROM rate_cards rc
    WHERE rc.account_id = p_customer_account_id
    AND rc.approval_status = 'pending_approval'
    AND rc.vendor_account_id IS NOT NULL  -- LSP-assigned cards
  )
  SELECT 
    rc.id,
    rc.rate_card_id,
    rc.rate_card_name,
    rc.supplier_code,
    rc.forwarder_name,
    rc.effective_from,
    rc.effective_to,
    rc.base_currency,
    rc.approval_status,
    rc.is_active,
    rc.vendor_relationship_id,
    rc.created_at,
    rc.account_id,
    rc.vendor_account_id,
    rc.vendor_name,
    rc.version_number,
    rc.parent_rate_card_id,
    rc.is_latest_version,
    rc.version_notes,
    (SELECT COUNT(*) FROM rate_card_lane_pairs lp WHERE lp.rate_card_id = rc.id)::bigint as lane_pairs_count
  FROM rate_cards rc
  WHERE (
    -- Include assigned rate cards
    rc.id IN (SELECT rate_card_id FROM customer_assignments)
    -- Include pending approval cards for this customer
    OR rc.id IN (SELECT id FROM pending_approvals)
    -- Include vendor-created cards in this account (but not drafts)
    OR (rc.account_id = p_customer_account_id AND rc.vendor_relationship_id IS NOT NULL AND rc.approval_status != 'draft')
  );
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION public.get_customer_rate_cards(uuid, boolean) TO authenticated;

-- Create a view for easier querying of customer rate cards with vendor info
CREATE OR REPLACE VIEW public.customer_rate_cards_with_vendor AS
SELECT 
  rc.*,
  vr.vendor_name as vendor_relationship_name,
  vr.vendor_code,
  vr.vendor_status,
  va.name as vendor_account_name,
  va.account_type as vendor_account_type,
  ca.name as customer_account_name,
  ca.slug as customer_account_slug,
  array_agg(DISTINCT jsonb_build_object(
    'id', rca.id,
    'approval_status', rca.approval_status,
    'approver_email', rca.approver_email,
    'approval_sequence', rca.approval_sequence,
    'is_final_approver', rca.is_final_approver
  )) FILTER (WHERE rca.id IS NOT NULL) as approvals
FROM rate_cards rc
LEFT JOIN vendor_relationships vr ON rc.vendor_relationship_id = vr.id
LEFT JOIN accounts va ON rc.vendor_account_id = va.id
LEFT JOIN accounts ca ON rc.account_id = ca.id
LEFT JOIN rate_card_approvals rca ON rc.id = rca.rate_card_id
GROUP BY 
  rc.id, rc.rate_card_id, rc.rate_card_name, rc.supplier_code, rc.forwarder_name,
  rc.effective_from, rc.effective_to, rc.base_currency, rc.approval_status,
  rc.is_active, rc.vendor_relationship_id, rc.created_at, rc.account_id,
  rc.vendor_account_id, rc.vendor_name, rc.version_number, rc.parent_rate_card_id,
  rc.is_latest_version, rc.version_notes, rc.last_modified, rc.created_by,
  rc.updated_by, rc.approval_notes, rc.submitted_at, rc.approved_at,
  rc.approval_metadata,
  vr.vendor_name, vr.vendor_code, vr.vendor_status,
  va.name, va.account_type,
  ca.name, ca.slug;

-- Add RLS policy for the view
ALTER VIEW public.customer_rate_cards_with_vendor SET (security_invoker = true);

-- Create an index to improve performance for customer rate card queries
CREATE INDEX IF NOT EXISTS idx_rate_cards_customer_pending_approvals 
ON public.rate_cards(account_id, approval_status) 
WHERE approval_status = 'pending_approval' AND vendor_account_id IS NOT NULL;

-- Add a comment explaining the approval flow
COMMENT ON FUNCTION public.get_customer_rate_cards IS 'Returns all rate cards visible to a customer, including:
1. Rate cards assigned to them via rate_card_customer_assignments
2. Rate cards pending their approval (LSP-submitted with pending_approval status)
3. Vendor-created rate cards in their account (excluding drafts)
This ensures customers can see and act on pending approval rate cards.';