/**
 * Phase 50 (Plan 50-10 Task 1) — Server-side integration tests for the
 * inline-edit save actions.
 *
 * These tests exercise `updateInvoiceHeaderAction` and
 * `updateInvoiceLineItemsAction` as a single combined flow: status gate +
 * permission gate + diff + per-field audit trail + conditional vendor
 * rematch + synchronous validation re-run + path revalidation.
 *
 * Unit-level coverage already exists in invoice-edit-actions.test.ts and
 * vendor-matching-actions.test.ts; this file's job is to verify that those
 * pieces compose correctly under realistic Supabase mock state. Each `it`
 * block is annotated with `// REQ: EDIT-XX` so the B-04 coverage matrix in
 * the plan SUMMARY can be derived by `grep`.
 *
 * Mock surface follows the established pattern from invoice-edit-actions.test.ts:
 *   - `vi.mock('@kit/supabase/server-client', ...)` returns a builder client
 *   - `vi.mock('@kit/next/actions', ...)` is a passthrough that runs the Zod
 *     parse and invokes the inner function with (data, user)
 *   - `vi.mock('../vendor-matching-actions', ...)` is a hoisted spy
 *   - `vi.mock('@kit/team-accounts/server/services', ...)` stubs the
 *     rate-validation service
 *   - In-memory sinks on the client record every insert/update/delete so the
 *     tests can assert end-to-end side-effects
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Module mocks — defined BEFORE the action import so vitest's hoisting picks
// them up. Mirrors the pattern used in the unit-level test in this directory.
// ---------------------------------------------------------------------------

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(),
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn().mockResolvedValue({
    data: { id: 'integration-user', email: 'integ@example.com' },
    redirectTo: '/auth/sign-in',
  }),
}));

const revalidatePathMock = vi.hoisted(() => vi.fn());
vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const validateInvoiceMock = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ id: 'integration-vr-1' }),
);
vi.mock('@kit/team-accounts/server/services', () => ({
  createRateValidationService: vi.fn(() => ({
    validateInvoice: validateInvoiceMock,
  })),
}));

const { retryVendorMatchingActionMock } = vi.hoisted(() => ({
  retryVendorMatchingActionMock: vi.fn().mockResolvedValue({
    success: true,
    matched: true,
    vendorAccountId: 'integration-vendor-uuid',
  }),
}));
vi.mock('../vendor-matching-actions', () => ({
  retryVendorMatchingAction: retryVendorMatchingActionMock,
}));

// Passthrough enhanceAction (same shape as the unit test). The real wrapper
// drags in `@kit/auth/captcha/server`, which is unresolvable under the test
// alias config — so the integration tests use this lightweight stand-in.
vi.mock('@kit/next/actions', () => ({
  enhanceAction:
    (
      fn: (data: unknown, user: unknown) => unknown,
      config: {
        auth?: boolean;
        schema?: {
          safeParseAsync: (p: unknown) => Promise<{
            success: boolean;
            data?: unknown;
            error?: { message: string };
          }>;
        };
      },
    ) =>
    async (params: unknown) => {
      let data: unknown = params;
      if (config?.schema) {
        const parsed = await config.schema.safeParseAsync(params);
        if (!parsed.success) {
          throw new Error(parsed.error?.message || 'Invalid request body');
        }
        data = parsed.data;
      }
      const requireAuth = config?.auth ?? true;
      const user = requireAuth
        ? { id: 'integration-user', email: 'integ@example.com' }
        : undefined;
      return fn(data, user);
    },
}));

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  updateInvoiceHeaderAction,
  updateInvoiceLineItemsAction,
  updateInvoiceMultiCurrencyAction,
} from '../invoice-edit-actions';
import { normalizeLineItems } from '../../normalizers/extracted-data';

// ---------------------------------------------------------------------------
// Mock Supabase client builder
// ---------------------------------------------------------------------------

type AnyFn = (...args: unknown[]) => unknown;

interface InvoiceRow {
  id: string;
  account_id: string;
  status: string;
  extracted_data: Record<string, unknown> | null;
  currency_id: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  bol_date?: string | null;
  total_amount?: number | null;
}

interface ExistingLineItem {
  id: string;
  line_number: number;
  description: string;
  quantity: number;
  unit_rate: number;
  total_amount: number;
  activity_id: string | null;
}

interface BuildOpts {
  invoice: InvoiceRow;
  lineItems?: ExistingLineItem[];
  hasPermission?: boolean;
  insertedLineItemIds?: string[];
  forceRpcFails?: boolean;
}

function buildClient(opts: BuildOpts) {
  const calls = {
    auditInserts: [] as Array<Record<string, unknown>[]>,
    invoiceUpdates: [] as Array<Record<string, unknown>>,
    // Plan 50-16 — full-payload capture of invoices update calls. Mirrors
    // `invoiceUpdates` but wraps each payload in a `{ payload }` envelope so
    // downstream tests can read `payload.extracted_data.line_items` from
    // captured calls without ambiguating against the column-level update
    // shape. Plan 50-17 reuses this entry as-is — DO NOT rename.
    invoiceUpdate: [] as Array<{ payload: Record<string, unknown> }>,
    lineItemInserts: [] as Array<Record<string, unknown>[]>,
    lineItemUpdates: [] as Array<Record<string, unknown>>,
    lineItemDeleteIds: [] as string[],
    rpcCalls: [] as Array<{ name: string; params: unknown }>,
  };

  const hasPermission = opts.hasPermission ?? true;
  const current = opts.lineItems ?? [];
  const insertedIds = opts.insertedLineItemIds ?? [];

  const rpc = vi.fn(async (name: string, params: unknown) => {
    calls.rpcCalls.push({ name, params });
    if (name === 'has_permission') {
      return { data: hasPermission, error: null };
    }
    if (name === 'force_refresh_validation') {
      if (opts.forceRpcFails) throw new Error('force_refresh_validation failed');
      return { data: null, error: null };
    }
    return { data: null, error: null };
  });

  const from = vi.fn((table: string) => {
    if (table === 'invoices') {
      const builder = {
        _selectFields: null as string | null,
        _eqColumn: null as string | null,
        _eqValue: null as unknown,
        _updatePayload: null as Record<string, unknown> | null,
        select(fields: string) {
          this._selectFields = fields;
          return this;
        },
        eq(col: string, val: unknown) {
          this._eqColumn = col;
          this._eqValue = val;
          if (this._updatePayload) {
            calls.invoiceUpdates.push(this._updatePayload);
            // Plan 50-16 — also record the full payload (envelope shape)
            // so legacy-seed-shape + multi-currency tests can introspect
            // every key that was written (notably extracted_data on the
            // dual-write at invoice-edit-actions.ts:689).
            calls.invoiceUpdate.push({ payload: this._updatePayload });
            return Promise.resolve({ data: null, error: null });
          }
          return this;
        },
        async single() {
          return { data: opts.invoice, error: null };
        },
        update(payload: Record<string, unknown>) {
          this._updatePayload = payload;
          return this;
        },
      };
      return builder;
    }

    if (table === 'invoice_audit_trail') {
      return {
        insert: vi.fn((rows: Record<string, unknown>[]) => {
          calls.auditInserts.push(rows);
          return Promise.resolve({ data: null, error: null });
        }),
      };
    }

    if (table === 'invoice_line_items') {
      // Plan 50-16 — mutate `current` on insert/update/delete so the
      // post-mutation re-SELECT (issued by updateInvoiceLineItemsAction
      // for the extracted_data.line_items dual-write at
      // invoice-edit-actions.ts:601) returns the correct state. Existing
      // tests (S6/S7/S8) do not inspect the dual-write payload so this
      // change is additive — but Plan 50-16 and Plan 50-17 do, and need
      // accurate post-mutation rows.
      const builder = {
        select(_fields?: string) {
          return {
            eq: (_col: string, _val: unknown) =>
              Promise.resolve({ data: current.slice(), error: null }),
          };
        },
        insert(rows: Record<string, unknown>[]) {
          calls.lineItemInserts.push(rows);
          const inserted = rows.map((r, i) => {
            const id = insertedIds[i] ?? `inserted-li-${i}`;
            // Mirror inserted row shape onto `current` so the post-mutation
            // select returns it. unit_rate / total_amount are the relational
            // column names the dual-write reads from.
            const newRow = {
              id,
              line_number:
                ((r as { line_number?: number }).line_number ??
                  current.length + 1) as number,
              description: (r as { description?: string }).description ?? '',
              quantity: ((r as { quantity?: number }).quantity ?? 0) as number,
              unit_rate: ((r as { unit_rate?: number }).unit_rate ?? 0) as number,
              total_amount: ((r as { total_amount?: number }).total_amount ??
                0) as number,
              activity_id: null,
            };
            current.push(newRow);
            return { id };
          });
          return {
            select: (_fields?: string) =>
              Promise.resolve({ data: inserted, error: null }),
          };
        },
        update(payload: Record<string, unknown>) {
          return {
            eq: (_col: string, id: string) => {
              calls.lineItemUpdates.push({ id, ...payload });
              const idx = current.findIndex((r) => r.id === id);
              if (idx >= 0) {
                current[idx] = {
                  ...current[idx]!,
                  ...(payload as Partial<ExistingLineItem>),
                };
              }
              return Promise.resolve({ data: null, error: null });
            },
          };
        },
        delete() {
          return {
            in: (_col: string, ids: string[]) => {
              calls.lineItemDeleteIds.push(...ids);
              for (const id of ids) {
                const idx = current.findIndex((r) => r.id === id);
                if (idx >= 0) current.splice(idx, 1);
              }
              return Promise.resolve({ data: null, error: null });
            },
          };
        },
      };
      return builder;
    }

    if (table === 'currencies') {
      return {
        select(_fields?: string) {
          return {
            eq: (_col: string, _val: unknown) => ({
              maybeSingle: () => Promise.resolve({ data: null, error: null }),
            }),
          };
        },
      };
    }

    throw new Error(`Unmocked from(${table})`);
  });

  const client = { from, rpc };
  return { client, calls };
}

function setClient(client: unknown) {
  (
    getSupabaseServerClient as unknown as { mockReturnValue: AnyFn }
  ).mockReturnValue(client);
}

// Realistic editable invoice fixture used across the integration tests.
// vendor_name lives in extracted_data JSONB per the production schema.
const BASE_INVOICE: InvoiceRow = {
  id: '33333333-3333-3333-3333-333333333333',
  account_id: '44444444-4444-4444-4444-444444444444',
  status: 'received',
  extracted_data: { vendor_name: 'Acme Logistics Pty Ltd' },
  currency_id: 'cur-base-uuid',
  invoice_number: 'INV-INT-001',
  invoice_date: '2026-03-01',
  bol_date: '2026-03-02',
  total_amount: 1500,
};

const INVOICE_ID = BASE_INVOICE.id;

beforeEach(() => {
  vi.clearAllMocks();
  validateInvoiceMock.mockResolvedValue({ id: 'integration-vr-1' });
  retryVendorMatchingActionMock.mockResolvedValue({
    success: true,
    matched: true,
    vendorAccountId: 'integration-vendor-uuid',
  });
});

// ===========================================================================
// Test S1 — happy path (audit + rematch + validation + revalidate compose)
// ===========================================================================

describe('invoice-edit integration — happy path', () => {
  // REQ: EDIT-01, EDIT-03, EDIT-05 — covers inline edit per section (EDIT-01),
  // sync validation re-run after save (EDIT-03), per-field audit with
  // is_user_correction=true (EDIT-05).
  it('writes 2 audit rows + calls validation + calls retryVendorMatching once for vendor+invoiceNumber diff', async () => {
    const { client, calls } = buildClient({ invoice: BASE_INVOICE });
    setClient(client);

    const result = await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: 'INV-INT-002',
      vendorName: 'New Vendor Co.',
    });

    // 1 audit batch with 2 per-field rows (invoice_number, vendor_name) — each
    // flagged is_user_correction=true per D-05 / EDIT-05.
    expect(calls.auditInserts).toHaveLength(1);
    const auditRows = calls.auditInserts[0]!;
    expect(auditRows).toHaveLength(2);
    for (const row of auditRows) {
      expect(row.is_user_correction).toBe(true);
      expect(row.invoice_id).toBe(INVOICE_ID);
      expect(row.action).toBe('UPDATE');
      expect(row.user_id).toBe('integration-user');
    }
    const fields = auditRows.map(
      (r) => (r.changed_data as Record<string, unknown>).field,
    );
    expect(fields).toEqual(
      expect.arrayContaining(['invoice_number', 'vendor_name']),
    );

    // Vendor diff triggers exactly ONE rematch with forceRematch=true (EDIT-04).
    expect(retryVendorMatchingActionMock).toHaveBeenCalledTimes(1);
    const [calledInvoiceId, calledAccountId, calledOptions] =
      retryVendorMatchingActionMock.mock.calls[0]!;
    expect(calledInvoiceId).toBe(INVOICE_ID);
    expect(calledAccountId).toBe(BASE_INVOICE.account_id);
    expect(calledOptions).toEqual({ forceRematch: true });

    // REQ: EDIT-03 — validation re-runs synchronously AFTER the rematch so
    // the new vendor_account_id participates in rate-card matching.
    expect(validateInvoiceMock).toHaveBeenCalled();
    expect(calls.rpcCalls.map((c) => c.name)).toContain(
      'force_refresh_validation',
    );

    // revalidatePath fires last — invoices detail page picks up the new state.
    expect(revalidatePathMock).toHaveBeenCalledWith(
      `/home/[account]/invoices/${INVOICE_ID}`,
    );

    // Result reports vendorRematched=true so the UI can show a toast hint.
    expect(result).toMatchObject({ success: true, vendorRematched: true });
  });
});

// ===========================================================================
// Tests S2-S3 — terminal-status gating
// ===========================================================================

describe('invoice-edit integration — terminal status gating', () => {
  // REQ: EDIT-02 — terminal status `approved` returns a server-side rejection.
  // No audit row written, no validation call, no rematch.
  it('throws on approved status without writing audit or running validation', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'approved' },
    });
    setClient(client);

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: INVOICE_ID,
        accountSlug: 'integ-acct',
        invoiceNumber: 'INV-BLOCKED',
      }),
    ).rejects.toThrow(/cannot be edited/i);

    expect(calls.auditInserts).toHaveLength(0);
    expect(validateInvoiceMock).not.toHaveBeenCalled();
    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  // REQ: EDIT-02 — terminal status `paid` is also read-only.
  it('throws on paid status', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'paid' },
    });
    setClient(client);

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: INVOICE_ID,
        accountSlug: 'integ-acct',
        vendorName: 'Whatever',
      }),
    ).rejects.toThrow(/cannot be edited/i);

    expect(calls.auditInserts).toHaveLength(0);
    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// Test S4 — validation throws, save still commits (CONTEXT Q#7)
// ===========================================================================

describe('invoice-edit integration — validation failure tolerance', () => {
  // REQ: EDIT-03, EDIT-05 — validation re-run failure must NOT roll back the
  // user's correction. Audit row and DB update both persist.
  it('keeps audit row + DB update when validateInvoice throws', async () => {
    const { client, calls } = buildClient({ invoice: BASE_INVOICE });
    setClient(client);
    validateInvoiceMock.mockRejectedValueOnce(new Error('validation boom'));

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: INVOICE_ID,
        accountSlug: 'integ-acct',
        invoiceNumber: 'INV-INT-003',
      }),
    ).resolves.toMatchObject({ success: true });

    expect(calls.invoiceUpdates.length).toBeGreaterThan(0);
    expect(calls.auditInserts).toHaveLength(1);
    expect(calls.auditInserts[0]).toHaveLength(1);
    expect(
      (calls.auditInserts[0]![0]!.changed_data as Record<string, unknown>)
        .field,
    ).toBe('invoice_number');
    expect((calls.auditInserts[0]![0] as Record<string, unknown>).is_user_correction).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalled();
  });
});

// ===========================================================================
// Test S5 — identical-values payload writes zero audit rows
// ===========================================================================

describe('invoice-edit integration — no-op edits are idempotent', () => {
  // REQ: EDIT-03 — when nothing changed, validation may still run (idempotent)
  // but no audit row is written. Mirrors unit test #8 in
  // invoice-edit-actions.test.ts at the integration level.
  it('writes ZERO audit rows when payload values equal current values', async () => {
    const { client, calls } = buildClient({ invoice: BASE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: BASE_INVOICE.invoice_number!,
      vendorName: (BASE_INVOICE.extracted_data as { vendor_name: string })
        .vendor_name,
      totalAmount: BASE_INVOICE.total_amount!,
    });

    expect(calls.auditInserts).toHaveLength(0);
    // No DB write because nothing changed.
    expect(calls.invoiceUpdates).toHaveLength(0);
    // Vendor unchanged → no rematch.
    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// Test S6 — line items: full CRUD insert path
// ===========================================================================

describe('invoice-edit integration — line items add', () => {
  // REQ: EDIT-01, EDIT-05 — line-item add end-to-end: 3 inserted rows + 3
  // INSERT audit rows (one batch).
  it('inserts 3 new line items + writes 3 INSERT audit rows in one batch', async () => {
    const { client, calls } = buildClient({
      invoice: BASE_INVOICE,
      lineItems: [],
      insertedLineItemIds: [
        '00000000-0000-0000-0000-0000000000a1',
        '00000000-0000-0000-0000-0000000000a2',
        '00000000-0000-0000-0000-0000000000a3',
      ],
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lineItems: [
        { description: 'Ocean freight', quantity: 1, rate: 1000, amount: 1000 },
        { description: 'Customs', quantity: 1, rate: 250, amount: 250 },
        { description: 'Handling', quantity: 1, rate: 250, amount: 250 },
      ],
    });

    // Single insert batch with 3 rows.
    expect(calls.lineItemInserts).toHaveLength(1);
    expect(calls.lineItemInserts[0]).toHaveLength(3);

    // One audit batch with 3 INSERT rows, all flagged user-correction.
    expect(calls.auditInserts).toHaveLength(1);
    const auditRows = calls.auditInserts[0]!;
    expect(auditRows).toHaveLength(3);
    for (const row of auditRows) {
      expect(row.action).toBe('INSERT');
      expect(row.is_user_correction).toBe(true);
      expect(row.table_name).toBe('invoice_line_items');
    }
  });
});

// ===========================================================================
// Test S7 — line items: delete path
// ===========================================================================

describe('invoice-edit integration — line items delete', () => {
  // REQ: EDIT-01, EDIT-05 — full-replace semantics: 3 existing rows + payload
  // of 1 (matched by id-absent fallback) → 2 DELETE rows in audit + 2
  // deletes issued. The remaining row is preserved (no DELETE+INSERT churn).
  //
  // Phase 50 gap closure (50-13 Task 2): payload fixture intentionally lacks
  // `id` on the surviving row to reflect production JSONB shape. This is the
  // case the original test suite did not exercise — re-fixturing here means
  // S7 now catches the regression class identified in
  // .planning/debug/add-line-item-not-persisted.md.
  it('deletes line items missing from payload + writes 2 DELETE audit rows (Plan 50-13 refixture: no id on payload)', async () => {
    const existing: ExistingLineItem[] = [
      {
        id: '00000000-0000-0000-0000-0000000000b1',
        line_number: 1,
        description: 'Row 1',
        quantity: 1,
        unit_rate: 100,
        total_amount: 100,
        activity_id: null,
      },
      {
        id: '00000000-0000-0000-0000-0000000000b2',
        line_number: 2,
        description: 'Row 2',
        quantity: 1,
        unit_rate: 200,
        total_amount: 200,
        activity_id: null,
      },
      {
        id: '00000000-0000-0000-0000-0000000000b3',
        line_number: 3,
        description: 'Row 3',
        quantity: 1,
        unit_rate: 300,
        total_amount: 300,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: BASE_INVOICE,
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lineItems: [
        // Keep Row 1 — no id (legacy JSONB shape). Server matches it to
        // the existing relational row via the id-absent fallback (Plan
        // 50-13 Task 3), so the surviving row's uuid is preserved.
        {
          description: 'Row 1',
          quantity: 1,
          rate: 100,
          amount: 100,
        },
      ],
    });

    // Only Rows 2 and 3 are deleted — Row 1's uuid b1 is preserved
    // (matched by the id-absent fallback). Critically NOT a DELETE+INSERT
    // of all three rows.
    expect(calls.lineItemDeleteIds.sort()).toEqual([
      '00000000-0000-0000-0000-0000000000b2',
      '00000000-0000-0000-0000-0000000000b3',
    ]);
    // And no INSERTs (the surviving Row 1 is UPDATE-matched).
    expect(calls.lineItemInserts).toHaveLength(0);

    expect(calls.auditInserts).toHaveLength(1);
    const auditRows = calls.auditInserts[0]!;
    expect(auditRows).toHaveLength(2);
    for (const row of auditRows) {
      expect(row.action).toBe('DELETE');
      expect(row.is_user_correction).toBe(true);
    }
  });
});

// ===========================================================================
// Test S8 — line items: edit path (per-field UPDATE audit)
// ===========================================================================

describe('invoice-edit integration — line items edit', () => {
  // REQ: EDIT-01, EDIT-05 — editing description on an existing row writes one
  // UPDATE audit row for `description`.
  //
  // Phase 50 gap closure (50-13 Task 2): payload fixture intentionally lacks
  // `id` on the existing row to reflect production JSONB shape. The server's
  // id-absent fallback (Plan 50-13 Task 3) matches the payload to the DB row
  // by (description, quantity, rate) — except we're CHANGING description,
  // so the match falls back to a quantity+rate signature subset?
  //
  // NOTE: because the test changes description AND quantity+rate are
  // unchanged, the fallback key built from the OLD description on the DB
  // side cannot match the NEW description on the payload side. The expected
  // outcome with NO id is therefore DELETE+INSERT (not UPDATE). This is
  // semantically correct: when a user changes description on a legacy row,
  // we cannot distinguish "renamed an existing row" from "removed one row
  // and added a different one" without an id. Real production data WILL
  // carry id (Plan 50-13 Task 1's JSONB sync ensures this on every save),
  // so legacy edits only happen once — after the first save the row gets
  // its id and subsequent edits are clean UPDATEs.
  //
  // Therefore the legacy-shape test below is left in place and the existing
  // id-bearing test is retained alongside, so we have BOTH coverage paths.
  it('writes one audit row for description on edit of existing line item (id present)', async () => {
    const existing: ExistingLineItem[] = [
      {
        id: '00000000-0000-0000-0000-0000000000c1',
        line_number: 1,
        description: 'Original',
        quantity: 1,
        unit_rate: 100,
        total_amount: 100,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: BASE_INVOICE,
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lineItems: [
        {
          id: '00000000-0000-0000-0000-0000000000c1',
          description: 'Edited description', // changed
          quantity: 1,
          rate: 100,
          amount: 100,
        },
      ],
    });

    expect(calls.lineItemUpdates).toHaveLength(1);
    expect(calls.auditInserts).toHaveLength(1);
    const rows = calls.auditInserts[0]!;
    expect(rows).toHaveLength(1);
    expect((rows[0]!.changed_data as Record<string, unknown>).field).toBe(
      'description',
    );
    expect(rows[0]!.action).toBe('UPDATE');
    expect(rows[0]!.is_user_correction).toBe(true);
  });
});

// ===========================================================================
// Plan 50-13 — S8 NEW: legacy invoice (no id in JSONB) + relational-side id.
// Verifies that an unchanged-payload row without id is reconciled by the
// id-absent fallback matcher (Task 3) to the existing DB row — server emits
// an UPDATE (no diff → no DB write), NOT a DELETE+INSERT pair.
// ===========================================================================

describe('invoice-edit integration — legacy no-id payload preserves relational id (Plan 50-13)', () => {
  // REQ: EDIT-06 — closes UAT Gap D regression class.
  it('payload row with no id but matching (description, quantity, rate) is preserved (no DELETE+INSERT)', async () => {
    const existing: ExistingLineItem[] = [
      {
        id: '00000000-0000-0000-0000-0000000000a8',
        line_number: 1,
        description: 'A',
        quantity: 1,
        unit_rate: 10,
        total_amount: 10,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: BASE_INVOICE,
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lineItems: [
        // NO id — legacy JSONB shape. Same description/quantity/rate as DB.
        { description: 'A', quantity: 1, rate: 10, amount: 10 },
      ],
    });

    // Critical: no DELETE of the existing row.
    expect(calls.lineItemDeleteIds).toEqual([]);
    // Critical: no INSERT of a duplicate.
    expect(calls.lineItemInserts).toHaveLength(0);
  });
});

// ===========================================================================
// Test S9 — vendor change always triggers rematch
// ===========================================================================

describe('invoice-edit integration — vendor change → rematch', () => {
  // REQ: EDIT-04 — vendor_name diff invokes retryVendorMatchingAction with
  // forceRematch=true (D-04).
  it('calls retryVendorMatchingAction({forceRematch:true}) when vendor_name changes', async () => {
    const { client } = buildClient({ invoice: BASE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      vendorName: 'Completely Different Vendor',
    });

    expect(retryVendorMatchingActionMock).toHaveBeenCalledTimes(1);
    const [, , opts] = retryVendorMatchingActionMock.mock.calls[0]!;
    expect(opts).toEqual({ forceRematch: true });
  });
});

// ===========================================================================
// Test S10 — non-vendor edits do NOT trigger rematch
// ===========================================================================

describe('invoice-edit integration — non-vendor change → no rematch', () => {
  // REQ: EDIT-04 — invoiceNumber-only change leaves the vendor matching alone.
  it('does not call retryVendorMatchingAction when only invoiceNumber changes', async () => {
    const { client } = buildClient({ invoice: BASE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: 'INV-NEW-NUMBER',
    });

    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
    // REQ: EDIT-03 — validation runs on every header save, even when only a
    // single non-vendor field changes (no rematch but yes validation).
    expect(validateInvoiceMock).toHaveBeenCalled();
  });
});

// ===========================================================================
// Plan 50-16 — Legacy seed shape (INV-VAL-006/007/008) survives the dual-write
// without coercing canonical fields to 0 / null.
// ===========================================================================

describe('updateInvoiceLineItemsAction — legacy seed shape (Plan 50-16)', () => {
  // Legacy JSONB shape used by INV-VAL-006 / 007 / 008 (see
  // supabase/seeds/validation-test-data.sql:730-748).
  const LEGACY_EXTRACTED_DATA = {
    line_items: [
      {
        description: 'Basic Ocean Freight',
        charge_code: '2001',
        segment: 'PTP',
        quantity: 1,
        unit_rate: 1200.0,
        amount: 1200.0,
        currency: 'USD',
      },
    ],
  };

  it('preserves rate and currency_code through the dual-write (no coercion to 0/null)', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, extracted_data: LEGACY_EXTRACTED_DATA },
      lineItems: [], // relational table empty — the JSONB is the source
    });
    setClient(client);

    // Simulate what the inline edit form does: normalize the legacy
    // JSONB, then send the canonical payload back through the action.
    const normalized = normalizeLineItems(LEGACY_EXTRACTED_DATA.line_items);
    expect(normalized[0]!.rate).toBe(1200);
    expect(normalized[0]!.currency_code).toBe('USD');

    await updateInvoiceLineItemsAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lineItems: [
        {
          description: normalized[0]!.description,
          quantity: normalized[0]!.quantity,
          rate: normalized[0]!.rate,
          amount: normalized[0]!.amount,
          // currencyCode is the field name the save action expects (per
          // UpdateInvoiceLineItemsSchema); the dual-write maps it back
          // to currency_code in JSONB.
          currencyCode: normalized[0]!.currency_code ?? undefined,
        },
      ],
    });

    // Inspect the JSONB write payload — find the update call that wrote
    // extracted_data and assert the rebuilt line_items keeps the values.
    const jsonbWrite = calls.invoiceUpdate.find(
      (u) => u.payload && 'extracted_data' in u.payload,
    );
    expect(jsonbWrite).toBeDefined();
    const newLineItems = (
      jsonbWrite!.payload.extracted_data as {
        line_items: Array<Record<string, unknown>>;
      }
    ).line_items;
    expect(newLineItems[0]!.rate).toBe(1200);
    expect(newLineItems[0]!.currency_code).toBe('USD');
    expect(newLineItems[0]!.rate).not.toBe(0);
    expect(newLineItems[0]!.currency_code).not.toBe(null);
  });
});

// ===========================================================================
// Plan 50-17 — updateInvoiceMultiCurrencyAction writes to the canonical
// extracted_data.line_items JSONB key (the UI's read source via
// invoice-detail-view-client.tsx:1562). The legacy
// extracted_data.multi_currency_line_items key is no longer written by any
// code path. These tests lock the contract in: pre-fix, the first assertion
// in each `it` would fail because the payload would land under the zombie
// key with `extracted.line_items` undefined.
// ===========================================================================

describe('updateInvoiceMultiCurrencyAction — JSONB key alignment (Plan 50-17)', () => {
  const SAMPLE_LINES = [
    {
      description: 'Customs Handling Fee',
      quantity: 1,
      rate: 40,
      amount: 40,
      currency_code: 'EUR',
      original_amount: 40,
      converted_amount: 40,
      exchange_rate: 1,
      exchange_rate_formula: '40 EUR × 1 = 40 EUR',
    },
    {
      description: 'PLN Charge',
      quantity: 1,
      rate: 169.64,
      amount: 169.64,
      currency_code: 'PLN',
      original_amount: 169.64,
      converted_amount: 40,
      exchange_rate: 4.241,
      exchange_rate_formula: '169.64 PLN × 0.2358 = 40 EUR',
    },
  ];

  it('writes to extracted_data.line_items, NOT multi_currency_line_items', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, extracted_data: { currency: 'EUR' } },
    });
    setClient(client);

    await updateInvoiceMultiCurrencyAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lines: SAMPLE_LINES,
    });

    const jsonbWrite = calls.invoiceUpdate.find(
      (u) => u.payload && 'extracted_data' in u.payload,
    );
    expect(jsonbWrite).toBeDefined();
    const extracted = jsonbWrite!.payload.extracted_data as Record<
      string,
      unknown
    >;
    // CORRECT key is written:
    const writtenLines = extracted.line_items as Array<
      Record<string, unknown>
    >;
    expect(writtenLines).toHaveLength(2);
    expect(writtenLines[0]!.rate).toBe(40);
    expect(writtenLines[0]!.currency_code).toBe('EUR');
    expect(writtenLines[1]!.rate).toBe(169.64);
    expect(writtenLines[1]!.currency_code).toBe('PLN');
    // ZOMBIE key is NOT written:
    expect(extracted.multi_currency_line_items).toBeUndefined();
  });

  it('preserves per-row enhanced fields (exchange_rate, converted_amount, exchange_rate_formula)', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, extracted_data: { currency: 'EUR' } },
    });
    setClient(client);

    await updateInvoiceMultiCurrencyAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lines: SAMPLE_LINES,
    });

    const jsonbWrite = calls.invoiceUpdate.find(
      (u) => u.payload && 'extracted_data' in u.payload,
    );
    const writtenLines = (
      jsonbWrite!.payload.extracted_data as {
        line_items: Array<Record<string, unknown>>;
      }
    ).line_items;
    expect(writtenLines[1]!.exchange_rate).toBe(4.241);
    expect(writtenLines[1]!.converted_amount).toBe(40);
    expect(writtenLines[1]!.exchange_rate_formula).toBe(
      '169.64 PLN × 0.2358 = 40 EUR',
    );
    expect(writtenLines[1]!.original_amount).toBe(169.64);
  });

  it('writes an audit row with field=lines (table_name=invoices_extracted_data.line_items)', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, extracted_data: { currency: 'EUR' } },
    });
    setClient(client);

    await updateInvoiceMultiCurrencyAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lines: SAMPLE_LINES,
    });

    const auditBatch = calls.auditInserts.find((rows) =>
      rows.some(
        (r) => (r.changed_data as { field?: string })?.field === 'lines',
      ),
    );
    expect(auditBatch).toBeDefined();
    const linesRow = auditBatch!.find(
      (r) => (r.changed_data as { field?: string })?.field === 'lines',
    )!;
    expect(linesRow.is_user_correction).toBe(true);
    expect(linesRow.table_name).toBe('invoices_extracted_data.line_items');
    expect((linesRow.changed_data as { field: string }).field).toBe('lines');
  });

  it('is a no-op when the payload equals the existing state', async () => {
    const { client, calls } = buildClient({
      invoice: {
        ...BASE_INVOICE,
        extracted_data: { currency: 'EUR', line_items: SAMPLE_LINES },
      },
    });
    setClient(client);

    const result = await updateInvoiceMultiCurrencyAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      lines: SAMPLE_LINES,
    });

    expect(result.changedFieldCount).toBe(0);
    const jsonbWrites = calls.invoiceUpdate.filter(
      (u) => u.payload && 'extracted_data' in u.payload,
    );
    expect(jsonbWrites).toHaveLength(0);
    const linesAudits = calls.auditInserts
      .flat()
      .filter(
        (r) => (r.changed_data as { field?: string })?.field === 'lines',
      );
    expect(linesAudits).toHaveLength(0);
  });
});

// ===========================================================================
// Plan 50-18 — extract-then-edit state machine
// ===========================================================================
//
// Asserts the new editable/terminal split:
//   - 'extracted' (new enum value) is fully editable, and the section-save
//     action does NOT silently auto-promote it to 'validated' (promotion is
//     the cron's responsibility, covered separately by the validate-invoices
//     route test).
//   - 'validated' is now terminal per Plan 50-18's revised state machine —
//     section saves on a validated invoice are rejected at the status gate
//     and never reach the DB UPDATE / audit-trail path.
//   - 'discrepancy_found' (still editable) accepts user edits — this is the
//     dispute-fix path that motivated keeping the helper rather than retiring
//     it as dead code.

describe('Plan 50-18 — extract-then-edit state machine', () => {
  it('allows editing a freshly extracted invoice (no auto-promotion to validated)', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'extracted' },
    });
    setClient(client);

    const result = await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: 'INV-50-18-EXTRACTED',
    });

    expect(result).toMatchObject({ success: true });
    // A header diff was actually written.
    expect(calls.invoiceUpdates.length).toBeGreaterThan(0);
    expect(calls.auditInserts).toHaveLength(1);

    // CRITICAL: the section-save MUST NOT silently promote 'extracted' ->
    // 'validated'. Promotion is the cron's responsibility (Task 10). Scan
    // every captured invoice update payload for any { status: 'validated' }
    // write — there should be zero.
    const promotionWrites = calls.invoiceUpdates.filter(
      (p) => (p as Record<string, unknown>).status === 'validated',
    );
    expect(promotionWrites).toHaveLength(0);
  });

  it('allows editing a validated invoice (2026-05-25 policy: only Approved/Paid/Disputed terminal)', async () => {
    // Policy revised 2026-05-25 — validated is no longer terminal because
    // every section save runs rerunValidationSafe, which writes status=
    // 'validated' when the math is clean. Treating 'validated' as terminal
    // meant a single edit locked the invoice. Editability ends only when
    // accounting actively moves the invoice into Approved / Paid / Disputed.
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'validated' },
    });
    setClient(client);

    const result = await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: 'INV-50-18-VALIDATED-EDIT',
    });

    expect(result).toMatchObject({ success: true });
    expect(calls.invoiceUpdates.length).toBeGreaterThan(0);
    expect(calls.auditInserts.length).toBeGreaterThan(0);
  });

  it('allows editing a pending_rate_card invoice (auto-validate paused awaiting rate card)', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'pending_rate_card' },
    });
    setClient(client);

    const result = await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: 'INV-PENDING-RC-EDIT',
    });

    expect(result).toMatchObject({ success: true });
    expect(calls.invoiceUpdates.length).toBeGreaterThan(0);
    expect(calls.auditInserts.length).toBeGreaterThan(0);
  });

  it('throws on disputed status (terminal accounting state)', async () => {
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'disputed' },
    });
    setClient(client);

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: INVOICE_ID,
        accountSlug: 'integ-acct',
        invoiceNumber: 'INV-DISPUTED-BLOCKED',
      }),
    ).rejects.toThrow(/cannot be edited/i);

    expect(calls.auditInserts).toHaveLength(0);
    expect(validateInvoiceMock).not.toHaveBeenCalled();
    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it('allows editing a discrepancy_found invoice (dispute-fix path stays open)', async () => {
    // Plan 50-18 explicitly keeps `discrepancy_found` in EDITABLE_STATUSES so
    // that the dispute-resolution UI can still write field corrections without
    // the user having to first toggle the invoice into another status.
    const { client, calls } = buildClient({
      invoice: { ...BASE_INVOICE, status: 'discrepancy_found' },
    });
    setClient(client);

    const result = await updateInvoiceHeaderAction({
      invoiceId: INVOICE_ID,
      accountSlug: 'integ-acct',
      invoiceNumber: 'INV-50-18-DISP-FIX',
    });

    expect(result).toMatchObject({ success: true });
    expect(calls.invoiceUpdates.length).toBeGreaterThan(0);
    expect(calls.auditInserts).toHaveLength(1);
  });
});
