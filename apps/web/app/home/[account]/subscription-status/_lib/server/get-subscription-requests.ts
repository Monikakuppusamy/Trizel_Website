import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function getSubscriptionRequests(accountId: string) {
  const client = getSupabaseServerClient();
  
  const { data, error } = await client
    .from('subscription_requests_with_details')
    .select('*')
    .eq('account_id', accountId)
    .order('requested_at', { ascending: false });

  if (error) {
    console.error('Error fetching subscription requests:', error);
    throw error;
  }

  // Transform the data to match the expected format
  const transformedData = (data || []).map(req => ({
    ...req,
    pricing_tier: {
      id: req.pricing_tier_id,
      tier_name: req.pricing_tier_name,
      display_name: req.pricing_tier_display_name,
      monthly_price: req.monthly_price,
      annual_price: req.annual_price,
      account_type: req.pricing_tier_account_type
    },
    requester: req.requested_by ? {
      id: req.requested_by,
      email: req.requester_email,
      raw_user_meta_data: { name: req.requester_name }
    } : null,
    reviewer: req.reviewed_by ? {
      id: req.reviewed_by,
      email: req.reviewer_email,
      raw_user_meta_data: { name: req.reviewer_name }
    } : null
  }));

  return transformedData;
}

export async function cancelSubscriptionRequest(requestId: string) {
  const client = getSupabaseServerClient();
  
  const { error } = await client
    .from('subscription_requests')
    .update({ 
      status: 'cancelled',
      updated_at: new Date().toISOString()
    })
    .eq('id', requestId)
    .eq('status', 'pending'); // Only allow cancelling pending requests

  if (error) {
    console.error('Error cancelling subscription request:', error);
    throw error;
  }

  return { success: true };
}