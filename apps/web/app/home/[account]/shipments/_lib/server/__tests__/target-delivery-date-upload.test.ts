/**
 * Covers the bulk "Update Target Delivery Dates" upload (HBL + date, matched
 * against shipments.shipment_number). Two concerns:
 *   - parseTargetDeliveryUpload: header detection, per-row validation,
 *     HBL matching (unmatched / duplicate-in-file / duplicate-on-file), and
 *     no-op detection when the uploaded date equals the current one.
 *   - confirmTargetDeliveryUpdate: writes target_delivery_date +
 *     target_delivery_date_source='manual', logs an audit entry, skips
 *     no-op rows, and respects the is_shipment_manageable guard.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: () => undefined }));

import {
  parseTargetDeliveryUpload,
  confirmTargetDeliveryUpdate,
} from '../target-delivery-date-upload';

const ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';

type ShipmentRow = {
  id: string;
  account_id: string;
  shipment_number: string;
  target_delivery_date: string | null;
};

const db: {
  shipments: ShipmentRow[];
  shipment_audit_log: unknown[];
  manageable: Record<string, boolean>;
} = { shipments: [], shipment_audit_log: [], manageable: {} };

function buildSelectChain() {
  const filters: { field: string; value: unknown; op: 'eq' | 'in' }[] = [];
  const chain = {
    eq(field: string, value: unknown) {
      filters.push({ field, value, op: 'eq' });
      return chain;
    },
    in(field: string, values: unknown[]) {
      filters.push({ field, value: values, op: 'in' });
      return chain;
    },
    then(resolve: (v: { data: ShipmentRow[]; error: null }) => void) {
      const rows = db.shipments.filter((row) =>
        filters.every((f) => {
          if (f.op === 'eq') return (row as Record<string, unknown>)[f.field] === f.value;
          if (f.op === 'in')
            return (f.value as unknown[]).includes(
              (row as Record<string, unknown>)[f.field],
            );
          return false;
        }),
      );
      return resolve({ data: rows, error: null });
    },
  };
  return chain;
}

function createMockClient() {
  return {
    from(table: string) {
      return {
        select: () => buildSelectChain(),
        insert(payload: unknown) {
          if (table === 'shipment_audit_log') db.shipment_audit_log.push(payload);
          return Promise.resolve({ error: null });
        },
        update(patch: Record<string, unknown>) {
          const filters: { field: string; value: unknown }[] = [];
          const chain = {
            eq(field: string, value: unknown) {
              filters.push({ field, value });
              return chain;
            },
            then(resolve: (v: { error: null }) => void) {
              for (const row of db.shipments) {
                const r = row as unknown as Record<string, unknown>;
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
    rpc(fn: string, args: { p_shipment_id: string }) {
      if (fn === 'is_shipment_manageable') {
        return Promise.resolve({ data: db.manageable[args.p_shipment_id] ?? true, error: null });
      }
      return Promise.resolve({ data: null, error: null });
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

beforeEach(() => {
  db.shipments = [];
  db.shipment_audit_log = [];
  db.manageable = {};
});

describe('parseTargetDeliveryUpload', () => {
  it('matches a row to its shipment by HBL and flags it for update', async () => {
    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      shipment_number: 'HBL001',
      target_delivery_date: '2026-08-01',
    });

    const csv = 'HBL,Target Delivery Date\nHBL001,2026-09-15\n';
    const client = createMockClient();
    const result = await parseTargetDeliveryUpload(client, {
      accountId: ACCOUNT_ID,
      fileContent: csv,
      fileName: 'test.csv',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({
      status: 'update',
      shipmentId: 's1',
      oldValue: '2026-08-01',
      newValue: '2026-09-15',
    });
    expect(result.summary.updateCount).toBe(1);
  });

  it('flags a no-op row when the uploaded date matches the current one', async () => {
    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      shipment_number: 'HBL001',
      target_delivery_date: '2026-09-15',
    });

    const csv = 'HBL,Target Delivery Date\nHBL001,2026-09-15\n';
    const client = createMockClient();
    const result = await parseTargetDeliveryUpload(client, {
      accountId: ACCOUNT_ID,
      fileContent: csv,
      fileName: 'test.csv',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.rows[0]?.status).toBe('no_change');
    expect(result.summary.noChangeCount).toBe(1);
  });

  it('flags an HBL not found in the account as unmatched', async () => {
    const csv = 'HBL,Target Delivery Date\nHBL999,2026-09-15\n';
    const client = createMockClient();
    const result = await parseTargetDeliveryUpload(client, {
      accountId: ACCOUNT_ID,
      fileContent: csv,
      fileName: 'test.csv',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.rows[0]?.status).toBe('unmatched');
    expect(result.summary.unmatchedCount).toBe(1);
  });

  it('flags duplicate HBLs within the same file as an error, not silently picking one', async () => {
    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      shipment_number: 'HBL001',
      target_delivery_date: null,
    });

    const csv = 'HBL,Target Delivery Date\nHBL001,2026-09-15\nHBL001,2026-10-01\n';
    const client = createMockClient();
    const result = await parseTargetDeliveryUpload(client, {
      accountId: ACCOUNT_ID,
      fileContent: csv,
      fileName: 'test.csv',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.rows.every((r) => r.status === 'duplicate')).toBe(true);
    expect(result.summary.duplicateCount).toBe(2);
  });

  it('rejects a row with a missing or invalid date as an error', async () => {
    const csv = 'HBL,Target Delivery Date\nHBL001,not-a-date\n';
    const client = createMockClient();
    const result = await parseTargetDeliveryUpload(client, {
      accountId: ACCOUNT_ID,
      fileContent: csv,
      fileName: 'test.csv',
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.rows[0]?.status).toBe('error');
  });

  it('rejects a file with unrecognized headers', async () => {
    const csv = 'Foo,Bar\n1,2\n';
    const client = createMockClient();
    const result = await parseTargetDeliveryUpload(client, {
      accountId: ACCOUNT_ID,
      fileContent: csv,
      fileName: 'test.csv',
    });

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.error).toBe('invalid_headers');
  });
});

describe('confirmTargetDeliveryUpdate', () => {
  it('updates target_delivery_date, marks the source manual, and logs an audit entry', async () => {
    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      shipment_number: 'HBL001',
      target_delivery_date: '2026-08-01',
    });

    const client = createMockClient();
    const result = await confirmTargetDeliveryUpdate(client, { id: 'user-1' }, {
      accountId: ACCOUNT_ID,
      rows: [
        {
          shipmentId: 's1',
          shipmentNumber: 'HBL001',
          oldValue: '2026-08-01',
          newValue: '2026-09-15',
        },
      ],
    });

    expect(result.updatedCount).toBe(1);
    expect(result.errorCount).toBe(0);

    const stored = db.shipments.find((s) => s.id === 's1') as unknown as Record<
      string,
      unknown
    >;
    expect(stored.target_delivery_date).toBe('2026-09-15');
    expect(stored.target_delivery_date_source).toBe('manual');

    expect(db.shipment_audit_log).toHaveLength(1);
    expect(db.shipment_audit_log[0]).toMatchObject({
      shipment_id: 's1',
      field_name: 'target_delivery_date',
      old_value: '2026-08-01',
      new_value: '2026-09-15',
      change_source: 'manual',
    });
  });

  it('skips a row where old and new values are identical (no-op)', async () => {
    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      shipment_number: 'HBL001',
      target_delivery_date: '2026-09-15',
    });

    const client = createMockClient();
    const result = await confirmTargetDeliveryUpdate(client, { id: 'user-1' }, {
      accountId: ACCOUNT_ID,
      rows: [
        {
          shipmentId: 's1',
          shipmentNumber: 'HBL001',
          oldValue: '2026-09-15',
          newValue: '2026-09-15',
        },
      ],
    });

    expect(result.updatedCount).toBe(0);
    expect(result.skippedCount).toBe(1);
    expect(db.shipment_audit_log).toHaveLength(0);
  });

  it('records an error and skips the write when the shipment is not manageable', async () => {
    db.shipments.push({
      id: 's1',
      account_id: ACCOUNT_ID,
      shipment_number: 'HBL001',
      target_delivery_date: '2026-08-01',
    });
    db.manageable['s1'] = false;

    const client = createMockClient();
    const result = await confirmTargetDeliveryUpdate(client, { id: 'user-1' }, {
      accountId: ACCOUNT_ID,
      rows: [
        {
          shipmentId: 's1',
          shipmentNumber: 'HBL001',
          oldValue: '2026-08-01',
          newValue: '2026-09-15',
        },
      ],
    });

    expect(result.updatedCount).toBe(0);
    expect(result.errorCount).toBe(1);
    const stored = db.shipments.find((s) => s.id === 's1')!;
    expect(stored.target_delivery_date).toBe('2026-08-01'); // unchanged
  });
});
