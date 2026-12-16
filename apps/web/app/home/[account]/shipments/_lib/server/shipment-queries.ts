import { filterContains } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Tables, type Database } from '~/lib/database.types';
import featureFlagsConfig from '~/config/feature-flags.config';
import { compareNullable, fetchAllRows } from '~/lib/server/fetch-all-rows';
import { computeAtRiskTier, getAtRiskSortScore } from '../shipment-utils';
import { getShipmentRelationshipIds, shipmentScopeOr } from './shipment-scope';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export type ShipmentRow = Tables<'shipments'>;

export type ShipmentPhaseTab = 'all' | 'at_risk' | 'origin' | 'in_transit' | 'final_mile' | 'delayed' | 'delivered';

export interface ShipmentListItem {
  id: string;
  po_number: string | null;
  po_link_status: Database['public']['Enums']['shipment_po_link_status'];
  raw_po_reference: string | null;
  pick_name: string | null; // store/replen name(s) from linked purchase order(s), comma-joined if multiple
  shipment_number: string | null;
  mbl_number: string | null;
  master_bill_id: string | null;
  container_number: string | null;
  destination_location: string | null;
  phase: ShipmentRow['phase'];
  status: ShipmentRow['status'];
  etd: string | null;
  atd: string | null;
  eta: string | null;
  ata: string | null;
  target_delivery_date: string | null;
  vendor_relationship_id: string | null; // set when shared with a counterparty (Model 2)
  last_modified: string | null; // maintained by the shipments_update_last_modified trigger
}

export interface ShipmentKpis {
  total_active: number;          // count where status != 'completed'
  at_risk_count: number;         // count where computeAtRiskTier(...) === 'at_risk' (live, not stored)
  delayed_in_transit: number;    // count where computeAtRiskTier(...) === 'delayed' (live, not stored)
  on_time_pct: number | null;    // % where actual_delivery_date <= target_delivery_date, null if no data
}

export interface ShipmentListFilters {
  tab: ShipmentPhaseTab;
  search: string; // matches po_number, shipment_number, container_number
  // NOTE: vessel name search is not supported — no vessel_name column exists in the shipments schema.
  // The shipment_number field stores the HBL number, not vessel name.
  // Vessel name search is deferred to a future phase when a dedicated vessel_name column is added.
  page: number; // 1-based
  pageSize: number; // default 50
  // Filter panel options
  destinationFilter?: string;
  lspFilter?: string | null; // vendor_relationship_id — filters to shipments shared with this LSP
  dateFrom?: string; // ETA from (ISO date)
  dateTo?: string; // ETA to (ISO date)
  // Column sort — when unset, defaults to created_at desc (most recently created/updated first).
  // 'at_risk' sorts by tier (delayed -> at risk -> on time) then by ETA-vs-target gap within a
  // tier — see getAtRiskSortScore. It's not a real DB column, so it always uses the in-memory path.
  sortBy?: 'eta' | 'etd' | 'at_risk' | null;
  sortDirection?: 'asc' | 'desc' | null;
}

