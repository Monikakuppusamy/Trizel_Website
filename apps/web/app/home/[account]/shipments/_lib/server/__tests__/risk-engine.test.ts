/**
 * risk-engine.ts's BR-05 (at-risk) and BR-06 (delayed) determination blocks
 * are commented out inside computeRiskState — the shipments list (table At
 * Risk column, KPIs, tabs, sort) no longer reads is_at_risk/risk_reason; it
 * computes a live tier straight from ETA vs target_delivery_date instead
 * (see computeAtRiskTier in shipment-utils.ts, tested in
 * shipment-utils.test.ts and shipment-queries.at-risk-sort.test.ts).
 *
 * This file now only covers what's still active in risk-engine.ts:
 *   - BR-03: target_delivery_date = order_placement_date + origin_days +
 *     p2p_days + destination_days. Still the input the new live tier
 *     calculation depends on, so it must keep working.
 *   - isAtRisk/riskReason always resolve false/null now, regardless of how
 *     far ETA or "today" are past the target date — documenting the
 *     commented-out state so a future re-enable is an obvious, deliberate
 *     change rather than a silent regression.
 *
 * Both recalculateShipmentRisk (single shipment) and batchRecalculateAccountRisk
 * (whole account) share the same computeRiskState logic, so we exercise both
 * entry points against a minimal in-memory Supabase mock.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));

import {
  recalculateShipmentRisk,
  batchRecalculateAccountRisk,
} from '../risk-engine';

type ShipmentRow = {
  id: string;
  account_id: string;
  order_placement_date: string | null;
  eta: string | null;
  target_delivery_date: string | null;
  target_delivery_date_source: 'system' | 'manual' | 'template';
  status: string;
  is_at_risk: boolean;
  risk_reason: string | null;
};

type ConfigRow = {
  account_id: string;
  origin_days: number;
  p2p_days: number | null;
  destination_days: number;
  risk_threshold_days: number;
};

const ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';

const db: {
  shipments: ShipmentRow[];
  shipment_lead_time_config: ConfigRow[];
  shipment_audit_log: unknown[];
} = { shipments: [], shipment_lead_time_config: [], shipment_audit_log: [] };

function buildSelectChain(table: string) {
  const filters: { field: string; value: unknown; op: 'eq' | 'not-null' | 'gt' }[] = [];
  // batchRecalculateAccountRisk reads with fetchAllRows (TRZ-359): keyset pages of `id > cursor order by id limit n`.
  let orderBy: string | null = null;
  let limit: number | null = null;
  const chain = {
    gt(field: string, value: unknown) {
      filters.push({ field, value, op: 'gt' });
      return chain;
    },
    order(field: string) {
      orderBy = field;
      return chain;
    },
    limit(n: number) {
      limit = n;
      return chain;
    },
    eq(field: string, value: unknown) {
      filters.push({ field, value, op: 'eq' });
      return chain;
    },
    not(field: string, _kind: 'is', value: unknown) {
      if (value === null) filters.push({ field, value: null, op: 'not-null' });
      return chain;
    },
    apply(): unknown[] {
      const rows = ((db as unknown) as Record<string, unknown[]>)[table] ?? [];
      const matched = rows.filter((row) => {
        const r = row as Record<string, unknown>;
        return filters.every((f) => {
          if (f.op === 'eq') return r[f.field] === f.value;
          if (f.op === 'not-null') return r[f.field] !== null;
          if (f.op === 'gt') return String(r[f.field]) > String(f.value);
          return false;
        });
      });
      const sorted = orderBy
        ? [...matched].sort((a, b) =>
            String((a as Record<string, unknown>)[orderBy!]).localeCompare(String((b as Record<string, unknown>)[orderBy!])),
          )
        : matched;
      return limit === null ? sorted : sorted.slice(0, limit);
    },
    single() {
      const matches = chain.apply();
      return Promise.resolve(
        matches.length === 1
          ? { data: matches[0], error: null }
          : { data: null, error: { message: 'not found' } },
      );
    },
    maybeSingle() {
      const matches = chain.apply();
      return Promise.resolve(
        matches.length >= 1
          ? { data: matches[0], error: null }
          : { data: null, error: null },
      );
    },
    then(resolve: (value: { data: unknown[]; error: null }) => void) {
      return resolve({ data: chain.apply(), error: null });
    },
  };
  return chain;
}

function createMockClient() {
  return {
    from(table: string) {
      return {
        select: () => buildSelectChain(table),
        insert(payload: unknown) {
          const arr = ((db as unknown) as Record<string, unknown[]>)[table];
          arr?.push(payload);
          return Promise.resolve({ error: null });
        },
        update(patch: Record<string, unknown>) {
          const filters: { field: string; value: unknown }[] = [];
          const chain = {
            eq(field: string, value: unknown) {
              filters.push({ field, value });
              return chain;
            },
            then(resolve: (value: { error: null }) => void) {
              const arr = ((db as unknown) as Record<string, unknown[]>)[table] ?? [];
              for (const row of arr) {
                const r = row as Record<string, unknown>;
                if (filters.every((f) => r[f.field] === f.value)) {
                  Object.assign(r, patch);
                }
              }
              return resolve({ error: null });
            },
          };
          return chain;
        },
      };
    },
  } as unknown as Parameters<typeof recalculateShipmentRisk>[0];
}

beforeEach(() => {
  db.shipments = [];
  db.shipment_lead_time_config = [
    {
      account_id: ACCOUNT_ID,
      origin_days: 21,
      p2p_days: null,
      destination_days: 7,
      risk_threshold_days: 7,
    },
  ];
  db.shipment_audit_log = [];
  vi.useRealTimers();
});

describe('recalculateShipmentRisk', () => {
  it('still computes target_delivery_date (BR-03) from order_placement_date + lead time config', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-06-29', // + (21 + 0 + 7) days = 2026-07-27
      eta: '2026-08-19',
      target_delivery_date: null,
      target_delivery_date_source: 'system',
      status: 'created',
      is_at_risk: false,
      risk_reason: null,
    });

    const client = createMockClient();
    const result = await recalculateShipmentRisk(client, 's1', ACCOUNT_ID);

    expect(result.targetDeliveryDate).toBe('2026-07-27');
  });

  it('coalesces a null p2p_days to 0 in the BR-03 total', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));

    db.shipment_lead_time_config = [
      {
        account_id: ACCOUNT_ID,
        origin_days: 10,
        p2p_days: null,
        destination_days: 5,
        risk_threshold_days: 7,
      },
    ];
    db.shipments.push({
      id: 's-p2p',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-01-01', // + (10 + 0 + 5) = 2026-01-16
      eta: null,
      target_delivery_date: null,
      target_delivery_date_source: 'system',
      status: 'created',
      is_at_risk: false,
      risk_reason: null,
    });

    const client = createMockClient();
    const result = await recalculateShipmentRisk(client, 's-p2p', ACCOUNT_ID);

    expect(result.targetDeliveryDate).toBe('2026-01-16');
  });

  it('never flags at-risk, even when ETA is far past the target delivery date', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push({
      id: 's2',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-06-29', // target = 2026-07-27
      eta: '2026-08-19', // 23 days past target — used to trigger BR-05
      target_delivery_date: null,
      target_delivery_date_source: 'system',
      status: 'created',
      is_at_risk: false,
      risk_reason: null,
    });

    const client = createMockClient();
    const result = await recalculateShipmentRisk(client, 's2', ACCOUNT_ID);

    expect(result.isAtRisk).toBe(false);
    expect(result.riskReason).toBeNull();
  });

  it('never flags delayed, even when "today" is far past the target delivery date', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push({
      id: 's5',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-01-26', // target = 2026-02-23, long past "today" — used to trigger BR-06
      eta: '2026-02-16',
      target_delivery_date: null,
      target_delivery_date_source: 'system',
      status: 'created',
      is_at_risk: false,
      risk_reason: null,
    });

    const client = createMockClient();
    const result = await recalculateShipmentRisk(client, 's5', ACCOUNT_ID);

    expect(result.isAtRisk).toBe(false);
    expect(result.riskReason).toBeNull();
  });

  it('clears a stale is_at_risk flag from before this change shipped', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push({
      id: 's3',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-03-18',
      eta: '2026-04-30',
      target_delivery_date: null,
      target_delivery_date_source: 'system',
      status: 'delivered',
      is_at_risk: true, // stale flag from before BR-05/BR-06 were disabled
      risk_reason: 'stale reason',
    });

    const client = createMockClient();
    const result = await recalculateShipmentRisk(client, 's3', ACCOUNT_ID);

    expect(result.isAtRisk).toBe(false);
    expect(result.riskReason).toBeNull();
  });

  it('does not overwrite target_delivery_date when the source is manual (bulk upload / milestone edit)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push({
      id: 's-manual',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-06-29', // BR-03 would compute 2026-07-27
      eta: '2026-08-19',
      target_delivery_date: '2026-09-01', // manually set to a different date
      target_delivery_date_source: 'manual',
      status: 'created',
      is_at_risk: false,
      risk_reason: null,
    });

    const client = createMockClient();
    const result = await recalculateShipmentRisk(client, 's-manual', ACCOUNT_ID);

    // The manual value is preserved — BR-03 must not clobber it.
    expect(result.targetDeliveryDate).toBe('2026-09-01');
    const stored = db.shipments.find((s) => s.id === 's-manual')!;
    expect(stored.target_delivery_date).toBe('2026-09-01');
  });
});

describe('batchRecalculateAccountRisk', () => {
  it('recomputes target_delivery_date for every shipment and clears is_at_risk/risk_reason account-wide', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push(
      {
        id: 'open-1',
        account_id: ACCOUNT_ID,
        order_placement_date: '2026-06-29',
        eta: '2026-08-19',
        target_delivery_date: '2026-07-27',
        target_delivery_date_source: 'system',
        status: 'created',
        is_at_risk: false,
        risk_reason: null,
      },
      {
        id: 'delivered-1',
        account_id: ACCOUNT_ID,
        order_placement_date: '2026-03-18',
        eta: '2026-04-30',
        target_delivery_date: '2026-04-15',
        target_delivery_date_source: 'system',
        status: 'delivered',
        is_at_risk: true, // stale flag from before BR-05/BR-06 were disabled
        risk_reason: 'stale reason',
      },
    );

    const client = createMockClient();
    const result = await batchRecalculateAccountRisk(client, ACCOUNT_ID, 'user-1');

    expect(result.updatedCount).toBe(2);

    const open = db.shipments.find((s) => s.id === 'open-1')!;
    expect(open.is_at_risk).toBe(false);
    expect(open.risk_reason).toBeNull();
    expect(open.target_delivery_date).toBe('2026-07-27');

    const delivered = db.shipments.find((s) => s.id === 'delivered-1')!;
    expect(delivered.is_at_risk).toBe(false);
    expect(delivered.risk_reason).toBeNull();
  });

  it('skips target_delivery_date recalculation for shipments with a manual/template source', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-07T00:00:00Z'));

    db.shipments.push({
      id: 'manual-1',
      account_id: ACCOUNT_ID,
      order_placement_date: '2026-06-29', // BR-03 would compute 2026-07-27
      eta: '2026-08-19',
      target_delivery_date: '2026-09-01', // set via bulk Target Delivery Date upload
      target_delivery_date_source: 'manual',
      status: 'created',
      is_at_risk: false,
      risk_reason: null,
    });

    const client = createMockClient();
    await batchRecalculateAccountRisk(client, ACCOUNT_ID, 'user-1');

    const manual = db.shipments.find((s) => s.id === 'manual-1')!;
    expect(manual.target_delivery_date).toBe('2026-09-01');
    // No target_delivery_date audit-log entry should have been written for it.
    expect(
      db.shipment_audit_log.some(
        (entry) =>
          (entry as Record<string, unknown>).shipment_id === 'manual-1' &&
          (entry as Record<string, unknown>).field_name === 'target_delivery_date',
      ),
    ).toBe(false);
  });
});
