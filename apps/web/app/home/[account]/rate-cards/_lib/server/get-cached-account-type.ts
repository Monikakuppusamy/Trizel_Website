import 'server-only';

import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * Resolve an account's account_type by id, once per request.
 *
 * The rate-card read path (stats, list, customer filter, LSP filter) each
 * independently ran `accounts.select('account_type')` for the same account,
 * costing several identical round-trips per page load. Routing them through this
 * cache()d lookup collapses that to a single read while returning the exact same
 * value (`null` when the account is missing or not readable).
 */
export const getCachedAccountType = cache(async function getCachedAccountType(
  accountId: string,
): Promise<string | null> {
  const client = getSupabaseServerClient();

  const { data } = await client
    .from('accounts')
    .select('account_type')
    .eq('id', accountId)
    .single();

  return data?.account_type ?? null;
});