export interface ShipmentListData {
  kpis: ShipmentKpis;
  shipments: ShipmentListItem[];
  totalCount: number;
  page: number;
  pageSize: number;
  /**
   * TRZ-359 · true when the At Risk / Delayed / at-risk-sorted path read the most rows it reads in one request
   * (fetchAllRows' ceiling) and stopped, so totalCount and the list cover only those rows. The screen says so.
   */
  truncated: boolean;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

/**
 * Fetch MBL numbers for a batch of shipments by their master_bill_id values.
 * Returns a Map of master_bill_id -> mbl_number.
 * This avoids FK JOIN syntax which triggers RLS evaluation errors on master_bills.
 */

/**
 * Config toggle (NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS): when on, shipments whose
 * PO reference never resolved to a real PO are hidden from the main list. Every count
 * rendered alongside that list must gate on the same set, or a KPI tile reads higher
 * than the rows its tab filters to. Does not affect the dedicated Unmatched POs
 * resolution page, which queries independently.
 */
function hideUnmatched<T extends { neq(column: string, value: string): T }>(query: T): T {
  return featureFlagsConfig.hideUnmatchedPoShipments
    ? query.neq('po_link_status', 'unmatched')
    : query;
}

async function fetchMblNumbers(
  client: ReturnType<typeof getSupabaseServerClient>,
  shipments: Array<{ master_bill_id: string | null }>,
  accountId: string,
): Promise<Map<string, string>> {
  const mblIds = [...new Set(shipments.filter(s => s.master_bill_id).map(s => s.master_bill_id!))];
  if (mblIds.length === 0) return new Map();
  const { data: mblData } = await (client as any).from('master_bills').select('id, mbl_number').eq('account_id', accountId).in('id', mblIds);
  return new Map((mblData ?? []).map((m: any) => [m.id, m.mbl_number]));
}

/**
 * Fetch the "Pick Name" (store/replen name) for a batch of shipments via the
 * po_shipment_links junction table. A shipment can carry goods from multiple
 * POs (D-15), so multiple store names are joined with ", ". Relies on RLS
 * (not an account_id filter) so cross-account (Model 2) links resolve too —
 * mirrors how shipments themselves are scoped via shipmentScopeOr.
 */
async function fetchPickNames(
  client: ReturnType<typeof getSupabaseServerClient>,
  shipmentIds: string[],
): Promise<Map<string, string>> {
  if (shipmentIds.length === 0) return new Map();

  const { data: links } = await (client as any)
    .from('po_shipment_links')
    .select('shipment_id, purchase_order_id')
    .in('shipment_id', shipmentIds);

  const poIds = [...new Set((links ?? []).map((l: any) => l.purchase_order_id as string))];
  if (poIds.length === 0) return new Map();

  const { data: purchaseOrders } = await (client as any)
    .from('purchase_orders')
    .select('id, store_name')
    .in('id', poIds);

  const storeNameById = new Map<string, string>(
    (purchaseOrders ?? [])
      .filter((po: any) => po.store_name)
      .map((po: any) => [po.id, po.store_name as string]),
  );

  const pickNamesByShipment = new Map<string, string>();
  for (const link of links ?? []) {
    const storeName = storeNameById.get(link.purchase_order_id);
    if (!storeName) continue;
    const existing = pickNamesByShipment.get(link.shipment_id);
    pickNamesByShipment.set(
      link.shipment_id,
      existing ? `${existing}, ${storeName}` : storeName,
    );
  }
  return pickNamesByShipment;
}

// ----------------------------------------------------------------
// Query functions
// ----------------------------------------------------------------

/**
 * Fetch KPI card data for an account.
 * - total_active: shipments where status != 'completed'
 * - at_risk_count / delayed_in_transit: computed live via computeAtRiskTier() from each
 *   shipment's eta/target_delivery_date/status — not read from the (now-frozen, see
 *   risk-engine.ts) is_at_risk/risk_reason columns. Requires fetching rows rather than a
 *   DB-level count, since the tier isn't a real column.
 * - on_time_pct: percentage of delivered shipments where actual_delivery_date <= target_delivery_date
 */
export async function getShipmentKpis(accountId: string): Promise<ShipmentKpis> {
  const client = getSupabaseServerClient();

  // Cross-account party scope: own shipments + those linked via a relationship.
  const relIds = await getShipmentRelationshipIds(client, accountId);
  const scope = shipmentScopeOr(accountId, relIds);

  // Run all KPI queries in parallel for performance.
  // Each is wrapped in hideUnmatched() so the tiles count the same set the list shows.
  // TRZ-359: the two row reads go through fetchAllRows, which pages past PostgREST's 1,000-row cap; a single select
  // stopped at row 1,000 and every tile computed from it undercounted. A failed read logs and counts as no rows, as
  // the single select did when it returned an error.
  const readAll = async <Row extends { id: string }>(label: string, build: Parameters<typeof fetchAllRows<Row>>[0]) => {
    try {
      const result = await fetchAllRows<Row>(build, { label });
      if (result.truncated) console.warn(`[shipment-kpis] ${label} stopped at ${result.rows.length} rows; the tile is a lower bound`);
      return result.rows;
    } catch (error) {
      console.error(`[shipment-kpis] ${label} failed`, error);
      return [];
    }
  };

  const [totalActiveResult, riskInputs, deliveredShipments] = await Promise.all([
    // total_active: status != 'completed'
    hideUnmatched(
      client
        .from('shipments')
        .select('*', { count: 'exact', head: true })
        .or(scope)
        .neq('status', 'completed'),
    ),

    // Raw inputs for the live At Risk tier calculation (computeAtRiskTier already
    // exempts delivered/completed to 'on_time', so no status filter needed here).
    readAll<{ id: string; eta: string | null; target_delivery_date: string | null; status: ShipmentRow['status'] }>(
      'risk-inputs',
      () => hideUnmatched(client.from('shipments').select('id, eta, target_delivery_date, status').or(scope)),
    ),

    // on_time_pct: fetch delivered shipments that have both delivery dates for comparison
    readAll<{ id: string; actual_delivery_date: string | null; target_delivery_date: string | null }>(
      'on-time',
      () =>
        hideUnmatched(
          client
            .from('shipments')
            .select('id, actual_delivery_date, target_delivery_date')
            .or(scope)
            .not('actual_delivery_date', 'is', null)
            .not('target_delivery_date', 'is', null),
        ),
    ),
  ]);

  // Compute on-time percentage from the fetched rows
  let onTimePct: number | null = null;
  if (deliveredShipments.length > 0) {
    const onTime = deliveredShipments.filter(
      (s) => s.actual_delivery_date! <= s.target_delivery_date!,
    ).length;
    onTimePct = Math.round((onTime / deliveredShipments.length) * 100);
  }

  // Compute at_risk_count / delayed_in_transit live from the raw eta/target/status rows.
  let atRiskCount = 0;
  let delayedCount = 0;
  for (const s of riskInputs) {
    const tier = computeAtRiskTier(s.eta, s.target_delivery_date, s.status);
    if (tier === 'at_risk') atRiskCount++;
    else if (tier === 'delayed') delayedCount++;
  }

  return {
    total_active: totalActiveResult.count ?? 0,
    at_risk_count: atRiskCount,
    delayed_in_transit: delayedCount,
    on_time_pct: onTimePct,
  };
}

/**
 * Fetch a paginated, filtered list of shipments for the list page.
 *
 * In-memory filter/sort strategy:
 * - The At Risk tier and sort score are computed values, not DB columns.
 * - When neither the At Risk/Delayed tab nor an 'at_risk' sort is active: standard
 *   DB-level pagination (fast path, O(page_size)).
 * - When either IS active: fetch all matching rows, filter/sort in JS, then slice for
 *   pagination. This is acceptable for Phase 1 given the typical account row count. A
 *   future phase can add a DB view with these as computed columns to move this back to
 *   the DB fast path.
 *
 * RLS enforcement: account_id scoping combined with Supabase RLS ensures zero cross-account leakage.
 */
export async function getShipmentListData(
  accountId: string,
  filters: ShipmentListFilters,
): Promise<ShipmentListData> {
  const client = getSupabaseServerClient();
  const {
    tab,
    search,
    page,
    pageSize,
    destinationFilter,
    lspFilter,
    dateFrom,
    dateTo,
    sortBy,
    sortDirection,
  } = filters;

  // Cross-account party scope: own shipments + those linked via a relationship.
  const relIds = await getShipmentRelationshipIds(client, accountId);

  // Build base query — note: no .range() and no order yet, applied per path below.
  // hideUnmatched() is shared with getShipmentKpis so the tiles and this list
  // can never drift onto different row sets again. A function, because the in-memory
  // path reads the same filtered query once per page (TRZ-359, fetchAllRows).
  const buildFilteredQuery = () => {
    let query = hideUnmatched(
      client
        .from('shipments')
        .select(
          'id, po_number, shipment_number, container_number, destination_location, phase, etd, atd, eta, ata, target_delivery_date, status, order_placement_date, master_bill_id, po_link_status, raw_po_reference, vendor_relationship_id, last_modified, created_at',
          { count: 'exact' },
        )
        .or(shipmentScopeOr(accountId, relIds)),
    );

    // Tab filter
    if (tab === 'all') {
      // Active Shipments: exclude delivered and completed — those live in the Delivered tab
      query = query.not('status', 'in', '("delivered","completed")');
    } else if (tab === 'at_risk' || tab === 'delayed') {
      // Live tier (computeAtRiskTier), not a real column — no DB-level filter applied
      // here. Handled below in the in-memory path (see needsInMemoryProcessing).
    } else if (tab === 'delivered') {
      // Delivered tab: completed and delivered statuses
      query = query.in('status', ['delivered', 'completed']);
    } else if (tab === 'origin') {
      query = query.eq('phase', 'origin');
    } else if (tab === 'in_transit') {
      query = query.eq('phase', 'in_transit');
    } else if (tab === 'final_mile') {
      query = query.eq('phase', 'final_mile');
    }

    // Search filter (across po_number, shipment_number, container_number)
    // NOTE: vessel_name search is not supported — no vessel_name column in the schema.
    // See ShipmentListFilters.search comment above for details.
    if (search.trim()) {
      query = query.or(
        `po_number.ilike.${filterContains(search)},shipment_number.ilike.${filterContains(search)},container_number.ilike.${filterContains(search)}`,
      );
    }

    // Destination filter
    if (destinationFilter?.trim()) {
      query = query.ilike('destination_location', `%${destinationFilter.trim()}%`);
    }

    // LSP filter — scoped to a single vendor_relationship_id (see getLspFilterOptions)
    if (lspFilter) {
      query = query.eq('vendor_relationship_id', lspFilter);
    }

    // ETA date range filters
    if (dateFrom) query = query.gte('eta', dateFrom);
    if (dateTo) query = query.lte('eta', dateTo);

    return query;
  };

  let items: ShipmentListItem[];
  let totalCount: number;
  let truncated = false;

  // The At Risk tier and the at-risk sort score are computed values, not DB
  // columns, so either being active forces the in-memory path (fetch all
  // matching rows, filter/sort in JS, then slice) — see strategy comment above.
  const needsInMemoryProcessing =
    sortBy === 'at_risk' || tab === 'at_risk' || tab === 'delayed';

  if (!needsInMemoryProcessing) {
    // ---- Fast path: standard DB pagination ----
    // Sort: ETA/ETD column sort applies at the DB level; otherwise most recently created first.
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const sorted =
      sortBy === 'eta' || sortBy === 'etd'
        ? buildFilteredQuery().order(sortBy, { ascending: sortDirection === 'asc' })
        : buildFilteredQuery().order('created_at', { ascending: false });
    const { data, count, error } = await sorted.range(from, to);

    if (error) {
      console.error('Error fetching shipments:', error);
      throw new Error('Failed to fetch shipments');
    }

    const mblMap = await fetchMblNumbers(client as any, data ?? [], accountId);
    const pickNameMap = await fetchPickNames(client as any, (data ?? []).map(s => s.id));

    items = (data ?? []).map(s => ({
      id: s.id,
      po_number: s.po_number,
      po_link_status: s.po_link_status,
      raw_po_reference: s.raw_po_reference,
      pick_name: pickNameMap.get(s.id) ?? null,
      shipment_number: s.shipment_number,
      mbl_number: mblMap.get(s.master_bill_id ?? '') ?? null,
      master_bill_id: s.master_bill_id,
      container_number: s.container_number,
      destination_location: s.destination_location,
      phase: s.phase,
      status: s.status,
      etd: s.etd,
      atd: s.atd,
      eta: s.eta,
      ata: s.ata,
      target_delivery_date: s.target_delivery_date,
      vendor_relationship_id: s.vendor_relationship_id ?? null,
      last_modified: s.last_modified ?? null,
    }));
    totalCount = count ?? 0;
  } else {
    // ---- In-memory path: fetch all matching rows, filter/sort in JS, then slice ----
    // See strategy comment above for why this is done in application code.
    // TRZ-359: every matching row, read past PostgREST's 1,000-row cap by fetchAllRows (keyset by id), then put back
    // into the order the database used to give: ETA/ETD when sorted by them, otherwise most recently created first.
    // A single select used to stop at row 1,000, so the At Risk and Delayed tabs missed shipments and their counts.
    let data: Awaited<ReturnType<typeof buildFilteredQuery>>['data'] & object;
    try {
      const result = await fetchAllRows(buildFilteredQuery, { label: 'shipment-list:in-memory' });
      data = result.rows;
      truncated = result.truncated;
    } catch (error) {
      console.error('Error fetching shipments for in-memory processing:', error);
      throw new Error('Failed to fetch shipments');
    }

    if (sortBy === 'eta' || sortBy === 'etd') {
      const ascending = sortDirection === 'asc';
      data.sort((a, b) => compareNullable(a[sortBy], b[sortBy], ascending));
    } else {
      data.sort((a, b) => compareNullable(a.created_at, b.created_at, false));
    }

    let allMapped: ShipmentListItem[] = data.map(s => ({
      id: s.id,
      po_number: s.po_number,
      po_link_status: s.po_link_status,
      raw_po_reference: s.raw_po_reference,
      pick_name: null, // filled in below for the page shown, not for every row
      shipment_number: s.shipment_number,
      mbl_number: null, // likewise
      master_bill_id: s.master_bill_id,
      container_number: s.container_number,
      destination_location: s.destination_location,
      phase: s.phase,
      status: s.status,
      etd: s.etd,
      atd: s.atd,
      eta: s.eta,
      ata: s.ata,
      target_delivery_date: s.target_delivery_date,
      vendor_relationship_id: s.vendor_relationship_id ?? null,
      last_modified: s.last_modified ?? null,
    }));

    // At Risk / Delayed tabs: filter to the live tier (see needsInMemoryProcessing above).
    if (tab === 'at_risk') {
      allMapped = allMapped.filter(
        item => computeAtRiskTier(item.eta, item.target_delivery_date, item.status) === 'at_risk',
      );
    } else if (tab === 'delayed') {
      allMapped = allMapped.filter(
        item => computeAtRiskTier(item.eta, item.target_delivery_date, item.status) === 'delayed',
      );
    }

    // At Risk sort: tier (delayed -> at risk -> on time) then target-vs-ETA buffer within a tier.
    // Default direction (desc) surfaces the most at-risk shipments first; asc reverses it.
    if (sortBy === 'at_risk') {
      const ascending = sortDirection === 'asc';
      allMapped = [...allMapped].sort((a, b) => {
        const scoreA = getAtRiskSortScore(a.eta, a.target_delivery_date, a.status);
        const scoreB = getAtRiskSortScore(b.eta, b.target_delivery_date, b.status);
        return ascending ? scoreA - scoreB : scoreB - scoreA;
      });
    }

    totalCount = allMapped.length;
    const from = (page - 1) * pageSize;
    const pageItems = allMapped.slice(from, from + pageSize);

    // MBL numbers and pick names only for the rows on this page: a lookup keyed by every matching shipment id
    // overflowed the request URL and hit the same 1,000-row cap.
    const mblMap = await fetchMblNumbers(client as any, pageItems, accountId);
    const pickNameMap = await fetchPickNames(client as any, pageItems.map(s => s.id));
    items = pageItems.map(item => ({
      ...item,
      pick_name: pickNameMap.get(item.id) ?? null,
      mbl_number: mblMap.get(item.master_bill_id ?? '') ?? null,
    }));
  }

  // Fetch KPIs in parallel with the main query (already awaited above, so just call it here)
  const kpis = await getShipmentKpis(accountId);

  return {
    kpis,
    shipments: items,
    totalCount,
    page,
    pageSize,
    truncated,
  };
}

/**
 * Fetch the lead time config for an account.
 * Returns null if no config has been created yet (auto-created on first settings access).
 */
export async function getLeadTimeConfig(accountId: string) {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('shipment_lead_time_config')
    .select('*')
    .eq('account_id', accountId)
    .maybeSingle();

  if (error) throw error;
  return data;
}
