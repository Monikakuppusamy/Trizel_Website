/**
 * Phase 50 (Plan 50-02) — Tests for audit-trail-helpers.
 *
 * Behaviors covered (per plan):
 *   1. diffFields returns [] when no fields differ
 *   2. diffFields returns one FieldChange per differing field, ignores fields not in `fields` arg
 *   3. diffFields skips fields with `undefined` new values (partial-update semantics)
 *   4. writeUserCorrectionAudit returns early when changes is empty (no DB write)
 *   5. writeUserCorrectionAudit inserts one row per change with is_user_correction=true
 *      and changed_data = {field, old_value, new_value}
 *   6. getCorrectedFieldsForInvoice keys by field name; keeps LATEST correction per field
 *   7. getCorrectedFieldsForInvoice handles both per-field {field, old_value, new_value}
 *      AND legacy {old:{}, new:{}} shapes
 *   8. correctedFieldsToRecord(map) returns Record with same key/value pairs (W-03)
 *   9. correctedFieldsToRecord(new Map()) returns empty object {} (W-03 edge case)
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import {
  diffFields,
  writeUserCorrectionAudit,
  getCorrectedFieldsForInvoice,
  correctedFieldsToRecord,
  type FieldChange,
  type CorrectionMeta,
} from '../audit-trail-helpers';

// -- helpers -----------------------------------------------------------

function makeAuditInsertMock() {
  const insert = vi.fn().mockResolvedValue({ data: null, error: null });
  const from = vi.fn().mockReturnValue({ insert });
  const client = { from } as unknown as Parameters<
    typeof writeUserCorrectionAudit
  >[0];
  return { client, from, insert };
}

function makeAuditReadMock(
  auditRows: Array<{
    changed_data: unknown;
    timestamp: string;
    user_id: string | null;
  }>,
  accountRows: Array<{ id: string; email: string | null }> = [],
) {
  // Chainable .from('invoice_audit_trail').select(...).eq(...).eq(...).order(...)
  // Chainable .from('accounts').select(...).in(...)
  const fromCalls: string[] = [];

  const auditOrder = vi.fn().mockResolvedValue({
    data: auditRows,
    error: null,
  });
  const auditEq2 = vi.fn().mockReturnValue({ order: auditOrder });
  const auditEq1 = vi.fn().mockReturnValue({ eq: auditEq2 });
  const auditSelect = vi.fn().mockReturnValue({ eq: auditEq1 });

  const accountIn = vi
    .fn()
    .mockResolvedValue({ data: accountRows, error: null });
  const accountSelect = vi.fn().mockReturnValue({ in: accountIn });

  const from = vi.fn((table: string) => {
    fromCalls.push(table);
    if (table === 'invoice_audit_trail') {
      return { select: auditSelect };
    }
    if (table === 'accounts') {
      return { select: accountSelect };
    }
    throw new Error(`Unexpected from(${table})`);
  });

  const client = { from } as unknown as Parameters<
    typeof getCorrectedFieldsForInvoice
  >[0];

  return { client, from, fromCalls, auditOrder, auditEq1, auditEq2, accountIn };
}

// -- diffFields --------------------------------------------------------

describe('diffFields', () => {
  it('returns an empty array when no fields differ', () => {
    const oldObj = { a: 1, b: 'x' };
    const newObj = { a: 1, b: 'x' };
    expect(diffFields(oldObj, newObj, ['a', 'b'])).toEqual([]);
  });

  it('returns one FieldChange per differing field and ignores fields not in `fields` arg', () => {
    const oldObj = { a: 1, b: 'x', c: 99 };
    const newObj = { a: 2, b: 'x', c: 1 };
    const result = diffFields(oldObj, newObj, ['a', 'b']);
    expect(result).toEqual([{ field: 'a', oldValue: 1, newValue: 2 }]);
    // c differs but is not in the fields arg → must NOT appear
    expect(result.find((c) => c.field === 'c')).toBeUndefined();
  });

  it('skips fields with undefined new values (partial updates)', () => {
    const oldObj = { a: 1, b: 'x' };
    const newObj: Partial<typeof oldObj> = { a: undefined, b: 'y' };
    const result = diffFields(oldObj, newObj, ['a', 'b']);
    expect(result.find((c) => c.field === 'a')).toBeUndefined();
    expect(result.find((c) => c.field === 'b')).toEqual({
      field: 'b',
      oldValue: 'x',
      newValue: 'y',
    });
  });
});

// -- writeUserCorrectionAudit -----------------------------------------

describe('writeUserCorrectionAudit', () => {
  it('returns early (no DB write) when changes is empty', async () => {
    const { client, from, insert } = makeAuditInsertMock();
    await writeUserCorrectionAudit(client, {
      invoiceId: 'inv-1',
      tableName: 'invoices',
      recordId: 'inv-1',
      userId: 'user-1',
      changes: [],
    });
    expect(from).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it('inserts one row per change with is_user_correction=true and per-field changed_data shape', async () => {
    const { client, from, insert } = makeAuditInsertMock();
    const changes: FieldChange[] = [
      { field: 'invoice_number', oldValue: 'A', newValue: 'B' },
      { field: 'total_amount', oldValue: 100, newValue: 200 },
    ];
    await writeUserCorrectionAudit(client, {
      invoiceId: 'inv-1',
      tableName: 'invoices',
      recordId: 'inv-1',
      userId: 'user-1',
      changes,
    });
    expect(from).toHaveBeenCalledWith('invoice_audit_trail');
    expect(insert).toHaveBeenCalledTimes(1);
    const rows = insert.mock.calls[0]![0] as Array<Record<string, unknown>>;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.is_user_correction).toBe(true);
      expect(row.action).toBe('UPDATE');
      expect(row.invoice_id).toBe('inv-1');
      expect(row.user_id).toBe('user-1');
      const cd = row.changed_data as Record<string, unknown>;
      expect(cd).toHaveProperty('field');
      expect(cd).toHaveProperty('old_value');
      expect(cd).toHaveProperty('new_value');
    }
    expect(
      (rows[0]!.changed_data as Record<string, unknown>).field,
    ).toBe('invoice_number');
    expect(
      (rows[1]!.changed_data as Record<string, unknown>).field,
    ).toBe('total_amount');
  });

  it('throws when the insert returns an error', async () => {
    const insert = vi
      .fn()
      .mockResolvedValue({ data: null, error: { message: 'boom' } });
    const from = vi.fn().mockReturnValue({ insert });
    const client = { from } as unknown as Parameters<
      typeof writeUserCorrectionAudit
    >[0];

    await expect(
      writeUserCorrectionAudit(client, {
        invoiceId: 'inv-1',
        tableName: 'invoices',
        recordId: 'inv-1',
        userId: 'user-1',
        changes: [{ field: 'invoice_number', oldValue: 'A', newValue: 'B' }],
      }),
    ).rejects.toThrow(/boom/);
  });
});

// -- getCorrectedFieldsForInvoice -------------------------------------

describe('getCorrectedFieldsForInvoice', () => {
  it('keeps only the LATEST correction per field (rows arrive timestamp-desc)', async () => {
    const { client } = makeAuditReadMock(
      [
        // newest first (timestamp desc) — this should win
        {
          changed_data: {
            field: 'invoice_number',
            old_value: 'B',
            new_value: 'C',
          },
          timestamp: '2026-05-15T12:00:00Z',
          user_id: 'user-1',
        },
        {
          changed_data: {
            field: 'invoice_number',
            old_value: 'A',
            new_value: 'B',
          },
          timestamp: '2026-05-14T12:00:00Z',
          user_id: 'user-2',
        },
      ],
      [
        { id: 'user-1', email: 'alice@example.com' },
        { id: 'user-2', email: 'bob@example.com' },
      ],
    );

    const map = await getCorrectedFieldsForInvoice(client, 'inv-1');
    expect(map.has('invoice_number')).toBe(true);
    const meta = map.get('invoice_number')!;
    expect(meta.userId).toBe('user-1');
    expect(meta.timestamp).toBe('2026-05-15T12:00:00Z');
    expect(meta.userEmail).toBe('alice@example.com');
  });

  it('handles legacy {old, new} shape by extracting field names from `new` object keys', async () => {
    const { client } = makeAuditReadMock(
      [
        {
          changed_data: {
            old: { description: 'old desc', quantity: 1 },
            new: { description: 'new desc', quantity: 2 },
          },
          timestamp: '2026-05-15T12:00:00Z',
          user_id: 'user-1',
        },
      ],
      [{ id: 'user-1', email: 'alice@example.com' }],
    );

    const map = await getCorrectedFieldsForInvoice(client, 'inv-1');
    expect(map.has('description')).toBe(true);
    expect(map.has('quantity')).toBe(true);
    expect(map.get('description')!.userEmail).toBe('alice@example.com');
  });
});

// -- correctedFieldsToRecord (W-03) -----------------------------------

describe('correctedFieldsToRecord (W-03)', () => {
  it('converts a populated Map to a Record with identical entries', () => {
    const meta: CorrectionMeta = {
      userId: 'u1',
      userEmail: 'a@b.com',
      timestamp: '2026-01-01T00:00:00Z',
    };
    const map = new Map<string, CorrectionMeta>([['vendor_name', meta]]);
    const rec = correctedFieldsToRecord(map);
    expect(rec).toEqual({ vendor_name: meta });
    // Confirm it is a plain object (Record), not a Map
    expect(rec instanceof Map).toBe(false);
    expect(Object.prototype.toString.call(rec)).toBe('[object Object]');
  });

  it('returns an empty object for an empty Map', () => {
    expect(correctedFieldsToRecord(new Map())).toEqual({});
  });
});
