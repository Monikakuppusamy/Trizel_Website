import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '~/lib/database.types';

/**
 * A customer invitation is two rows (#429). `customer_invitations` is what the LSP's Pending Invitations list and
 * the invitee's in-app card read, and its own default and `resend_customer_invitation` give it 30 days. The emailed
 * link reads the `invitations` row, which `add_invitations_to_account` gives 7 days, and the platform caps that row
 * at 7 days (`invitations_update_expiry_cap`). So the list said "30 days" for a link that stopped working after 7.
 *
 * The link's 7 days is the rule, so the customer invitation takes the link's exact expiry. One date then holds for
 * the list, the in-app card, `accept_received_customer_invitation` and the link.
 *
 * Runs on the SESSION client: `customer_invitations_update_policy` lets a holder of `invites.manage` on the LSP
 * update the row, which both callers have already checked.
 */
export async function matchCustomerInvitationExpiry(
  client: SupabaseClient<Database>,
  params: { customerInvitationId: string; linkExpiresAt: string },
) {
  const { data, error } = await client
    .from('customer_invitations')
    .update({ expires_at: params.linkExpiresAt })
    .eq('id', params.customerInvitationId)
    .select('id');

  if (error) {
    return { error };
  }

  // RLS hides a row the caller may not update, and an update that reaches no row is not an error.
  if (!data?.length) {
    return { error: new Error('Customer invitation not updated') };
  }

  return { error: null };
}
