/**
 * Regression coverage for the live At Risk tier calculation as wired through
 * getShipmentListData / getShipmentKpis: the column sort (sortBy: 'at_risk'),
 * the At Risk/Delayed tab filters, and the KPI counts. None of these read a
 * real DB column anymore — the old risk-engine.ts BR-05/BR-06 calculation
 * (is_at_risk/risk_reason) is commented out, and computeAtRiskTier() derives
 * the tier live from eta/target_delivery_date/status instead (see
 * shipment-utils.ts). All of these therefore go through the in-memory
 * filter/sort path (see needsInMemoryProcessing in shipment-queries.ts).
 *
 * Pattern mirrors shipment-queries.kpi-unmatched.test.ts: a generic thenable
 * query-builder mock, dispatched by table name so 'shipments' returns sample
 * rows while the MBL/pick-name lookups return empty results (out of scope
 * for this test).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('~/config/feature-flags.config', () => ({
  default: { hideUnmatchedPoShipments: false },
}));

vi.mock('../shipment-scope', () => ({
  getShipmentRelationshipIds: vi.fn(async () => []),
  shipmentScopeOr: (accountId: string) => `account_id.eq.${accountId}`,
}));

const TARGET = '2026-03-10';

// bufferDays = target - eta, default threshold = 7 days (AT_RISK_THRESHOLD_DAYS):
//   s1: bufferDays = 18 -> on_time
//   s2: bufferDays = 5  -> at_risk
//   s3: bufferDays = -15 -> delayed
const SAMPLE_SHIPMENTS = [
  {
    id: 's1-on-time',
    po_number: 'PO-1',
    shipment_number: 'HBL-1',
    container_number: 'CONT-1',
    destination_location: 'Melbourne',
    phase: 'in_transit',
    etd: '2026-02-01',
    atd: null,
    eta: '2026-02-20',
    ata: null,
    target_delivery_date: TARGET,
    status: 'in_transit',
    order_placement_date: '2026-01-01',
    master_bill_id: null,
    po_link_status: 'matched',
    raw_po_reference: null,
    vendor_relationship_id: null,
  },
  {
    id: 's2-at-risk',
    po_number: 'PO-2',
    shipment_number: 'HBL-2',
    container_number: 'CONT-2',
    destination_location: 'Sydney',
    phase: 'in_transit',
    etd: '2026-02-01',
    atd: null,
    eta: '2026-03-05',
    ata: null,
    target_delivery_date: TARGET,
    status: 'in_transit',
    order_placement_date: '2026-01-01',
    master_bill_id: null,
    po_link_status: 'matched',
    raw_po_reference: null,
    vendor_relationship_id: null,
  },
  {
    id: 's3-delayed',
    po_number: 'PO-3',
    shipment_number: 'HBL-3',
    container_number: 'CONT-3',
    destination_location: 'Brisbane',
    phase: 'in_transit',
    etd: '2026-02-01',
    atd: null,
    eta: '2026-03-25',
    ata: null,
    target_delivery_date: TARGET,
    status: 'in_transit',
    order_placement_date: '2026-01-01',
    master_bill_id: null,
    po_link_status: 'matched',
    raw_po_reference: null,
    vendor_relationship_id: null,
  },
];

const CHAIN_METHODS = [
  'select',
  'or',
  'neq',
  'eq',
  'not',
  'like',
  'gte',
  'lte',
  'ilike',
  'in',
  'order',
  'range',
  // fetchAllRows (TRZ-359) pages with `gt('id', cursor)` and `limit(n)`.
  'gt',
  'limit',
] as const;

function makeBuilder(table: string) {
  const builder: Record<string, unknown> = {};

  for (const method of CHAIN_METHODS) {
    builder[method] = () => builder;
  }

  builder.then = (resolve: (value: unknown) => unknown) => {
    if (table === 'shipments') {
      return resolve({ data: SAMPLE_SHIPMENTS, count: SAMPLE_SHIPMENTS.length, error: null });
    }
    // master_bills, po_shipment_links, purchase_orders — not under test here.
    return resolve({ data: [], count: 0, error: null });
  };

  return builder;
}

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ from: (table: string) => makeBuilder(table) }),
}));

const { getShipmentListData, getShipmentKpis } = await import('../shipment-queries');

const ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';

describe('getShipmentListData — at_risk sort', () => {
  it('sorts delayed -> at risk -> on time by default (descending)', async () => {
    const result = await getShipmentListData(ACCOUNT_ID, {
      tab: 'all',
      search: '',
      page: 1,
      pageSize: 50,
      sortBy: 'at_risk',
      sortDirection: 'desc',
    });

    expect(result.shipments.map((s) => s.id)).toEqual([
      's3-delayed',
      's2-at-risk',
      's1-on-time',
    ]);
  });

  it('reverses to on time -> at risk -> delayed when ascending', async () => {
    const result = await getShipmentListData(ACCOUNT_ID, {
      tab: 'all',
      search: '',
      page: 1,
      pageSize: 50,
      sortBy: 'at_risk',
      sortDirection: 'asc',
    });

    expect(result.shipments.map((s) => s.id)).toEqual([
      's1-on-time',
      's2-at-risk',
      's3-delayed',
    ]);
  });
});

describe('getShipmentListData — At Risk / Delayed tabs', () => {
  it('the at_risk tab only returns the live at_risk-tier shipment', async () => {
    const result = await getShipmentListData(ACCOUNT_ID, {
      tab: 'at_risk',
      search: '',
      page: 1,
      pageSize: 50,
    });

    expect(result.shipments.map((s) => s.id)).toEqual(['s2-at-risk']);
  });

  it('the delayed tab only returns the live delayed-tier shipment', async () => {
    const result = await getShipmentListData(ACCOUNT_ID, {
      tab: 'delayed',
      search: '',
      page: 1,
      pageSize: 50,
    });

    expect(result.shipments.map((s) => s.id)).toEqual(['s3-delayed']);
  });
});

describe('getShipmentKpis — live at_risk_count / delayed_in_transit', () => {
  it('counts at_risk and delayed shipments via the live tier, not a stored column', async () => {
    const kpis = await getShipmentKpis(ACCOUNT_ID);

    expect(kpis.at_risk_count).toBe(1);
    expect(kpis.delayed_in_transit).toBe(1);
  });
});
