import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

/** TRZ-356 · one recorded rate-card upload, as the upload page lists it. */
export interface RecentRateCardUpload {
  id: string;
  file_name: string;
  status: 'pending' | 'processing' | 'completed' | 'partial' | 'failed';
  total_cards: number;
  succeeded_cards: number;
  failed_cards: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * The latest uploads into account `accountId` the signed-in user may see (row level security: the uploader and the
 * account's members). The table is newer than the generated types (TRZ-313), so it is read through an untyped view
 * of the client, narrowed to RecentRateCardUpload. Empty on error: the page still lets the user upload.
 */
export async function loadRecentRateCardUploads(accountId: string, limit = 10): Promise<RecentRateCardUpload[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- TRZ-313, see above
  const client = getSupabaseServerClient() as unknown as SupabaseClient<any, 'public', any>;
  const { data, error } = await client
    .from('rate_card_uploads')
    .select('id, file_name, status, total_cards, succeeded_cards, failed_cards, last_error, created_at, updated_at')
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })
    .limit(limit);

  return error ? [] : ((data ?? []) as RecentRateCardUpload[]);
}
