/**
 * Phase 41: confirmPoUpload (pure function) unit tests.
 *
 * Scope: orchestration-layer invariants — defensive filter, sequential ordering,
 * created/updated tally, errors[] format, revalidatePath behavior, early exit.
 *
 * Out of scope: RPC body correctness (Plan 01 migration covers via PL/pgSQL DDL),
 * auth/permission enforcement (Plan 03 Task 2 wrapper covers).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

import { confirmPoUpload, type ParsedPo } from '../po-upload-actions';

// Mock next/cache so we can assert revalidatePath is called the right way.
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

import { revalidatePath } from 'next/cache';

// ─────────────────────────────────────────────────────────────────────────────
// Fixtures
// ─────────────────────────────────────────────────────────────────────────────

const ACCOUNT_ID = '00000000-0000-0000-0000-000000000001';
const USER_ID = '00000000-0000-0000-0000-000000000002';

function poFixture(
  poNumber: string,
  overrides: Partial<ParsedPo> = {},
): ParsedPo {
  const {
    line_items: lineItemsOverride,
    line_item_row_numbers: rowNumbersOverride,
    ...rest
  } = overrides;
  const lineItems = lineItemsOverride ?? [
    {
      po_number: poNumber,
      order_date: '2026-04-01',
      store_name: 'Test Store',
      store_no: 'S-001',
      country: 'AU',
      currency: 'AUD',
      supplier: 'Test Supplier',
      item_no: 'I-001',
      description: 'Test item',
      qty: 10,
      unit_price: 9.99,
    },
  ];
  return {
    po_number: poNumber,
    header: {
      revision: undefined,
      order_date: '2026-04-01',
      store_name: 'Test Store',
      store_no: 'S-001',
      country: 'AU',
      currency: 'AUD',
      supplier: 'Test Supplier',
    },
    line_items: lineItems,
    line_item_row_numbers:
      rowNumbersOverride ?? lineItems.map((_, i) => i + 1),
    errored_row_data: [],
    errors: [],
    warnings: [],
    ...rest,
  };
}

function makeClient(rpcImpl: (name: string, args: unknown) => Promise<{ data: unknown; error: unknown }>) {
  return {
    rpc: vi.fn(rpcImpl),
  } as unknown as Parameters<typeof confirmPoUpload>[0]; // injected SupabaseClient<Database>
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('confirmPoUpload', () => {
  describe('D-17: defensive server-side filter', () => {
    it('skips POs with errors[].length > 0 — no RPC call for them', async () => {
      const calls: unknown[] = [];
      const client = makeClient(async (_name, args) => {
        calls.push(args);
        return { data: [{ po_id: 'p-1', was_insert: true }], error: null };
      });

      const pos = [
        poFixture('PO-001', {
          errors: [{ rowNumber: 5, field: 'qty', message: 'Invalid qty' }],
        }),
        poFixture('PO-002'),
      ];

      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(client.rpc).toHaveBeenCalledTimes(1);
      expect(calls).toHaveLength(1);
      // RPC was called for PO-002, not PO-001.
      expect((calls[0] as { p_po: { po_number: string } }).p_po.po_number).toBe(
        'PO-002',
      );
      expect(result).toEqual({ created: 1, updated: 0, errors: [] });
    });

    it("skips the '__no_po__' sentinel even when its errors[] is empty", async () => {
      // Defensive: Phase 39 D-14 guarantees __no_po__ always carries errors, but D-17
      // is belt-and-suspenders — the explicit po_number check fires regardless.
      const client = makeClient(async () => ({
        data: [{ po_id: 'p-1', was_insert: true }],
        error: null,
      }));

      const pos = [
        poFixture('__no_po__', { errors: [] }),
        poFixture('PO-001'),
      ];

      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(client.rpc).toHaveBeenCalledTimes(1);
      expect(result.created + result.updated).toBe(1);
    });

    it('returns { created: 0, updated: 0, errors: [] } and does NOT call revalidatePath when input is all-error', async () => {
      const client = makeClient(async () => {
        throw new Error('RPC should never be called');
      });

      const pos = [
        poFixture('PO-001', {
          errors: [{ rowNumber: 5, field: 'qty', message: 'Invalid' }],
        }),
        poFixture('__no_po__', {
          errors: [{ rowNumber: 6, field: 'po_number', message: 'Missing' }],
        }),
      ];

      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(client.rpc).not.toHaveBeenCalled();
      expect(revalidatePath).not.toHaveBeenCalled();
      expect(result).toEqual({ created: 0, updated: 0, errors: [] });
    });
  });

  describe('D-04: created vs updated tally driven by was_insert', () => {
    it('counts was_insert=true as created and was_insert=false as updated', async () => {
      let callIndex = 0;
      const client = makeClient(async () => {
        const responses = [
          { data: [{ po_id: 'p-1', was_insert: true }], error: null },
          { data: [{ po_id: 'p-2', was_insert: false }], error: null },
          { data: [{ po_id: 'p-3', was_insert: true }], error: null },
        ];
        return responses[callIndex++]!;
      });

      const pos = [poFixture('PO-001'), poFixture('PO-002'), poFixture('PO-003')];

      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(result.created).toBe(2);
      expect(result.updated).toBe(1);
      expect(result.errors).toEqual([]);
    });

    it('handles RPC returning a single row (not wrapped in array) for SAVE-* tally', async () => {
      // Defensive against Supabase JS variant where RPC TABLE-typed return surfaces
      // as object-not-array. The implementation handles both via `Array.isArray(data) ? data[0] : data`.
      const client = makeClient(async () => ({
        data: { po_id: 'p-1', was_insert: true },
        error: null,
      }));

      const pos = [poFixture('PO-001')];
      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(result.created).toBe(1);
    });
  });

  describe('D-06: sequential ordering, NOT Promise.all', () => {
    it('calls RPC in input order — preserved errors[] order on per-PO failure', async () => {
      const order: string[] = [];
      const client = makeClient(async (_name, args) => {
        const poNumber = (args as { p_po: { po_number: string } }).p_po.po_number;
        order.push(poNumber);
        if (poNumber === 'PO-002') {
          return { data: null, error: { message: 'mid-batch failure' } };
        }
        return { data: [{ po_id: `p-${poNumber}`, was_insert: true }], error: null };
      });

      const pos = [
        poFixture('PO-001'),
        poFixture('PO-002'),
        poFixture('PO-003'),
      ];

      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(order).toEqual(['PO-001', 'PO-002', 'PO-003']);
      expect(result.created).toBe(2);
      expect(result.errors).toHaveLength(1);
      // D-07 format: errors[] preserves input order
      expect(result.errors[0]).toMatch(/^PO-002:/);
    });
  });

  describe('D-07: errors[] format `"<po_number>: <reason>"`', () => {
    it('formats Error.message correctly when client.rpc rejects with an Error instance', async () => {
      // The implementation: `if (error) throw error;` then catches and checks `err instanceof Error`.
      // To get the Error.message branch, we must throw an actual Error instance.
      const client = makeClient(async () => {
        throw new Error('line items insert failed');
      });

      const pos = [poFixture('PO-FAIL')];
      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(result.errors).toHaveLength(1);
      expect(result.errors[0]).toBe('PO-FAIL: line items insert failed');
    });

    it("extracts .message from plain Supabase error objects (CR-01 fix)", async () => {
      // The Supabase JS client returns `{ data: null, error: { message, code, details, hint } }`.
      // `if (error) throw error;` throws a plain object (NOT an Error instance).
      // CR-01 fix: extract `.message` from plain objects too — real Postgres failures
      // (NOT NULL violation, RLS rejection, unique violation) must surface their message.
      const client = makeClient(async () => ({
        data: null,
        error: { message: 'null value in column "qty" violates not-null constraint', code: '23502' },
      }));

      const pos = [poFixture('PO-FAIL')];
      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(result.errors[0]).toBe(
        'PO-FAIL: null value in column "qty" violates not-null constraint',
      );
    });

    it("extracts the value when caught is a plain string", async () => {
      const client = makeClient(async () => {
        throw 'string-thrown';
      });

      const pos = [poFixture('PO-FAIL')];
      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(result.errors[0]).toBe('PO-FAIL: string-thrown');
    });

    it("falls back to 'Unknown error' for unrecognized thrown shapes", async () => {
      const client = makeClient(async () => {
        throw 42; // number — no .message, not a string
      });

      const pos = [poFixture('PO-FAIL')];
      const result = await confirmPoUpload(client, pos, ACCOUNT_ID, USER_ID, null);

      expect(result.errors[0]).toBe('PO-FAIL: Unknown error');
    });
  });

  describe('D-12: revalidatePath behavior', () => {
    it('calls revalidatePath once with literal `/home/[account]/purchase-orders`', async () => {
      const client = makeClient(async () => ({
        data: [{ po_id: 'p-1', was_insert: true }],
        error: null,
      }));

      await confirmPoUpload(client, [poFixture('PO-001')], ACCOUNT_ID, USER_ID, null);

      expect(revalidatePath).toHaveBeenCalledTimes(1);
      expect(revalidatePath).toHaveBeenCalledWith('/home/[account]/purchase-orders');
    });

    it('still calls revalidatePath even when every PO fails', async () => {
      // Loop completes (each PO is captured into errors[]), so revalidate fires.
      // Rationale: a partial-failure scenario where some POs DID commit before the
      // failure should still purge the cache. The tally tells the user what happened.
      const client = makeClient(async () => ({
        data: null,
        error: { message: 'forced failure' },
      }));

      const result = await confirmPoUpload(
        client,
        [poFixture('PO-001'), poFixture('PO-002')],
        ACCOUNT_ID,
        USER_ID,
        null,
      );

      expect(result.errors).toHaveLength(2);
      expect(revalidatePath).toHaveBeenCalledTimes(1);
    });
  });

  describe('RPC argument shape contract with Plan 01', () => {
    it('passes p_account_id, p_user_id, p_po (with all 8 header fields), and p_line_items array', async () => {
      let captured: unknown;
      const client = makeClient(async (_name, args) => {
        captured = args;
        return { data: [{ po_id: 'p-1', was_insert: true }], error: null };
      });

      const po = poFixture('PO-001', {
        header: {
          revision: 'A',
          order_date: '2026-04-15',
          store_name: 'Lovisa Bondi',
          store_no: 'L-042',
          country: 'AU',
          currency: 'AUD',
          supplier: 'Acme Supplier',
        },
        line_items: [
          {
            po_number: 'PO-001',
            order_date: '2026-04-15',
            store_name: 'Lovisa Bondi',
            store_no: 'L-042',
            country: 'AU',
            currency: 'AUD',
            supplier: 'Acme Supplier',
            item_no: 'I-100',
            supplier_item_no: 'SUPP-100',
            description: 'Brass earrings',
            qty: 24,
            unit_price: 5.5,
            pick_warehouse: 'WH-1',
          },
        ],
      });

      await confirmPoUpload(client, [po], ACCOUNT_ID, USER_ID, 'lovisa-test.xlsx');

      expect(captured).toMatchObject({
        p_account_id: ACCOUNT_ID,
        p_user_id: USER_ID,
        p_po: {
          po_number: 'PO-001',
          revision: 'A',
          store_name: 'Lovisa Bondi',
          store_no: 'L-042',
          country: 'AU',
          currency: 'AUD',
          supplier: 'Acme Supplier',
          order_date: '2026-04-15',
          raw_file_name: 'lovisa-test.xlsx',
        },
        p_line_items: [
          expect.objectContaining({
            item_no: 'I-100',
            supplier_item_no: 'SUPP-100',
            description: 'Brass earrings',
            qty: 24,
            unit_price: 5.5,
            pick_warehouse: 'WH-1',
          }),
        ],
      });
    });

    it('coalesces undefined optional header.revision to null in the jsonb payload', async () => {
      let captured: unknown;
      const client = makeClient(async (_name, args) => {
        captured = args;
        return { data: [{ po_id: 'p-1', was_insert: true }], error: null };
      });

      // Default fixture has revision: undefined.
      await confirmPoUpload(
        client,
        [poFixture('PO-NULLREV')],
        ACCOUNT_ID,
        USER_ID,
        null,
      );

      // The implementation uses `?? null` so the RPC sees explicit null (Postgres ->>
      // returns NULL on missing keys, but explicit null is robust against future
      // implementation changes).
      expect((captured as { p_po: { revision: unknown } }).p_po.revision).toBeNull();
    });
  });
});
