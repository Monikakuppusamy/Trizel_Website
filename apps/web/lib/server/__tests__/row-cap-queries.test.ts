/**
 * TRZ-359 · the first ten list queries return their complete result past PostgREST's 1,000-row cap.
 *
 * Each case puts more than 1,000 matching rows behind capped-supabase.ts, which cuts every response at 1,000 as
 * PostgREST does, and asserts the query's answer covers all of them. Before TRZ-359 each of these read one select and
 * stopped at row 1,000, so every assertion below on a count above 1,000 failed (the "control" case shows the cut).
 *
 *   1  shipment KPI tiles (getShipmentKpis): at-risk, delayed and on-time counted over every shipment
 *   2  shipment list, At Risk tab (getShipmentListData): total and pages over every shipment
 *   3  shipment export (exportShipmentsAction): one line per shipment
 *   4  risk scoring (batchRecalculateAccountRisk): every shipment recalculated
 *   5  rate-card lane filter (findRateCardIdsByLaneFilters, used by the vendor and partner lists)
 *   6  partner rate-card list with a carrier filter (getPartnerRateCards)
 *   7  rate-card filter dropdowns (getLanePairFilterOptions)
 *   8  LSP invoice list and its task totals (getLspInvoices)
 *   9  task dashboard list and counts (loadTaskDashboardData), and the pending-tasks card (getTaskSummary)
 *   10 token-usage totals (GET /api/token-usage/[accountId]) and export (GET .../export)
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { type CappedSupabase, cappedSupabase, ids } from './capped-supabase';

vi.mock('server-only', () => ({}));

const state: { db: CappedSupabase } = { db: cappedSupabase({}) };

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => state.db.client,
}));
vi.mock('~/config/feature-flags.config', () => ({
  default: { hideUnmatchedPoShipments: false },
}));
vi.mock('../../../app/home/[account]/shipments/_lib/server/shipment-scope', () => ({
  getShipmentRelationshipIds: async () => [],
  shipmentScopeOr: (accountId: string) => `account_id.eq.${accountId}`,
}));
// The wrappers check sign-in and parse input; the queries under test run inside them.
vi.mock('@kit/next/actions', () => ({ enhanceAction: (fn: unknown) => fn }));
vi.mock('@kit/next/routes', () => ({
  enhanceRouteHandler: (fn: unknown) => fn,
}));
vi.mock('@kit/admin', () => ({ isSuperAdmin: async () => true }));

const ACCOUNT = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-0000000000aa';

const { getShipmentKpis, getShipmentListData } =
  await import('../../../app/home/[account]/shipments/_lib/server/shipment-queries');
const { exportShipmentsAction } =
  await import('../../../app/home/[account]/shipments/_lib/server/export-actions');
const { batchRecalculateAccountRisk } =
  await import('../../../app/home/[account]/shipments/_lib/server/risk-engine');
const { findRateCardIdsByLaneFilters } =
  await import('../../../app/home/[account]/rate-cards/_lib/server/rate-card-lane-filter');
const { getPartnerRateCards } =
  await import('../../../app/home/[account]/rate-cards/_lib/server/rate-card-partner-actions');
const { getLanePairFilterOptions } =
  await import('../../../app/home/[account]/rate-cards/_lib/server/get-lane-pair-filter-options');
const { getLspInvoices } =
  await import('../../../app/home/[account]/invoices/_lib/server/lsp-invoices.loader');
const { loadTaskDashboardData, getTaskSummary } =
  await import('../../../app/home/[account]/tasks/_lib/server/tasks.loader');
const tokenTotals = await import('../../../app/api/token-usage/[accountId]/route');
const tokenExport =
  await import('../../../app/api/token-usage/[accountId]/export/route');

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the wrappers are mocked away; call the inner handler
const call = (fn: unknown, ...args: unknown[]) =>
  (fn as (...a: unknown[]) => any)(...args);

function shipment(
  id: string,
  n: number,
  overrides: Record<string, unknown> = {},
) {
  return {
    id,
    account_id: ACCOUNT,
    po_number: `PO-${n}`,
    shipment_number: `HBL-${n}`,
    container_number: `CONT-${n}`,
    destination_location: 'Melbourne',
    origin_location: 'Shanghai',
    phase: 'in_transit',
    status: 'in_transit',
    etd: '2026-02-01',
    atd: null,
    eta: '2026-03-05', // 5 days before the target: the live tier is at_risk
    ata: null,
    target_delivery_date: '2026-03-10',
    target_delivery_date_source: 'system',
    actual_delivery_date: null,
    order_placement_date: '2026-01-01',
    master_bill_id: null,
    po_link_status: 'matched',
    raw_po_reference: null,
    vendor_relationship_id: null,
    is_at_risk: false,
    risk_reason: null,
    last_modified: `2026-03-01T00:00:${String(n % 60).padStart(2, '0')}Z`,
    created_at: `2026-01-01T00:${String(Math.floor(n / 60) % 60).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}Z`,
    ...overrides,
  };
}

beforeEach(() => {
  state.db = cappedSupabase({});
});

describe('control: the cap itself', () => {
  it('one select over 1,500 shipments returns 1,000: what every query below used to do', async () => {
    state.db = cappedSupabase({
      shipments: ids('s', 1500).map((id, n) => shipment(id, n)),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double
    const { data } = await (state.db.client.from('shipments') as any)
      .select('id')
      .eq('account_id', ACCOUNT);
    expect(data).toHaveLength(1000);
  });
});

describe('1 · shipment KPI tiles', () => {
  it('counts 1,500 at-risk and 300 delayed shipments, and on-time over 1,200 delivered', async () => {
    state.db = cappedSupabase({
      shipments: [
        ...ids('a', 1500).map((id, n) => shipment(id, n)),
        ...ids('d', 300).map((id, n) => shipment(id, n, { eta: '2026-03-25' })), // 15 days late: delayed
        ...ids('v', 1200).map((id, n) =>
          shipment(id, n, {
            status: 'delivered',
            actual_delivery_date: n < 900 ? '2026-03-08' : '2026-03-15', // 900 on time, 300 late
          }),
        ),
      ],
    });

    const kpis = await getShipmentKpis(ACCOUNT);

    expect(kpis.at_risk_count).toBe(1500);
    expect(kpis.delayed_in_transit).toBe(300);
    expect(kpis.on_time_pct).toBe(75);
  });
});

describe('2 · shipment list, At Risk tab', () => {
  it('totals and pages over all 1,500 at-risk shipments, and looks up pick names for the page only', async () => {
    state.db = cappedSupabase({
      shipments: [
        ...ids('a', 1500).map((id, n) => shipment(id, n)),
        ...ids('o', 600).map((id, n) => shipment(id, n, { eta: '2026-02-01' })), // on time: not on the tab
      ],
      po_shipment_links: [],
    });

    const first = await getShipmentListData(ACCOUNT, {
      tab: 'at_risk',
      search: '',
      page: 1,
      pageSize: 50,
    });
    const last = await getShipmentListData(ACCOUNT, {
      tab: 'at_risk',
      search: '',
      page: 30,
      pageSize: 50,
    });

    expect(first.totalCount).toBe(1500);
    expect(first.truncated).toBe(false);
    expect(first.shipments).toHaveLength(50);
    expect(last.shipments).toHaveLength(50); // page 30 exists: rows 1,451-1,500
    // Most recently created first, as the database ordered it before.
    expect(first.shipments[0]!.id).toBe('a-001499');
    // One pick-name lookup per list call, for its 50 rows, not one keyed by all 1,500 ids.
    expect(state.db.requests.po_shipment_links).toBe(2);
  });
});

describe('3 · shipment export', () => {
  it('writes one CSV line per shipment for 1,800 shipments, newest change first', async () => {
    state.db = cappedSupabase({
      shipments: ids('s', 1800).map((id, n) => shipment(id, n)),
      accounts: [{ id: ACCOUNT }],
    });

    const result = await call(
      exportShipmentsAction,
      { accountId: ACCOUNT, format: 'csv', tab: 'all', search: '' },
      { id: USER },
    );

    expect(result.truncated).toBe(false);
    expect(result.rowCount).toBe(1800);
    const lines = (result.data as string)
      .replace(/^\uFEFF/, '')
      .trim()
      .split(/\r?\n/);
    expect(lines).toHaveLength(1801); // header + 1,800
  });
});

describe('4 · risk scoring', () => {
  it('recalculates all 1,200 shipments with an order date', async () => {
    state.db = cappedSupabase({
      shipments: ids('s', 1200).map((id, n) =>
        shipment(id, n, { target_delivery_date: null }),
      ),
      shipment_lead_time_config: [
        {
          id: 'cfg',
          account_id: ACCOUNT,
          origin_days: 10,
          p2p_days: 20,
          destination_days: 5,
          risk_threshold_days: 7,
        },
      ],
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double for SupabaseClient
    const result = await batchRecalculateAccountRisk(
      state.db.client as any,
      ACCOUNT,
      USER,
    );

    expect(result.updatedCount).toBe(1200);
    expect(
      state.db.writes.filter(
        (w) => w.table === 'shipments' && w.op === 'update',
      ),
    ).toHaveLength(1200);
  });
});

describe('5 · rate-card lane filter', () => {
  it('finds all 1,500 rate cards behind 3,000 matching lane pairs', async () => {
    const cards = ids('rc', 1500);
    state.db = cappedSupabase({
      rate_card_lane_pairs: cards.flatMap((card, i) => [
        {
          id: `lp-${String(2 * i).padStart(6, '0')}`,
          rate_card_id: card,
          carrier_id: 'carrier-1',
        },
        {
          id: `lp-${String(2 * i + 1).padStart(6, '0')}`,
          rate_card_id: card,
          carrier_id: 'carrier-1',
        },
      ]),
    });

    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- test double for SupabaseClient
    const { ids: found, truncated } = await findRateCardIdsByLaneFilters(
      state.db.client as any,
      [{ column: 'carrier_id', value: 'carrier-1' }],
      't',
    );

    expect(truncated).toBe(false);
    expect(found.size).toBe(1500);
  });
});

describe('6 · partner rate-card list, carrier filter', () => {
  it('returns all 1,200 matching cards, newest first', async () => {
    const cards = ids('rc', 1200);
    state.db = cappedSupabase({
      rate_cards: cards.map((id, n) => ({
        id,
        account_id: ACCOUNT,
        partner_relationship_id: 'pr-1',
        created_at: `2026-01-01T00:${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}Z`,
      })),
      rate_card_lane_pairs: cards.map((card, i) => ({
        id: `lp-${String(i).padStart(6, '0')}`,
        rate_card_id: card,
        carrier_id: 'carrier-1',
      })),
    });

    const result = await getPartnerRateCards(ACCOUNT, 'pr-1', {
      carrier: 'carrier-1',
    });

    expect(result).toHaveLength(1200);
    expect(result[0]!.id).toBe('rc-001199');
  });

  it('and all 1,100 of a partner without a filter', async () => {
    state.db = cappedSupabase({
      rate_cards: ids('rc', 1100).map((id) => ({
        id,
        account_id: ACCOUNT,
        partner_relationship_id: 'pr-1',
        created_at: '2026-01-01',
      })),
    });
    expect(await getPartnerRateCards(ACCOUNT, 'pr-1')).toHaveLength(1100);
  });
});

describe('7 · rate-card filter dropdowns', () => {
  it('offers an origin and a port first seen after lane pair 1,000', async () => {
    state.db = cappedSupabase({
      rate_card_lane_pairs: ids('lp', 1600).map((id, n) => ({
        id,
        account_id: ACCOUNT,
        origin_location_code: n < 1500 ? 'CNSHA' : 'VNSGN',
        delivery_location_code: 'AUMEL',
        port_of_loading_code: n < 1500 ? 'CNSHA' : 'VNSGN',
        port_of_discharge_code: 'AUMEL',
        container_type_id: null,
      })),
    });

    const options = await getLanePairFilterOptions(ACCOUNT);

    expect(options.origins.map((o) => o.id)).toEqual(['CNSHA', 'VNSGN']);
    expect(
      options.ports.filter((p) => p.type === 'POL').map((p) => p.id),
    ).toEqual(['CNSHA', 'VNSGN']);
  });
});

describe('8 · LSP invoice list', () => {
  it('lists and counts 1,300 invoices with an open task assigned to the LSP', async () => {
    state.db = cappedSupabase(
      {
        vendor_relationships: [],
        invoices: ids('inv', 1300).map((id, n) => ({
          id,
          invoice_number: `INV-${n}`,
          created_at: '2026-03-01',
          account: { id: 'shipper', name: 'Shipper', slug: 'shipper' },
          invoice_comments: [
            {
              id: `t-${id}`,
              is_action_item: true,
              task_status: 'open',
              assignee_user_id: null,
              assignee_account_id: ACCOUNT,
            },
          ],
        })),
      },
      USER,
    );

    const data = await getLspInvoices(ACCOUNT, { paging: { pageSize: 50 } });

    expect(data.truncated).toBe(false);
    expect(data.summary.total_invoices).toBe(1300);
    expect(data.summary.total_open_tasks).toBe(1300);
    expect(data.summary.total_assigned_tasks).toBe(1300);
    expect(data.invoices).toHaveLength(50);
  });
});

describe('9 · tasks', () => {
  const past = '2020-01-01T00:00:00Z';
  const future = '2099-01-01T00:00:00Z';
  const tasks = (accountId: string, count: number) =>
    ids(`t-${accountId}`, count).map((id, n) => ({
      id,
      invoice_id: `inv-${n}`,
      is_action_item: true,
      task_status: 'open',
      due_date: n < 400 ? past : future, // 400 overdue
      created_at: '2026-03-01',
      assignee_user_id: null,
      assignee_account_id: null,
      invoice: {
        id: `inv-${n}`,
        invoice_number: `INV-${n}`,
        status: 'received',
        account_id: accountId,
        accounts: null,
      },
    }));

  it("the dashboard lists and counts all 1,400 of a shipper's tasks, and none of another account's", async () => {
    state.db = cappedSupabase({
      invoice_comments: [
        ...tasks(ACCOUNT, 1400),
        ...tasks('other-account', 200),
      ],
      task_categories: [],
      accounts: [],
    });

    const data = await loadTaskDashboardData(ACCOUNT, 'shipper', USER);

    expect(data.truncated).toBe(false);
    expect(data.totalCount).toBe(1400);
    expect(data.openCount).toBe(1400);
    expect(data.overdueCount).toBe(400);
    expect(data.tasks[0]!.due_date).toBe(past); // due date first, as the query ordered it
  });

  it('the pending-tasks card counts all 1,400 in the database, reading no task rows', async () => {
    state.db = cappedSupabase({
      invoice_comments: [
        ...tasks(ACCOUNT, 1400),
        ...tasks('other-account', 200),
      ],
    });

    const summary = await getTaskSummary(ACCOUNT, 'shipper', USER);

    expect(summary).toEqual({
      openCount: 1400,
      overdueCount: 400,
      dueTodayCount: 0,
    });
  });
});

describe('10 · token usage', () => {
  const now = new Date();
  const thisMonth = new Date(
    now.getFullYear(),
    now.getMonth(),
    1,
    12,
  ).toISOString();
  const usage = (count: number, at: string, prefix: string) =>
    ids(prefix, count).map((id) => ({
      id,
      account_id: ACCOUNT,
      processing_timestamp: at,
      input_tokens: 7,
      output_tokens: 3,
      total_tokens: 10,
      provider: 'gemini',
      invoices: null,
    }));

  it('sums the month over all 2,000 usage rows', async () => {
    state.db = cappedSupabase({ ai_token_usage: usage(2000, thisMonth, 'u') });

    const response = await call(tokenTotals.GET, {
      request: new Request(
        `http://localhost/api/token-usage/${ACCOUNT}?timeRange=month`,
      ),
      user: { id: USER },
      params: { accountId: ACCOUNT },
    });
    const body = await response.json();

    expect(body.current.totalTokens).toBe(20_000);
    expect(body.current.inputTokens).toBe(14_000);
    expect(body.truncated).toBe(false);
  });

  it('exports all 1,500 usage rows', async () => {
    state.db = cappedSupabase({ ai_token_usage: usage(1500, thisMonth, 'u') });

    const response = await call(tokenExport.GET, {
      request: new Request(
        `http://localhost/api/token-usage/${ACCOUNT}/export?format=csv`,
      ),
      user: { id: USER },
      params: { accountId: ACCOUNT },
    });
    const csv = await response.text();

    expect(csv.trim().split('\n')).toHaveLength(1501);
    expect(response.headers.get('X-Export-Truncated')).toBeNull();
  });
});
