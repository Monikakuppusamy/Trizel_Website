import 'server-only';

import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Fetch the current user's account_role for a given account, once per request.
 *
 * (user_id, account_id) is the primary key of accounts_memberships, so there is
 * at most one row for a given pair. The check-*-status helpers previously each
 * ran their own membership query (four separate round-trips reading the same
 * row); routing them all through this cache()d lookup collapses that to a single
 * read per request while preserving identical behaviour.
 *
 * Returns the role string, or null when the user has no membership on the
 * account (or the row is not readable under RLS).
 */
export const getAccountMembershipRole = cache(async function getAccountMembershipRole(
  userId: string,
  accountId: string,
): Promise<string | null> {
  const client = getSupabaseServerClient();

  const { data } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('user_id', userId)
    .eq('account_id', accountId)
    .maybeSingle();

  return data?.account_role ?? null;
});
