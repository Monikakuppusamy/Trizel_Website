import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '~/lib/database.types';

/**
 * The customer's personal account, which is where an LSP assigns the customer's rate cards.
 *
 * A personal account's id is the user's id (`kit.setup_new_user`), and there is exactly one per
 * user. The dashboard used to look it up by `primary_owner_user_id` alone, which also matches every
 * team account the user owns, so a customer who also owned a shipper account got two rows, `.single()`
 * refused them, and the dashboard said "Customer account not found" (#428).
 */
export async function loadCustomerPersonalAccount(
  client: SupabaseClient<Database>,
  userId: string,
) {
  const { data, error } = await client
    .from('accounts')
    .select('id, name')
    .eq('id', userId)
    .eq('is_personal_account', true)
    .maybeSingle();

  if (error) {
    console.error('Error loading the customer personal account:', error);
    return null;
  }

  return data;
}
