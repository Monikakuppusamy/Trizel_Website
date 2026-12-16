import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Check if the user has permission to approve rate cards for an account
 */
export async function checkRateCardApprovalPermission(
  userId: string,
  accountId: string
): Promise<boolean> {
  const client = getSupabaseServerClient();
  
  try {
    const { data, error } = await client.rpc('has_permission', {
      user_id: userId,
      account_id: accountId,
      permission_name: 'rate_cards.approve'
    });

    if (error) {
      console.error('Error checking rate card approval permission:', error);
      return false;
    }

    return data === true;
  } catch (error) {
    console.error('Error in checkRateCardApprovalPermission:', error);
    return false;
  }
}