'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

export async function cancelSubscriptionRequestAction(requestId: string) {
  const user = await requireUserInServerComponent();
  const client = getSupabaseServerClient();
  
  // First verify the user has permission to cancel this request
  const { data: request, error: fetchError } = await client
    .from('subscription_requests')
    .select('account_id, status')
    .eq('id', requestId)
    .single();

  if (fetchError || !request) {
    throw new Error('Request not found');
  }

  if (request.status !== 'pending') {
    throw new Error('Only pending requests can be cancelled');
  }

  // Check if user has permission on the account
  const { data: hasPermission } = await client
    .rpc('has_permission', {
      user_id: user.id,
      account_id: request.account_id,
      permission_name: 'billing.manage'
    });

  if (!hasPermission) {
    throw new Error('You do not have permission to cancel this request');
  }

  // Cancel the request
  const { error } = await client
    .from('subscription_requests')
    .update({ 
      status: 'cancelled',
      updated_at: new Date().toISOString()
    })
    .eq('id', requestId);

  if (error) {
    console.error('Error cancelling subscription request:', error);
    throw error;
  }

  return { success: true };
}