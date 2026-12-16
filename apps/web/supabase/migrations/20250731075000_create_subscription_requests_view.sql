-- Create a view for subscription requests with user details
CREATE OR REPLACE VIEW public.subscription_requests_with_details AS
SELECT 
  sr.*,
  pt.tier_name as pricing_tier_name,
  pt.display_name as pricing_tier_display_name,
  pt.monthly_price,
  pt.annual_price,
  pt.account_type as pricing_tier_account_type,
  req_acc.email as requester_email,
  req_acc.name as requester_name,
  rev_acc.email as reviewer_email,
  rev_acc.name as reviewer_name
FROM public.subscription_requests sr
LEFT JOIN public.pricing_tiers pt ON pt.id = sr.pricing_tier_id
LEFT JOIN public.accounts req_acc ON req_acc.id = sr.requested_by
LEFT JOIN public.accounts rev_acc ON rev_acc.id = sr.reviewed_by;

-- Grant permissions
GRANT SELECT ON public.subscription_requests_with_details TO authenticated;

-- Add RLS policy
CREATE POLICY "Users can view their account subscription requests" ON public.subscription_requests
  FOR SELECT
  TO authenticated
  USING (
    public.has_role_on_account(account_id) OR
    requested_by = auth.uid()
  );

-- Add comment
COMMENT ON VIEW public.subscription_requests_with_details IS 'Subscription requests with related user and pricing tier details';