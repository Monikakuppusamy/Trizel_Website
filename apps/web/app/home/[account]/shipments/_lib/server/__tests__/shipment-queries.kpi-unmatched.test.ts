/**
 * Regression coverage: KPI tiles must count the same set the list below them shows.
 *
 * getShipmentListData() gates out `po_link_status = 'unmatched'` when the
 * NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS flag is on, but getShipmentKpis() did not.
 * The tiles therefore counted rows the list refused to render — an At Risk tile of 5
 * whose tab filtered to 3, and a Delayed tile of 2 whose tab showed nothing.
 *
 * Pattern mirrors the sibling suites (mock server-only + @kit/supabase/server-client),
 * but records the filters applied to each query builder rather than using an in-memory
 * db — the contract under test is "which filters were applied", not the returned rows.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

// Mutable flag object so each test can drive the toggle.
const { flags } = vi.hoisted(() => ({
  flags: { hideUnmatchedPoShipments: true },
}));

vi.mock('~/config/feature-flags.config', () => ({ default: flags }));

// Scope resolution is orthogonal to the unmatched gate — stub it flat.
vi.mock('../shipment-scope', () => ({
  getShipmentRelationshipIds: vi.fn(async () => []),
  shipmentScopeOr: (accountId: string) => `account_id.eq.${accountId}`,
}));

type RecordedCall = [string, ...unknown[]];

/** Every filter call made against one query builder. */
let recorded: RecordedCall[][] = [];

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

function makeBuilder() {
  const calls: RecordedCall[] = [];
  recorded.push(calls);

  const builder: Record<string, unknown> = {};

  for (const method of CHAIN_METHODS) {
    builder[method] = (...args: unknown[]) => {
      calls.push([method, ...args]);
      return builder;
    };
  }

  // Thenable so `await` / Promise.all resolve the builder like a real PostgREST query.
  builder.then = (resolve: (value: unknown) => unknown) =>
    resolve({ data: [], count: 0, error: null });

  return builder;
}

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({ from: () => makeBuilder() }),
}));

const { getShipmentKpis } = await import('../shipment-queries');

const ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';

/** Did this builder receive the unmatched gate? */
const hasUnmatchedGate = (calls: RecordedCall[]) =>
  calls.some(
    ([method, column, value]) =>
      method === 'neq' && column === 'po_link_status' && value === 'unmatched',
  );

describe('getShipmentKpis — unmatched PO gate', () => {
  beforeEach(() => {
    recorded = [];
    flags.hideUnmatchedPoShipments = true;
  });

  it('applies the unmatched gate to every KPI query when the flag is on', async () => {
    await getShipmentKpis(ACCOUNT_ID);

    // total_active, risk-inputs (eta/target/status, feeds the live at_risk_count
    // and delayed_in_transit tiers), on_time_pct. at_risk_count/delayed_in_transit
    // no longer run their own DB queries — they're computed in JS from the
    // risk-inputs rows via computeAtRiskTier (see shipment-utils.ts).
    expect(recorded).toHaveLength(3);
    expect(recorded.every(hasUnmatchedGate)).toBe(true);
  });

  it('omits the gate entirely when the flag is off', async () => {
    flags.hideUnmatchedPoShipments = false;

    await getShipmentKpis(ACCOUNT_ID);

    expect(recorded).toHaveLength(3);
    expect(recorded.some(hasUnmatchedGate)).toBe(false);
  });

  it('gates the risk-inputs query (eta/target_delivery_date/status) the same as the others', async () => {
    await getShipmentKpis(ACCOUNT_ID);

    // Identify the risk-inputs query by its select columns rather than an
    // is_at_risk/risk_reason filter, since it no longer filters at the DB
    // level — computeAtRiskTier partitions at_risk vs delayed in JS instead.
    const riskInputs = recorded.find((calls) =>
      calls.some(
        ([m, columns]) =>
          m === 'select' &&
          typeof columns === 'string' &&
          columns.includes('eta') &&
          columns.includes('target_delivery_date') &&
          columns.includes('status'),
      ),
    );

    expect(riskInputs).toBeDefined();
    expect(hasUnmatchedGate(riskInputs!)).toBe(true);
  });
});
