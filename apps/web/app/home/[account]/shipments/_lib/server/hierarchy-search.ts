import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export type HierarchyEntityType = 'mbl' | 'hbl' | 'container' | 'po';

export interface HierarchySearchResult {
  type: HierarchyEntityType;
  id: string;
  label: string; // Primary display text (e.g., "MAEU12345678")
  subtitle: string; // Context (e.g., "MBL -- Maersk, SHA > AUMEL")
  badgeColor: string; // 'purple' | 'blue' | 'gray' | 'green'
  href: string; // Navigation URL
}

// ----------------------------------------------------------------
// Constants
// ----------------------------------------------------------------

const MAX_RESULTS = 10;
const MIN_QUERY_LENGTH = 2;

// Entity priority for tie-breaking within same relevance rank
const ENTITY_PRIORITY: Record<HierarchyEntityType, number> = {
  mbl: 0,
  hbl: 1,
  container: 2,
  po: 3,
};

// ----------------------------------------------------------------
// Relevance scoring
// ----------------------------------------------------------------

function getRelevanceRank(query: string, label: string): number {
  const q = query.toLowerCase();
  const l = label.toLowerCase();

  if (l === q) return 0; // exact match
  if (l.startsWith(q)) return 1; // prefix match
  return 2; // contains match
}

// ----------------------------------------------------------------
// Global Hierarchy Search
// ----------------------------------------------------------------

/**
 * Search across MBL, HBL (shipments), Containers, and PO numbers.
 *
 * Uses 4 parallel Supabase ilike queries, merges results in JS,
 * sorts by relevance (exact > prefix > contains) with entity priority
 * tie-breaking, and limits to 10 total results.
 *
 * @param query - Search string (minimum 2 characters)
 * @param accountId - Account UUID for RLS scoping
 * @param accountSlug - Account slug for building navigation hrefs
 */
export async function globalHierarchySearch(
  query: string,
  accountId: string,
  accountSlug: string,
): Promise<HierarchySearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < MIN_QUERY_LENGTH) {
    return [];
  }

  const searchTerm = `%${trimmed}%`;
  const client = getSupabaseServerClient();

  // Run 4 parallel queries
  const [mblResult, hblResult, containerResult, poResult] = await Promise.all([
    // MBL search
    client
      .from('master_bills')
      .select('id, mbl_number, carrier, route')
      .eq('account_id', accountId)
      .ilike('mbl_number', searchTerm)
      .limit(MAX_RESULTS),

    // HBL search (shipments by shipment_number)
    client
      .from('shipments')
      .select('id, shipment_number, po_number, master_bill_id')
      .eq('account_id', accountId)
      .not('shipment_number', 'is', null)
      .ilike('shipment_number', searchTerm)
      .limit(MAX_RESULTS),

    // Container search
    client
      .from('shipment_containers')
      .select('id, container_number, shipment_id')
      .eq('account_id', accountId)
      .ilike('container_number', searchTerm)
      .limit(MAX_RESULTS),

    // PO search (shipments by po_number)
    client
      .from('shipments')
      .select('id, po_number, shipment_number')
      .eq('account_id', accountId)
      .ilike('po_number', searchTerm)
      .limit(MAX_RESULTS),
  ]);

  const results: HierarchySearchResult[] = [];

  // Map MBL results
  if (mblResult.data) {
    for (const mbl of mblResult.data) {
      const routeInfo = mbl.route ? `, ${mbl.route}` : '';
      results.push({
        type: 'mbl',
        id: mbl.id,
        label: mbl.mbl_number,
        subtitle: `MBL — ${mbl.carrier || 'Unknown carrier'}${routeInfo}`,
        badgeColor: 'purple',
        href: `/home/${accountSlug}/shipments/mbl/${mbl.id}`,
      });
    }
  }

  // Map HBL results
  if (hblResult.data) {
    for (const hbl of hblResult.data) {
      results.push({
        type: 'hbl',
        id: hbl.id,
        label: hbl.shipment_number!,
        subtitle: `HBL — ${hbl.po_number || 'No PO'}`,
        badgeColor: 'blue',
        href: `/home/${accountSlug}/shipments/${hbl.id}`,
      });
    }
  }

  // Map Container results — resolve parent shipment numbers
  if (containerResult.data && containerResult.data.length > 0) {
    // Collect unique shipment IDs for subtitle resolution
    const shipmentIds = [
      ...new Set(containerResult.data.map((c) => c.shipment_id)),
    ];

    // Build a map of shipment_id -> shipment_number from HBL results already fetched
    const shipmentNumberMap = new Map<string, string>();
    if (hblResult.data) {
      for (const hbl of hblResult.data) {
        if (hbl.shipment_number) {
          shipmentNumberMap.set(hbl.id, hbl.shipment_number);
        }
      }
    }

    // For any shipment IDs not in the HBL results, do a batch lookup
    const missingIds = shipmentIds.filter((id) => !shipmentNumberMap.has(id));
    if (missingIds.length > 0) {
      const { data: parentShipments } = await client
        .from('shipments')
        .select('id, shipment_number')
        .in('id', missingIds);

      if (parentShipments) {
        for (const s of parentShipments) {
          if (s.shipment_number) {
            shipmentNumberMap.set(s.id, s.shipment_number);
          }
        }
      }
    }

    for (const container of containerResult.data) {
      const parentNumber =
        shipmentNumberMap.get(container.shipment_id) || 'Unknown HBL';
      results.push({
        type: 'container',
        id: container.id,
        label: container.container_number,
        subtitle: `Container on ${parentNumber}`,
        badgeColor: 'gray',
        href: `/home/${accountSlug}/shipments/container/${container.id}`,
      });
    }
  }

  // Map PO results
  if (poResult.data) {
    for (const po of poResult.data) {
      results.push({
        type: 'po',
        id: po.id,
        label: po.po_number!,
        subtitle: `PO — ${po.shipment_number || 'No HBL'}`,
        badgeColor: 'green',
        href: `/home/${accountSlug}/shipments/${po.id}`,
      });
    }
  }

  // Sort by relevance: exact > prefix > contains, then by entity priority
  results.sort((a, b) => {
    const rankA = getRelevanceRank(trimmed, a.label);
    const rankB = getRelevanceRank(trimmed, b.label);

    if (rankA !== rankB) return rankA - rankB;

    return ENTITY_PRIORITY[a.type] - ENTITY_PRIORITY[b.type];
  });

  // Limit to MAX_RESULTS
  return results.slice(0, MAX_RESULTS);
}
