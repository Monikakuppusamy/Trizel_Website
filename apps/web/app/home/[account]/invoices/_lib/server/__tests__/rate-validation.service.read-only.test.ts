/**
 * Regression test locking in the read-only contract for the
 * rate-validation service on the invoice_line_items table.
 *
 * Background: during the Phase 50 wave-1 closure, a race condition was
 * discovered between
 * `rate-validation.service.ts:createOrUpdateInvoiceLineItem` (the old
 * private method, which performed INSERT/UPDATE on invoice_line_items)
 * and the explicit DML inside `updateInvoiceLineItemsAction`. The two
 * writers raced after every user save, causing duplicate `line_number=0`
 * rows to appear and silently clobbering the descriptions/rates the user
 * had just authored.
 *
 * The proper fix replaced the writer with a pure synchronous
 * `resolveInvoiceLineItemId` resolver. This test asserts the read-only
 * contract is preserved: a single `validateInvoice` pass must NOT issue
 * any INSERT/UPDATE/DELETE statements against `invoice_line_items`. Only
 * SELECT statements (for the existing-id lookup at lines 484-491) are
 * permitted.
 *
 * Co-location deviation: the originating plan specified placing this
 * file under `packages/features/team-accounts/src/server/services/
 * __tests__/`. That path is not discovered by
 * `apps/web/vitest.config.ts` (whose root is `apps/web/`), so we
 * co-locate the test with the related invoice-edit-actions test suite
 * under `apps/web/app/home/[account]/invoices/_lib/server/__tests__/`.
 * The semantic intent is unchanged — the test exercises the
 * `@kit/team-accounts/server/services` package boundary directly.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Import the rate-validation service directly (NOT via the barrel
// `@kit/team-accounts/server/services`) to avoid loading
// account-invitations.service, which parses EMAIL_SENDER from process.env at
// import time and would fail under the test alias config.
import { createRateValidationService } from '../../../../../../../../../packages/features/team-accounts/src/server/services/rate-validation.service';

// ---------------------------------------------------------------------------
// Module mocks — keep the surface area narrow; the service does its own DB
// work via this.client, which we provide as an in-memory fake below.
// ---------------------------------------------------------------------------

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  }),
}));

// ---------------------------------------------------------------------------
// In-memory Supabase client mock
//
// Records every call against `invoice_line_items` so the assertion can
// detect any INSERT/UPDATE/DELETE that would re-introduce the wave-1
// race. Other tables (invoice_validation_results, line_item_validations,
// invoices, charge_codes, rate_cards, …) return realistic empty/minimal
// shapes — just enough for validateInvoice to traverse its happy path.
// ---------------------------------------------------------------------------

type DmlCall = { table: string; method: 'select' | 'insert' | 'update' | 'delete' | 'upsert' };

interface InvoiceSeed {
  id: string;
  account_id: string;
  vendor_account_id: string | null;
  carrier_id: string | null;
  status: string;
  bol_date: string | null;
  invoice_date: string | null;
  extracted_data: {
    line_items: Array<{
      charge_code: string | null;
      description: string | null;
      quantity: number | null;
      rate: number | null;
      amount: number | null;
    }>;
    departure_date?: string | null;
  };
}

interface LineItemSeed {
  id: string;
  line_number: number;
  description: string;
}

function buildMockClient(opts: {
  invoice: InvoiceSeed;
  existingLineItems: LineItemSeed[];
}) {
  const calls: DmlCall[] = [];

  const validationResultRow = {
    id: 'vr-test-1',
    invoice_id: opts.invoice.id,
    account_id: opts.invoice.account_id,
    validation_status: 'in_progress',
  };

  // Each `from(table)` returns a fluent builder. The builder records the
  // method invoked (select / insert / update / delete) into `calls` before
  // returning a promise-like resolver chain. The chain shape is whatever
  // validateInvoice actually invokes — empirically traced from the service
  // source.
  const from = vi.fn((table: string) => {
    const builder: Record<string, unknown> = {};

    builder.select = vi.fn((_fields?: string) => {
      calls.push({ table, method: 'select' });
      const selectChain: Record<string, unknown> = {
        eq: vi.fn(() => selectChain),
        in: vi.fn(() => selectChain),
        gte: vi.fn(() => selectChain),
        lte: vi.fn(() => selectChain),
        order: vi.fn(() => selectChain),
        limit: vi.fn(() => selectChain),
        single: vi.fn(async () => {
          if (table === 'invoices') return { data: opts.invoice, error: null };
          if (table === 'invoice_validation_results')
            return { data: validationResultRow, error: null };
          return { data: null, error: { code: 'PGRST116' } };
        }),
        maybeSingle: vi.fn(async () => {
          if (table === 'invoice_validation_results')
            return { data: null, error: null };
          return { data: null, error: null };
        }),
        // Allow `await query` (no terminator) — return the bulk results
        then: (resolve: (v: { data: unknown; error: null }) => unknown) => {
          if (table === 'invoice_line_items') {
            return resolve({ data: opts.existingLineItems, error: null });
          }
          return resolve({ data: [], error: null });
        },
      };
      // Make the chain itself thenable so `await client.from(t).select('*').eq(...)`
      // resolves with the data array; the `.then` above runs for the chain
      // returned by select() too.
      return selectChain;
    });

    builder.insert = vi.fn((_payload: unknown) => {
      calls.push({ table, method: 'insert' });
      // After an insert, callers chain `.select().single()` (for validation
      // result) OR await the bare promise (for line_item_validations).
      const insertChain = {
        select: vi.fn(() => ({
          single: vi.fn(async () => ({ data: validationResultRow, error: null })),
        })),
        then: (resolve: (v: { data: null; error: null }) => unknown) =>
          resolve({ data: null, error: null }),
      };
      return insertChain;
    });

    builder.update = vi.fn((_payload: unknown) => {
      calls.push({ table, method: 'update' });
      const updateChain = {
        eq: vi.fn(() => ({
          select: vi.fn(() => ({
            single: vi.fn(async () => ({ data: validationResultRow, error: null })),
          })),
          then: (resolve: (v: { data: null; error: null }) => unknown) =>
            resolve({ data: null, error: null }),
        })),
      };
      return updateChain;
    });

    builder.delete = vi.fn(() => {
      calls.push({ table, method: 'delete' });
      const deleteChain = {
        eq: vi.fn(async () => ({ data: null, error: null })),
        in: vi.fn(async () => ({ data: null, error: null })),
      };
      return deleteChain;
    });

    return builder;
  });

  const rpc = vi.fn(async (_name: string, _params?: unknown) => ({
    data: null,
    error: null,
  }));

  return { client: { from, rpc } as unknown, calls };
}

const SAMPLE_INVOICE: InvoiceSeed = {
  id: '11111111-1111-1111-1111-111111111111',
  account_id: '22222222-2222-2222-2222-222222222222',
  vendor_account_id: null, // no vendor → skips per-vendor rate-card filtering
  carrier_id: null,
  status: 'received',
  bol_date: '2026-05-01',
  invoice_date: '2026-05-01',
  extracted_data: {
    line_items: [
      {
        charge_code: '2001',
        description: 'USER-EDITED DESC',
        quantity: 1,
        rate: 100,
        amount: 100,
      },
    ],
  },
};

const SAMPLE_EXISTING_LINE: LineItemSeed = {
  id: 'li-existing-1',
  line_number: 0,
  description: 'USER-EDITED DESC',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('rate-validation.service — read-only contract on invoice_line_items', () => {
  it('validateInvoice does NOT write to invoice_line_items (zero INSERT/UPDATE/DELETE)', async () => {
    const { client, calls } = buildMockClient({
      invoice: SAMPLE_INVOICE,
      existingLineItems: [SAMPLE_EXISTING_LINE],
    });

    const service = createRateValidationService(
      // The service is typed against SupabaseClient<Database>; our in-memory
      // fake satisfies only the slice validateInvoice actually touches.
      client as unknown as Parameters<typeof createRateValidationService>[0],
    );

    await service.validateInvoice(SAMPLE_INVOICE.id, SAMPLE_INVOICE.account_id);

    const writesToInvoiceLineItems = calls.filter(
      (c) =>
        c.table === 'invoice_line_items' &&
        (c.method === 'insert' ||
          c.method === 'update' ||
          c.method === 'delete' ||
          c.method === 'upsert'),
    );

    expect(writesToInvoiceLineItems).toHaveLength(0);
  });

  it('validateInvoice still issues SELECT against invoice_line_items (the existing-id lookup at lines 484-491)', async () => {
    const { client, calls } = buildMockClient({
      invoice: SAMPLE_INVOICE,
      existingLineItems: [SAMPLE_EXISTING_LINE],
    });

    const service = createRateValidationService(
      client as unknown as Parameters<typeof createRateValidationService>[0],
    );

    await service.validateInvoice(SAMPLE_INVOICE.id, SAMPLE_INVOICE.account_id);

    const selectsOnLineItems = calls.filter(
      (c) => c.table === 'invoice_line_items' && c.method === 'select',
    );

    // Confirms the resolver is doing READ work — proves the test is
    // exercising the validateInvoice path, not skipping it silently.
    expect(selectsOnLineItems.length).toBeGreaterThan(0);
  });

  it('validateInvoice persists verdicts to validation tables (not invoice_line_items)', async () => {
    const { client, calls } = buildMockClient({
      invoice: SAMPLE_INVOICE,
      existingLineItems: [SAMPLE_EXISTING_LINE],
    });

    const service = createRateValidationService(
      client as unknown as Parameters<typeof createRateValidationService>[0],
    );

    await service.validateInvoice(SAMPLE_INVOICE.id, SAMPLE_INVOICE.account_id);

    // The legitimate validation-results writer must still fire so we know
    // the read-only refactor did not accidentally short-circuit the whole
    // validateInvoice flow. Either invoice_validation_results.insert (new
    // invoice) or .update (re-run on an existing validation record) is
    // acceptable; ditto for line_item_validations.
    const validationWrites = calls.filter(
      (c) =>
        (c.table === 'invoice_validation_results' ||
          c.table === 'line_item_validations') &&
        (c.method === 'insert' || c.method === 'update' || c.method === 'delete'),
    );

    expect(validationWrites.length).toBeGreaterThan(0);
  });

  // This test would have failed in the pre-Plan-50-15 world:
  // createOrUpdateInvoiceLineItem (formerly lines 1006-1059) would have
  // re-written the description on every validation pass, replacing the
  // user-edited value with the AI-extracted one.
  it('user-authored description survives a validation pass (proves the wave-1 race is fixed)', async () => {
    const { client, calls } = buildMockClient({
      invoice: SAMPLE_INVOICE,
      existingLineItems: [SAMPLE_EXISTING_LINE],
    });

    const service = createRateValidationService(
      client as unknown as Parameters<typeof createRateValidationService>[0],
    );

    await service.validateInvoice(SAMPLE_INVOICE.id, SAMPLE_INVOICE.account_id);

    // Stronger statement: ANY method that could possibly mutate the row
    // (insert / update / upsert / delete) on invoice_line_items is a
    // regression. We grep the call log defensively.
    const mutating = calls.filter(
      (c) =>
        c.table === 'invoice_line_items' &&
        c.method !== 'select',
    );
    expect(mutating).toEqual([]);
  });
});
