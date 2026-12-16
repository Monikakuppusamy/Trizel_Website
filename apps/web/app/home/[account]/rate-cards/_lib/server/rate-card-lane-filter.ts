import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '~/lib/database.types';
import { type FetchAllResult, fetchAllRows } from '~/lib/server/fetch-all-rows';

/** A lane-pair column the rate-card lists filter on, and the value it must equal. */
export interface LanePairFilter {
  column:
    | 'carrier_id'
    | 'service_type_id'
    | 'container_type_id'
    | 'origin_location_code'
    | 'port_of_loading_code'
    | 'port_of_discharge_code'
    | 'delivery_location_code';
  value: string;
}

/**
 * TRZ-359 · the ids of every rate card with at least one lane pair matching all of `filters`.
 *
 * Reads every matching lane pair, a page at a time (fetchAllRows). The vendor and partner rate-card lists each used
 * one select here, which stopped at PostgREST's 1,000-row cap: a filter matching more lane pairs than that silently
 * dropped the rate cards behind the rest from the list. Row level security decides which lane pairs are visible.
 * `truncated` is true when the read stopped at fetchAllRows' ceiling; the caller logs it.
 */
export async function findRateCardIdsByLaneFilters(
  client: SupabaseClient<Database>,
  filters: readonly LanePairFilter[],
  label: string,
): Promise<{ ids: Set<string>; truncated: boolean }> {
  const read: FetchAllResult<{ id: string; rate_card_id: string }> =
    await fetchAllRows(
      () => {
        let query = client
          .from('rate_card_lane_pairs')
          .select('id, rate_card_id');
        for (const filter of filters)
          query = query.eq(filter.column, filter.value);
        return query;
      },
      { label },
    );

  if (read.truncated) {
    console.warn(
      `[${label}] the lane filter stopped at ${read.rows.length} lane pairs; the list may miss rate cards`,
    );
  }
  return {
    ids: new Set(read.rows.map((row) => row.rate_card_id)),
    truncated: read.truncated,
  };
}
