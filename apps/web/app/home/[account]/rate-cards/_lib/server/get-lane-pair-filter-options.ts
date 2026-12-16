import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { fetchAllRows } from '~/lib/server/fetch-all-rows';

export interface LanePairFilterOptions {
  origins: Array<{ id: string; name: string }>;
  destinations: Array<{ id: string; name: string }>;
  ports: Array<{ id: string; name: string; type: 'POL' | 'POD' }>;
  containerTypes: Array<{ id: string; name: string }>;
}

/**
 * Build the origin / destination / port / container-type filter dropdowns from a
 * SINGLE scan of rate_card_lane_pairs.
 *
 * Previously getOriginsForFilter, getDestinationsForFilter, getPortsForFilter and
 * getContainerTypesForFilter each scanned rate_card_lane_pairs independently — four
 * reads of the same table per page load. This selects every column they need in one
 * pass and derives the four option lists in JS, producing output identical to the
 * original four functions (same dedupe + sort). Container-type display names still
 * require the container_types / container_sizes lookups, unchanged from before.
 *
 * TRZ-359: the scan reads every lane pair of the account, a page at a time. A single select stopped at PostgREST's
 * 1,000-row cap, so an origin, port or container type that first appeared after row 1,000 was missing from the
 * dropdowns.
 */
export async function getLanePairFilterOptions(
  accountId: string,
): Promise<LanePairFilterOptions> {
  const client = getSupabaseServerClient();

  try {
    const { rows, truncated } = await fetchAllRows(
      () =>
        client
          .from('rate_card_lane_pairs')
          .select(
            'id, origin_location_code, delivery_location_code, port_of_loading_code, port_of_discharge_code, container_type_id',
          )
          .eq('account_id', accountId),
      { label: 'rate-card-filter-options' },
    );
    if (truncated) {
      console.warn(`[rate-card-filter-options] stopped at ${rows.length} lane pairs; some options may be missing`);
    }

    // --- Origins ---
    const origins = [
      ...new Set(
        rows
          .map((r) => r.origin_location_code)
          .filter((code): code is string => Boolean(code)),
      ),
    ]
      .sort((a, b) => a.localeCompare(b))
      .map((code) => ({ id: code, name: code }));

    // --- Destinations ---
    const destinations = [
      ...new Set(
        rows
          .map((r) => r.delivery_location_code)
          .filter((code): code is string => Boolean(code)),
      ),
    ]
      .sort((a, b) => a.localeCompare(b))
      .map((code) => ({ id: code, name: code }));

    // --- Ports (POLs first, then PODs) ---
    const polSet = new Set<string>();
    const podSet = new Set<string>();
    rows.forEach((r) => {
      if (r.port_of_loading_code) polSet.add(r.port_of_loading_code);
      if (r.port_of_discharge_code) podSet.add(r.port_of_discharge_code);
    });

    const ports: LanePairFilterOptions['ports'] = [
      ...Array.from(polSet)
        .sort()
        .map((pol) => ({ id: pol, name: pol, type: 'POL' as const })),
      ...Array.from(podSet)
        .sort()
        .map((pod) => ({ id: pod, name: pod, type: 'POD' as const })),
    ];

    // --- Container types ---
    // NOTE: the original getContainerTypesForFilter selected a `container_size`
    // column from container_sizes that does not exist on the live schema (the
    // real column is `size_code`). That size query therefore always errored and
    // was swallowed, so the filter has only ever shown the bare container-type
    // name with no size prefix. We deliberately reproduce that visible output
    // here and skip the dead size lookup — prefixing sizes via size_code would
    // be a UX change, not a performance fix.
    const containerRows = rows.filter((r) => Boolean(r.container_type_id));
    let containerTypes: LanePairFilterOptions['containerTypes'] = [];

    if (containerRows.length > 0) {
      const containerTypeIds = [
        ...new Set(
          containerRows
            .map((r) => r.container_type_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];

      if (containerTypeIds.length > 0) {
        const { data: types, error: typesError } = await client
          .from('container_types')
          .select('id, container_type')
          .in('id', containerTypeIds);

        if (typesError) throw typesError;

        const typesMap = new Map<string, { id: string; name: string }>();

        containerRows.forEach((r) => {
          if (!r.container_type_id) return;
          const containerType = types?.find((ct) => ct.id === r.container_type_id);
          if (!containerType) return;

          // Dedupe by container_type_id, first occurrence wins (matches the
          // original getContainerTypesForFilter behaviour).
          if (!typesMap.has(containerType.id)) {
            typesMap.set(containerType.id, {
              id: containerType.id,
              name: containerType.container_type,
            });
          }
        });

        containerTypes = Array.from(typesMap.values()).sort((a, b) =>
          a.name.localeCompare(b.name),
        );
      }
    }

    return { origins, destinations, ports, containerTypes };
  } catch (error) {
    console.error('Error fetching lane pair filter options:', error);
    return { origins: [], destinations: [], ports: [], containerTypes: [] };
  }
}
