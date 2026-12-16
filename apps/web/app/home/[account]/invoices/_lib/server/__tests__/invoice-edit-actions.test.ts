/**
 * Phase 50 (Plan 50-03 + Plan 50-04) — Tests for invoice-edit-actions.
 *
 * Covers 21 behaviors:
 *   1.  updateInvoiceHeaderAction throws when invoice status is 'approved'
 *   2.  updateInvoiceHeaderAction throws when invoice status is 'paid'
 *   3.  updateInvoiceHeaderAction throws when invoice status is 'disputed'
 *   4.  updateInvoiceHeaderAction throws when invoice status is 'processing'
 *   5.  updateInvoiceHeaderAction succeeds for 'received' / 'validated' /
 *       'discrepancy_found'
 *   6.  updateInvoiceHeaderAction throws when has_permission returns false
 *   7.  updateInvoiceHeaderAction writes one audit row per changed field with
 *       is_user_correction=true
 *   8.  updateInvoiceHeaderAction writes ZERO audit rows when nothing changed
 *   9.  updateInvoiceHeaderAction calls force_refresh_validation +
 *       validateInvoice after DB write
 *   10. updateInvoiceHeaderAction commits the save even if validation throws
 *   11. updateInvoiceLineItemsAction inserts new rows + writes INSERT audit
 *   12. updateInvoiceLineItemsAction deletes missing rows + writes DELETE
 *       audit
 *   13. updateInvoiceLineItemsAction updates edited rows + writes per-field
 *       UPDATE audit
 *   14. updateInvoiceHeaderAction with currencyCode resolves currencies.code →
 *       currencies.id (W-02) and writes the resolved UUID to invoices.currency_id
 *
 * Plan 50-04 adds tests 15-21 (REQ: EDIT-04 — conditional rate-card rematch):
 *   15. updateInvoiceHeaderAction does NOT call retryVendorMatchingAction
 *       when vendorName is absent from the payload
 *   16. updateInvoiceHeaderAction does NOT call retryVendorMatchingAction
 *       when vendorName equals the current extracted vendor_name (no diff)
 *   17. updateInvoiceHeaderAction DOES call retryVendorMatchingAction with
 *       { forceRematch: true } when vendorName differs from current
 *   18. updateInvoiceHeaderAction commits the save even when
 *       retryVendorMatchingAction throws (rematch failure is non-fatal)
 *   19. updateInvoiceHeaderAction passes the invoice.account_id (NOT the
 *       slug or any other id) to retryVendorMatchingAction
 *   20. updateInvoiceHeaderAction calls retryVendorMatchingAction AFTER
 *       writeUserCorrectionAudit and BEFORE rerunValidationSafe (I-04 ordering)
 *   21. updateInvoiceHeaderAction returns vendorRematched=true on the result
 *       when vendor_name diff was detected
 *
 * The tests mock the Supabase server client and the rate-validation service,
 * then invoke the action handler directly (we expose the inner functions for
 * test only by importing the unwrapped helpers — see __testing__ namespace
 * exported from invoice-edit-actions.ts).
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// We mock the modules that the actions import BEFORE importing the actions.
vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(),
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn().mockResolvedValue({
    data: { id: 'user-1', email: 'tester@example.com' },
    redirectTo: '/auth/sign-in',
  }),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

const validateInvoiceMock = vi.fn().mockResolvedValue({ id: 'vr-1' });
vi.mock('@kit/team-accounts/server/services', () => ({
  createRateValidationService: vi.fn(() => ({
    validateInvoice: validateInvoiceMock,
  })),
}));

// Plan 50-04: mock the sibling vendor-matching-actions module so we can
// assert when (and how) updateInvoiceHeaderAction calls retryVendorMatching.
// The mock starts as a happy-path success; individual tests override.
// Use vi.hoisted() so the mock fn exists when the hoisted vi.mock factory runs.
const { retryVendorMatchingActionMock } = vi.hoisted(() => ({
  retryVendorMatchingActionMock: vi.fn().mockResolvedValue({
    success: true,
    matched: true,
    vendorAccountId: 'matched-vendor-uuid',
  }),
}));
vi.mock('../vendor-matching-actions', () => ({
  retryVendorMatchingAction: retryVendorMatchingActionMock,
}));

// Passthrough mock of enhanceAction — avoids loading the real @kit/next/actions
// (which transitively imports @kit/auth/captcha/server, an unresolvable path
// under vitest's alias config). Mock validates the Zod schema if present, then
// invokes the inner function with (data, user) just like the real wrapper.
vi.mock('@kit/next/actions', () => ({
  enhanceAction:
    (
      fn: (data: unknown, user: unknown) => unknown,
      config: { auth?: boolean; schema?: { safeParseAsync: (p: unknown) => Promise<{ success: boolean; data?: unknown; error?: { message: string } }> } },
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
        ? { id: 'user-1', email: 'tester@example.com' }
        : undefined;
      return fn(data, user);
    },
}));

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  updateInvoiceHeaderAction,
  updateInvoiceLineItemsAction,
} from '../invoice-edit-actions';

// ---------------------------------------------------------------------------
// Test helpers — builders for a chainable Supabase client mock
// ---------------------------------------------------------------------------

type AnyFn = (...args: unknown[]) => unknown;

interface InvoiceRow {
  id: string;
  account_id: string;
  status: string;
  // vendor_name lives in extracted_data.vendor_name (NOT a direct column).
  extracted_data: Record<string, unknown> | null;
  currency_id: string | null;
  invoice_number?: string | null;
  invoice_date?: string | null;
  bol_date?: string | null;
  total_amount?: number | null;
}

interface MockClientOptions {
  invoice: InvoiceRow;
  hasPermission?: boolean;
  currencyLookup?: { id: string; currency_code: string } | null;
  lineItems?: Array<{
    id: string;
    line_number: number;
    description: string;
    quantity: number;
    unit_rate: number;
    total_amount: number;
    activity_id: string | null;
  }>;
  insertedLineItemIds?: string[];
  forceValidationFails?: boolean;
}

function buildClient(opts: MockClientOptions) {
  const calls = {
    auditInserts: [] as Array<Record<string, unknown>[]>,
    invoiceUpdate: [] as Array<Record<string, unknown>>,
    lineItemInsert: [] as Array<Record<string, unknown>[]>,
    lineItemUpdate: [] as Array<Record<string, unknown>>,
    lineItemDeleteIds: [] as string[],
    rpcCalls: [] as Array<{ name: string; params: unknown }>,
    currencyLookupCode: null as string | null,
  };

  const hasPermission = opts.hasPermission ?? true;
  const currentLineItems = opts.lineItems ?? [];
  const insertedIds = opts.insertedLineItemIds ?? [];

  // .rpc(name, params)
  const rpc = vi.fn(async (name: string, params: unknown) => {
    calls.rpcCalls.push({ name, params });
    if (name === 'has_permission') {
      return { data: hasPermission, error: null };
    }
    if (name === 'force_refresh_validation') {
      if (opts.forceValidationFails) {
        throw new Error('validation rpc failed');
      }
      return { data: null, error: null };
    }
    return { data: null, error: null };
  });

  // .from(table) — returns a chainable builder per table+operation
  const from = vi.fn((table: string) => {
    if (table === 'invoices') {
      // Builder supports:
      //   .select('...').eq('id', x).single()         => invoice row
      //   .update(payload).eq('id', x)                => write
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
            calls.invoiceUpdate.push(this._updatePayload);
            return Promise.resolve({ data: null, error: null });
          }
          return this;
        },
        async single() {
          // Pick fields off the invoice row based on whatever was selected.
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
      const builder = {
        _mode: null as 'select' | 'update' | 'insert' | 'delete' | null,
        _updatePayload: null as Record<string, unknown> | null,
        _eqId: null as string | null,
        select(_fields?: string) {
          this._mode = 'select';
          // After .select() chain ends with the SELECT WHERE invoice_id = ...
          // Plan 50-13: support `.order(...)` on the chain for the
          // post-mutation re-SELECT done by the JSONB dual-write step.
          return {
            eq: (_col: string, _val: unknown) => {
              const result = {
                data: currentLineItems,
                error: null,
                // Some callers chain `.order()` after `.eq()`.
                order: (_orderCol: string, _orderOpts: unknown) =>
                  Promise.resolve({ data: currentLineItems, error: null }),
              };
              // Promise-like: support both `await ...eq()` and
              // `await ...eq().order()`.
              return Object.assign(Promise.resolve(result), result);
            },
          };
        },
        insert(rows: Record<string, unknown>[]) {
          calls.lineItemInsert.push(rows);
          // Plan 50-13: also append the newly-inserted rows to
          // `currentLineItems` so a subsequent SELECT reflects post-mutation
          // state — required for the JSONB dual-write to merge new ids.
          rows.forEach((r, i) => {
            currentLineItems.push({
              id: insertedIds[i] ?? `new-li-${i}`,
              line_number: (r as { line_number?: number }).line_number ?? 0,
              description: (r as { description?: string }).description ?? '',
              quantity: (r as { quantity?: number }).quantity ?? 0,
              unit_rate: (r as { unit_rate?: number }).unit_rate ?? 0,
              total_amount: (r as { total_amount?: number }).total_amount ?? 0,
              activity_id: null,
            });
          });
          return {
            select: (_fields?: string) =>
              Promise.resolve({
                data: rows.map((_r, i) => ({
                  id: insertedIds[i] ?? `new-li-${i}`,
                })),
                error: null,
              }),
          };
        },
        update(payload: Record<string, unknown>) {
          this._updatePayload = payload;
          return {
            eq: (_col: string, id: string) => {
              calls.lineItemUpdate.push({ id, ...payload });
              // Plan 50-13: reflect the update in `currentLineItems` so a
              // subsequent SELECT returns the new values.
              const target = currentLineItems.find((r) => r.id === id);
              if (target) Object.assign(target, payload);
              return Promise.resolve({ data: null, error: null });
            },
          };
        },
        delete() {
          return {
            in: (_col: string, ids: string[]) => {
              calls.lineItemDeleteIds.push(...ids);
              // Plan 50-13: remove deleted rows from `currentLineItems`.
              for (const id of ids) {
                const idx = currentLineItems.findIndex((r) => r.id === id);
                if (idx >= 0) currentLineItems.splice(idx, 1);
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
            eq: (col: string, val: string) => {
              if (col === 'currency_code') {
                calls.currencyLookupCode = val;
              }
              return {
                maybeSingle: () =>
                  Promise.resolve({
                    data: opts.currencyLookup ?? null,
                    error: null,
                  }),
              };
            },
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
  (getSupabaseServerClient as unknown as { mockReturnValue: AnyFn })
    .mockReturnValue(client);
}

const EDITABLE_INVOICE: InvoiceRow = {
  id: '11111111-1111-1111-1111-111111111111',
  account_id: '22222222-2222-2222-2222-222222222222',
  status: 'received',
  // vendor_name lives in extracted_data JSONB, not as a direct column.
  extracted_data: { vendor_name: 'ACME Logistics' },
  currency_id: 'cur-old-uuid',
  invoice_number: 'INV-001',
  invoice_date: '2026-01-01',
  bol_date: '2026-01-02',
  total_amount: 100,
};

const VALID_INVOICE_ID = EDITABLE_INVOICE.id;

beforeEach(() => {
  vi.clearAllMocks();
  validateInvoiceMock.mockResolvedValue({ id: 'vr-1' });
  // Reset the rematch mock to its default success behavior so each test
  // starts from a known state. Individual tests can re-override.
  retryVendorMatchingActionMock.mockResolvedValue({
    success: true,
    matched: true,
    vendorAccountId: 'matched-vendor-uuid',
  });
});

// ---------------------------------------------------------------------------
// Tests 1-4 — terminal statuses reject (D-02)
// ---------------------------------------------------------------------------

async function expectTerminalRejection(status: string) {
  const { client } = buildClient({
    invoice: { ...EDITABLE_INVOICE, status },
  });
  setClient(client);

  await expect(
    updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      invoiceNumber: 'CHANGED',
    }),
  ).rejects.toThrow(/cannot be edited/i);
}

async function expectEditableSuccess(status: string) {
  const { client } = buildClient({
    invoice: { ...EDITABLE_INVOICE, status },
  });
  setClient(client);

  await expect(
    updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      invoiceNumber: 'INV-002',
    }),
  ).resolves.toMatchObject({ success: true });
}

describe('updateInvoiceHeaderAction — status gating (D-02)', () => {
  it('rejects edits when invoice status is approved (REQ: EDIT-02)', async () => {
    await expectTerminalRejection('approved');
  });

  it('rejects edits when invoice status is paid (REQ: EDIT-02)', async () => {
    await expectTerminalRejection('paid');
  });

  it('rejects edits when invoice status is disputed (REQ: EDIT-02)', async () => {
    await expectTerminalRejection('disputed');
  });

  // Plan 50-18: 'validated' moved from EDITABLE -> TERMINAL. After AI extraction
  // completes and rate-card validation finds zero discrepancies, the invoice is
  // considered "clean" and inline edits are blocked. Re-opens require an explicit
  // dispute workflow rather than ad-hoc field edits.
  it('rejects edits when invoice status is validated (REQ: EDIT-02)', async () => {
    await expectTerminalRejection('validated');
  });
});

// ---------------------------------------------------------------------------
// Test 5 — editable statuses succeed
// ---------------------------------------------------------------------------

describe('updateInvoiceHeaderAction — editable statuses succeed (D-02)', () => {
  it('allows edits when invoice status is received (REQ: EDIT-02)', async () => {
    await expectEditableSuccess('received');
  });

  // Plan 50-18: 'processing' (AI extraction in flight) is now explicitly editable
  // — the last-write-wins race between manual edits and the edge fn's eventual
  // 'extracted' write is accepted (audit trail records the intermediate state).
  // 'validated' moved out of EDITABLE (see status-gating describe block above).
  it('allows edits when invoice status is processing (REQ: EDIT-02)', async () => {
    await expectEditableSuccess('processing');
  });

  it('allows edits when invoice status is discrepancy_found (REQ: EDIT-02)', async () => {
    await expectEditableSuccess('discrepancy_found');
  });

  // Plan 50-18: 'extracted' is the new primary editable state (AI extraction
  // complete, awaiting cron validation). Inline edits flow through the same
  // status gate as other editable statuses.
  it('allows edits when invoice status is extracted (REQ: EDIT-02)', async () => {
    await expectEditableSuccess('extracted');
  });
});

// ---------------------------------------------------------------------------
// Test 6 — permission gate (D-07)
// ---------------------------------------------------------------------------

describe('updateInvoiceHeaderAction — permission gate (D-07)', () => {
  it('rejects edits when caller lacks invoices.process permission (REQ: EDIT-07)', async () => {
    const { client } = buildClient({
      invoice: EDITABLE_INVOICE,
      hasPermission: false,
    });
    setClient(client);

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: VALID_INVOICE_ID,
        accountSlug: 'acme',
        invoiceNumber: 'CHANGED',
      }),
    ).rejects.toThrow(/permission/i);
  });
});

// ---------------------------------------------------------------------------
// Test 7 — per-field audit writes (D-05)
// ---------------------------------------------------------------------------

describe('updateInvoiceHeaderAction — audit writes (D-05)', () => {
  it('writes one audit row per changed field with is_user_correction=true (REQ: EDIT-05)', async () => {
    const { client, calls } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      invoiceNumber: 'INV-002', // changed
      vendorName: 'NEW VENDOR', // changed
      // totalAmount/invoiceDate/bolDate NOT changed
    });

    // Exactly one audit insert call, containing 2 rows (one per changed field).
    expect(calls.auditInserts).toHaveLength(1);
    const rows = calls.auditInserts[0]!;
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row.is_user_correction).toBe(true);
      expect(row.invoice_id).toBe(VALID_INVOICE_ID);
      expect(row.action).toBe('UPDATE');
      expect(row.user_id).toBe('user-1');
    }
    const fields = rows.map(
      (r) => (r.changed_data as Record<string, unknown>).field,
    );
    expect(fields).toEqual(
      expect.arrayContaining(['invoice_number', 'vendor_name']),
    );
  });

  it('writes ZERO audit rows when no fields changed — idempotent (REQ: EDIT-05)', async () => {
    const { client, calls } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      // Pass exactly the same values that exist on the invoice — nothing changes.
      invoiceNumber: EDITABLE_INVOICE.invoice_number!,
      vendorName: (EDITABLE_INVOICE.extracted_data as { vendor_name: string }).vendor_name,
      totalAmount: EDITABLE_INVOICE.total_amount!,
    });

    expect(calls.auditInserts).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------
// Tests 9-10 — validation re-run + crash-tolerance (D-03, CONTEXT Q#7)
// ---------------------------------------------------------------------------

describe('updateInvoiceHeaderAction — validation re-run (D-03)', () => {
  // REQ: EDIT-03 — D-03 sync validation re-run. updateInvoiceHeaderAction MUST
  // invoke force_refresh_validation RPC and validationService.validateInvoice
  // after the DB write succeeds.
  it('calls force_refresh_validation + validateInvoice after DB write (REQ: EDIT-03)', async () => {
    const { client, calls } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      invoiceNumber: 'INV-002',
    });

    const rpcNames = calls.rpcCalls.map((c) => c.name);
    expect(rpcNames).toContain('force_refresh_validation');
    expect(validateInvoiceMock).toHaveBeenCalled();
    const [calledInvoiceId, calledAccountId] = validateInvoiceMock.mock.calls[0]!;
    expect(calledInvoiceId).toBe(VALID_INVOICE_ID);
    expect(typeof calledAccountId).toBe('string');
  });

  it('commits the save even when validation throws — CONTEXT Q#7 (REQ: EDIT-03)', async () => {
    const { client, calls } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);
    validateInvoiceMock.mockRejectedValueOnce(new Error('validation boom'));

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: VALID_INVOICE_ID,
        accountSlug: 'acme',
        invoiceNumber: 'INV-002',
      }),
    ).resolves.toMatchObject({ success: true });

    // The DB update + audit row should still have been written.
    expect(calls.invoiceUpdate.length).toBeGreaterThan(0);
    expect(calls.auditInserts.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Tests 11-13 — line items CRUD (D-06)
// ---------------------------------------------------------------------------

describe('updateInvoiceLineItemsAction — CRUD (D-06)', () => {
  it('inserts 2 new line items + writes INSERT audit rows (REQ: EDIT-05)', async () => {
    const { client, calls } = buildClient({
      invoice: EDITABLE_INVOICE,
      lineItems: [], // empty existing list
      insertedLineItemIds: ['new-li-1', 'new-li-2'],
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        { description: 'Freight', quantity: 1, rate: 100, amount: 100 },
        { description: 'Fuel surcharge', quantity: 1, rate: 50, amount: 50 },
      ],
    });

    // 1 insert call into invoice_line_items, with 2 rows.
    expect(calls.lineItemInsert).toHaveLength(1);
    expect(calls.lineItemInsert[0]).toHaveLength(2);

    // Audit trail: 1 batch insert with 2 INSERT rows.
    expect(calls.auditInserts).toHaveLength(1);
    const auditRows = calls.auditInserts[0]!;
    expect(auditRows).toHaveLength(2);
    for (const row of auditRows) {
      expect(row.is_user_correction).toBe(true);
      expect(row.action).toBe('INSERT');
      expect(row.table_name).toBe('invoice_line_items');
    }
  });

  it('deletes line items not present in payload + writes DELETE audit row (REQ: EDIT-05)', async () => {
    const existing = [
      {
        id: '00000000-0000-0000-0000-00000000beef',
        line_number: 1,
        description: 'Freight',
        quantity: 1,
        unit_rate: 100,
        total_amount: 100,
        activity_id: null,
      },
      {
        id: '00000000-0000-0000-0000-000000dead00',
        line_number: 2,
        description: 'Old fuel',
        quantity: 1,
        unit_rate: 50,
        total_amount: 50,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: EDITABLE_INVOICE,
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      // Only send the row we want to keep — no changes to it either.
      lineItems: [
        {
          id: '00000000-0000-0000-0000-00000000beef',
          description: 'Freight',
          quantity: 1,
          rate: 100,
          amount: 100,
        },
      ],
    });

    expect(calls.lineItemDeleteIds).toEqual(['00000000-0000-0000-0000-000000dead00']);
    // Audit: one batch DELETE row (no UPDATE rows because li-keep is unchanged).
    expect(calls.auditInserts).toHaveLength(1);
    const rows = calls.auditInserts[0]!;
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe('DELETE');
    expect(rows[0]!.is_user_correction).toBe(true);
  });

  it('writes one audit row per changed field on UPDATE (REQ: EDIT-05)', async () => {
    const existing = [
      {
        id: '00000000-0000-0000-0000-0000000000ed',
        line_number: 1,
        description: 'Freight',
        quantity: 1,
        unit_rate: 100,
        total_amount: 100,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: EDITABLE_INVOICE,
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        {
          id: '00000000-0000-0000-0000-0000000000ed',
          description: 'Freight (revised)', // changed
          quantity: 2, // changed
          rate: 100,
          amount: 200, // changed (matches new qty × rate)
        },
      ],
    });

    // One audit insert per edited row, with rows for each changed field.
    // Our action funnels per-row UPDATE writes through writeUserCorrectionAudit.
    expect(calls.auditInserts).toHaveLength(1);
    const rows = calls.auditInserts[0]!;
    const fieldNames = rows.map(
      (r) => (r.changed_data as Record<string, unknown>).field,
    );
    expect(fieldNames).toEqual(
      expect.arrayContaining(['description', 'quantity', 'total_amount']),
    );
    for (const r of rows) {
      expect(r.is_user_correction).toBe(true);
      expect(r.action).toBe('UPDATE');
    }
  });
});

// ---------------------------------------------------------------------------
// Plan 50-13 — JSONB dual-write tests for updateInvoiceLineItemsAction.
// These tests assert that after the relational mutations succeed, the action
// merges the canonical line-items list back into
// invoices.extracted_data.line_items so the UI (which reads from JSONB) sees
// the user's edits on refresh. Fixes UAT Gap D (Test 5 — add line item
// reports success but is invisible after refresh).
// ---------------------------------------------------------------------------

describe('updateInvoiceLineItemsAction — JSONB dual-write (Plan 50-13)', () => {
  it('Case A: when a new row is added (id absent), syncs the new row into extracted_data.line_items (REQ: EDIT-06)', async () => {
    const { client, calls } = buildClient({
      invoice: {
        ...EDITABLE_INVOICE,
        extracted_data: { vendor_name: 'ACME Logistics', line_items: [] },
      },
      lineItems: [], // empty existing relational table
      insertedLineItemIds: ['new-li-jsonb-1'],
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        { description: 'Freight charge', quantity: 1, rate: 250, amount: 250 },
      ],
    });

    // Find the invoices.update call that wrote extracted_data with the
    // new line_items array. (There may be other invoice.update calls e.g.
    // for vendor_name diff, but at least one must include line_items.)
    const jsonbUpdate = calls.invoiceUpdate.find((u) => {
      const ed = u.extracted_data as Record<string, unknown> | undefined;
      return Array.isArray(ed?.line_items);
    });
    expect(jsonbUpdate).toBeDefined();
    const lineItems = (jsonbUpdate!.extracted_data as { line_items: unknown[] }).line_items;
    expect(lineItems).toHaveLength(1);
    const row = lineItems[0] as Record<string, unknown>;
    expect(row.id).toBe('new-li-jsonb-1');
    expect(row.description).toBe('Freight charge');
    expect(row.quantity).toBe(1);
    expect(row.rate).toBe(250);
    expect(row.amount).toBe(250);
  });

  it('Case B: when an existing row is edited (id present), the JSONB merge preserves the row id (REQ: EDIT-06)', async () => {
    const existing = [
      {
        id: '00000000-0000-0000-0000-0000000099aa',
        line_number: 1,
        description: 'Original',
        quantity: 1,
        unit_rate: 100,
        total_amount: 100,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: {
        ...EDITABLE_INVOICE,
        extracted_data: { vendor_name: 'ACME Logistics', line_items: [] },
      },
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        {
          id: '00000000-0000-0000-0000-0000000099aa',
          description: 'Edited description',
          quantity: 1,
          rate: 100,
          amount: 100,
        },
      ],
    });

    const jsonbUpdate = calls.invoiceUpdate.find((u) => {
      const ed = u.extracted_data as Record<string, unknown> | undefined;
      return Array.isArray(ed?.line_items);
    });
    expect(jsonbUpdate).toBeDefined();
    const lineItems = (jsonbUpdate!.extracted_data as { line_items: unknown[] }).line_items;
    expect(lineItems).toHaveLength(1);
    const row = lineItems[0] as Record<string, unknown>;
    // Preserves the original id (no DELETE+INSERT churn).
    expect(row.id).toBe('00000000-0000-0000-0000-0000000099aa');
    expect(row.description).toBe('Edited description');
  });
});

// ---------------------------------------------------------------------------
// Plan 50-13 — Server-side id-absent fallback matching tests.
// When the payload row lacks an id but its (description, quantity, rate)
// matches an existing DB row, the action must treat it as UPDATE — NOT
// DELETE+INSERT. Protects legacy invoices whose extracted_data.line_items
// predate Task 1's id propagation.
// ---------------------------------------------------------------------------

describe('updateInvoiceLineItemsAction — id-absent fallback matching (Plan 50-13)', () => {
  it('id-absent payload rows matching by (description, quantity, rate) resolve to UPDATE not DELETE+INSERT (REQ: EDIT-06)', async () => {
    const existing = [
      {
        id: '00000000-0000-0000-0000-0000000a1111',
        line_number: 1,
        description: 'Customs Handling Fee Import',
        quantity: 1,
        unit_rate: 40,
        total_amount: 40,
        activity_id: null,
      },
      {
        id: '00000000-0000-0000-0000-0000000a2222',
        line_number: 2,
        description: 'PLN Charge',
        quantity: 1,
        unit_rate: 169.64,
        total_amount: 169.64,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: {
        ...EDITABLE_INVOICE,
        extracted_data: { vendor_name: 'ACME Logistics', line_items: [] },
      },
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        // Payload rows have NO id — same shape as production JSONB rows.
        { description: 'Customs Handling Fee Import', quantity: 1, rate: 40, amount: 40 },
        { description: 'PLN Charge', quantity: 1, rate: 169.64, amount: 169.64 },
      ],
    });

    // Crucial regression assertion: no DELETEs and no INSERTs.
    expect(calls.lineItemDeleteIds).toEqual([]);
    expect(calls.lineItemInsert).toHaveLength(0);
  });

  it('id-absent payload with description mismatch DELETEs the existing row and INSERTs the new one (REQ: EDIT-06)', async () => {
    const existing = [
      {
        id: '00000000-0000-0000-0000-0000000b3333',
        line_number: 1,
        description: 'Original X',
        quantity: 1,
        unit_rate: 100,
        total_amount: 100,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: {
        ...EDITABLE_INVOICE,
        extracted_data: { vendor_name: 'ACME Logistics', line_items: [] },
      },
      lineItems: existing,
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        { description: 'Brand new Y', quantity: 2, rate: 50, amount: 100 },
      ],
    });

    expect(calls.lineItemDeleteIds).toEqual(['00000000-0000-0000-0000-0000000b3333']);
    expect(calls.lineItemInsert).toHaveLength(1);
    expect(calls.lineItemInsert[0]).toHaveLength(1);
  });

  it('two payload rows with same description as one existing row → first claims UPDATE, second becomes INSERT (REQ: EDIT-06)', async () => {
    const existing = [
      {
        id: '00000000-0000-0000-0000-0000000c4444',
        line_number: 1,
        description: 'Duplicate',
        quantity: 1,
        unit_rate: 25,
        total_amount: 25,
        activity_id: null,
      },
    ];
    const { client, calls } = buildClient({
      invoice: {
        ...EDITABLE_INVOICE,
        extracted_data: { vendor_name: 'ACME Logistics', line_items: [] },
      },
      lineItems: existing,
      insertedLineItemIds: ['new-li-dup-1'],
    });
    setClient(client);

    await updateInvoiceLineItemsAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      lineItems: [
        { description: 'Duplicate', quantity: 1, rate: 25, amount: 25 },
        { description: 'Duplicate', quantity: 1, rate: 25, amount: 25 },
      ],
    });

    // First payload row claims the existing row (UPDATE — no diff so no
    // actual update call expected, but no DELETE). Second payload row
    // does not double-claim — falls through to INSERT.
    expect(calls.lineItemDeleteIds).toEqual([]);
    expect(calls.lineItemInsert).toHaveLength(1);
    expect(calls.lineItemInsert[0]).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// Test 14 — W-02 currency resolution
// ---------------------------------------------------------------------------

describe('updateInvoiceHeaderAction — currency code resolution (W-02)', () => {
  it('resolves currencyCode to currency_id and writes the UUID, not the code (REQ: EDIT-01)', async () => {
    const { client, calls } = buildClient({
      invoice: EDITABLE_INVOICE,
      currencyLookup: {
        id: 'cur-aud-uuid',
        currency_code: 'AUD',
      },
    });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      currencyCode: 'AUD',
    });

    expect(calls.currencyLookupCode).toBe('AUD');

    // The invoices.update payload must contain currency_id, NOT currencyCode.
    const updatePayload = calls.invoiceUpdate[0]!;
    expect(updatePayload.currency_id).toBe('cur-aud-uuid');
    expect(updatePayload.currencyCode).toBeUndefined();

    // Audit row should reflect the currency_id change as well.
    expect(calls.auditInserts).toHaveLength(1);
    const auditRows = calls.auditInserts[0]!;
    const auditFields = auditRows.map(
      (r) => (r.changed_data as Record<string, unknown>).field,
    );
    expect(auditFields).toContain('currency_id');
  });
});

// ---------------------------------------------------------------------------
// Plan 50-04 — Tests 15-21: conditional rate-card rematch (D-04, REQ: EDIT-04)
// ---------------------------------------------------------------------------
//
// updateInvoiceHeaderAction must invoke `retryVendorMatchingAction` with
// `{ forceRematch: true }` if and only if the user changed `vendor_name`.
// The rematch lives in `extracted_data.vendor_name` JSONB (it is NOT a direct
// invoices column — see the 50-03 follow-up fix), so the diff detection runs
// against the JSONB old/new pair. Rematch failure must NOT roll back the
// user's edit (mirrors the validation re-run safety net from CONTEXT Q#7).
// ---------------------------------------------------------------------------

describe('updateInvoiceHeaderAction — conditional rate-card rematch (D-04)', () => {
  it('does NOT call retryVendorMatchingAction when vendorName is absent from the payload (REQ: EDIT-04)', async () => {
    const { client } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      // No vendorName field at all — only invoiceNumber changes.
      invoiceNumber: 'INV-CHANGED',
    });

    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
  });

  it('does NOT call retryVendorMatchingAction when vendorName equals current value — no diff (REQ: EDIT-04)', async () => {
    const { client } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      // Sent value exactly matches extracted_data.vendor_name on the row.
      vendorName: (EDITABLE_INVOICE.extracted_data as { vendor_name: string }).vendor_name,
    });

    expect(retryVendorMatchingActionMock).not.toHaveBeenCalled();
  });

  it('CALLS retryVendorMatchingAction with { forceRematch: true } when vendorName diff is detected (REQ: EDIT-04)', async () => {
    const { client } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      vendorName: 'NEW VENDOR PTY LTD',
    });

    expect(retryVendorMatchingActionMock).toHaveBeenCalledTimes(1);
    const [calledInvoiceId, calledAccountId, calledOptions] =
      retryVendorMatchingActionMock.mock.calls[0]!;
    expect(calledInvoiceId).toBe(VALID_INVOICE_ID);
    expect(calledAccountId).toBe(EDITABLE_INVOICE.account_id);
    expect(calledOptions).toEqual({ forceRematch: true });
  });

  it('commits the save even when retryVendorMatchingAction throws — rematch failure is non-fatal (REQ: EDIT-04)', async () => {
    const { client, calls } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);
    retryVendorMatchingActionMock.mockRejectedValueOnce(
      new Error('rematch service unavailable'),
    );

    await expect(
      updateInvoiceHeaderAction({
        invoiceId: VALID_INVOICE_ID,
        accountSlug: 'acme',
        vendorName: 'NEW VENDOR PTY LTD',
      }),
    ).resolves.toMatchObject({ success: true });

    // The audit row was still written — the rematch error didn't roll it back.
    expect(calls.auditInserts.length).toBeGreaterThan(0);
    // The invoice update was still issued (the extracted_data merge for vendor_name).
    expect(calls.invoiceUpdate.length).toBeGreaterThan(0);
  });

  it('passes invoice.account_id (not slug or any other id) to retryVendorMatchingAction (REQ: EDIT-04)', async () => {
    const { client } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      // Intentionally pass a slug that differs from the invoice's account_id
      // to prove the action does NOT forward the slug.
      accountSlug: 'some-other-slug',
      vendorName: 'NEW VENDOR PTY LTD',
    });

    expect(retryVendorMatchingActionMock).toHaveBeenCalledTimes(1);
    const [, calledAccountId] = retryVendorMatchingActionMock.mock.calls[0]!;
    expect(calledAccountId).toBe(EDITABLE_INVOICE.account_id);
    // And critically NOT the slug or invoice id.
    expect(calledAccountId).not.toBe('some-other-slug');
    expect(calledAccountId).not.toBe(VALID_INVOICE_ID);
  });

  it('invokes retryVendorMatching AFTER writeUserCorrectionAudit and BEFORE rerunValidationSafe — I-04 ordering (REQ: EDIT-04)', async () => {
    const callOrder: string[] = [];
    const { client } = buildClient({ invoice: EDITABLE_INVOICE });

    // Wrap the client.rpc + audit-trail insert to record their relative
    // ordering against the rematch mock. We tap into existing call counters
    // by overriding the spies after buildClient returns.
    const originalRpc = (client as { rpc: AnyFn }).rpc;
    (client as { rpc: AnyFn }).rpc = vi.fn(async (...args: unknown[]) => {
      const [name] = args as [string, unknown];
      if (name === 'force_refresh_validation') {
        callOrder.push('validation');
      }
      return (originalRpc as AnyFn)(...args);
    });
    const originalFrom = (client as { from: AnyFn }).from;
    (client as { from: AnyFn }).from = vi.fn((...args: unknown[]) => {
      const [table] = args as [string];
      const builder = (originalFrom as AnyFn)(table) as Record<
        string,
        AnyFn
      >;
      if (table === 'invoice_audit_trail') {
        const originalInsert = builder.insert!;
        builder.insert = vi.fn((...insertArgs: unknown[]) => {
          callOrder.push('audit');
          return originalInsert(...insertArgs);
        });
      }
      return builder;
    }) as AnyFn;

    // Tap rematch ordering too.
    retryVendorMatchingActionMock.mockImplementationOnce(async () => {
      callOrder.push('rematch');
      return {
        success: true,
        matched: true,
        vendorAccountId: 'matched-vendor-uuid',
      };
    });

    // Tap validation ordering: validateInvoice is the terminal step in the
    // I-04 chain, after the audit insert (sectionKey audit rows) and the
    // vendor rematch. Recording it here lets us assert the full ordering.
    validateInvoiceMock.mockImplementationOnce(async () => {
      callOrder.push('validation');
      return { id: 'vr-1' };
    });

    setClient(client);

    await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      vendorName: 'NEW VENDOR PTY LTD',
    });

    // I-04 ordering: audit → rematch → validation. The rematch may set a new
    // vendor_account_id on the invoice; the subsequent validation must see
    // that assignment so rate-card lookups bind to the corrected vendor.
    const auditIdx = callOrder.indexOf('audit');
    const rematchIdx = callOrder.indexOf('rematch');
    const validationIdx = callOrder.indexOf('validation');
    expect(auditIdx).toBeGreaterThanOrEqual(0);
    expect(rematchIdx).toBeGreaterThan(auditIdx);
    expect(validationIdx).toBeGreaterThan(rematchIdx);
  });

  it('returns vendorRematched=true on the result when vendor_name diff was detected (REQ: EDIT-04)', async () => {
    const { client } = buildClient({ invoice: EDITABLE_INVOICE });
    setClient(client);

    const result = await updateInvoiceHeaderAction({
      invoiceId: VALID_INVOICE_ID,
      accountSlug: 'acme',
      vendorName: 'NEW VENDOR PTY LTD',
    });

    expect(result).toMatchObject({
      success: true,
      vendorRematched: true,
    });
  });
});
