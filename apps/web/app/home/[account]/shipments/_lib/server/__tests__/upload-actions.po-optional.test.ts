/**
 * Phase 44 Plan 01 — Vitest coverage for the no_po branch in upload-actions.ts
 * (POOPT-PARSE-01 + POOPT-PARSE-02 noPoCount portion).
 *
 * Pattern mirrors `upload-actions.upsert.test.ts` (Phase 42) — mocks the same
 * surface (server-only, next/cache, next/navigation, @kit/next/actions,
 * @kit/shared/logger, ../shipment-mutations, ../risk-engine,
 * @kit/supabase/server-client) but uses an INDEPENDENT in-memory db (D-15:
 * tests must not share state with the upsert suite).
 *
 * Coverage:
 *   - Test A: blank PO field → status='no_po', rawPoReference=null,
 *             poNumber='', summary.noPoCount=1, summary.errorCount=0.
 *   - Test B: whitespace-only PO field ('   ') → same outcome (trim path).
 *   - Test C: a no_po row does NOT trigger a shipments lookup (D-02 contract).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { TEMPLATE_COLUMNS } from '../template-config';

// --- mock server-only and next/cache early --------------------------------
vi.mock('server-only', () => ({}));
// TRZ-314: confirmTemplateImport checks a role on the account first; these tests are about the import itself.
const accessGate = vi.hoisted(() => ({ allowed: true }));
vi.mock('~/lib/server/assert-access', () => ({
  assertAccountAccess: vi.fn(async () => {
    if (!accessGate.allowed) throw new Error('You do not have access to this account');
    return { id: 'user-1' };
  }),
}));
const { revalidatePathMock } = vi.hoisted(() => ({
  revalidatePathMock: vi.fn(),
}));
vi.mock('next/cache', () => ({
  revalidatePath: revalidatePathMock,
}));
vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
}));

// --- mock @kit/next/actions to bypass auth/schema -------------------------
const FAKE_USER = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'lsp@example.com',
} as { id: string; email: string };

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: typeof FAKE_USER) => unknown) => {
    return async (data: unknown) => fn(data, FAKE_USER);
  },
}));

// --- mock @kit/shared/logger ----------------------------------------------
vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  }),
}));

// --- mock shipment-mutations + risk-engine (not exercised in parse-only path)
vi.mock('../shipment-mutations', () => ({
  createShipment: vi.fn(),
}));
vi.mock('../risk-engine', () => ({
  recalculateShipmentRisk: vi.fn(async () => undefined),
}));

// --- Phase 44 / POOPT-NOTIFY-01..03: mock the upload notification service so
// tests can assert call shape without exercising mailer/notifications surfaces.
const { notifyUploadOutcomeMock } = vi.hoisted(() => ({
  notifyUploadOutcomeMock: vi.fn(async () => undefined),
}));
vi.mock('../upload-notification.service', () => ({
  createUploadNotificationService: vi.fn(() => ({
    notifyUploadOutcome: notifyUploadOutcomeMock,
  })),
}));

// confirmTemplateImport now also resolves an admin client for the notifier
// path (notifications-insert grant + auth.admin.listUsers email lookup).
// Returns a minimal stub: the notifier itself is mocked above so the admin
// client never has its methods invoked.
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

// --- in-memory DB stub ----------------------------------------------------
type ShipmentRow = {
  id: string;
  account_id: string;
  po_number: string;
  // Phase 44 Plan 03 (POOPT-PARSE-04): shipment_number used by the post-loop
  // dedup lookup for no_po + unmatched rows.
  shipment_number?: string | null;
};

type PoRow = { id: string; account_id: string; po_number: string };

const db: {
  accounts: { id: string }[];
  shipments: ShipmentRow[];
  purchase_orders: PoRow[];
} = {
  accounts: [],
  shipments: [],
  purchase_orders: [],
};

// Counter for shipments-table SELECT calls — Test C asserts it never fires
// for a blank-PO row.
let shipmentsSelectCallCount = 0;

// Phase 44 Plan 03: track .in('shipment_number', ...) call args so Tests G–J
// can assert the dedup lookup fired (or didn't) and with what numbers.
const shipmentNumberInCalls: unknown[][] = [];

// Phase 44 Plan 05 (Test M): track shipments-table mutations so the test can
// assert that no_po/unmatched rows do NOT trigger inserts/updates against
// shipments during confirmTemplateImport.
// Phase 45 Plan 02 (Tests N–R): payload captured for assertion of insert/update
// shape (po_number=null, po_link_status, raw_po_reference).
const shipmentsMutations: Array<{
  op: 'update' | 'insert' | 'upsert';
  payload: unknown;
}> = [];

function buildSelectChain(table: string, opts?: { count?: string; head?: boolean }) {
  if (table === 'shipments') {
    shipmentsSelectCallCount++;
  }
  const filters: { field: string; value: unknown; op: 'eq' | 'in' | 'gte' | 'lte' }[] = [];
  const chain = {
    eq(field: string, value: unknown) {
      filters.push({ field, value, op: 'eq' });
      return chain;
    },
    in(field: string, value: unknown[]) {
      filters.push({ field, value, op: 'in' });
      if (table === 'shipments' && field === 'shipment_number') {
        shipmentNumberInCalls.push(value);
      }
      return chain;
    },
    gte(field: string, value: unknown) {
      filters.push({ field, value, op: 'gte' });
      return chain;
    },
    lte(field: string, value: unknown) {
      filters.push({ field, value, op: 'lte' });
      return chain;
    },
    apply(): unknown[] {
      const rows: unknown[] =
        ((db as unknown) as Record<string, unknown[]>)[table] ?? [];
      return rows.filter((row: unknown) => {
        const r = row as Record<string, unknown>;
        return filters.every((f) => {
          if (f.op === 'eq') return r[f.field] === f.value;
          if (f.op === 'in') return (f.value as unknown[]).includes(r[f.field]);
          if (f.op === 'gte') return String(r[f.field]) >= String(f.value);
          if (f.op === 'lte') return String(r[f.field]) <= String(f.value);
          return false;
        });
      });
    },
    single() {
      const matches = chain.apply();
      if (matches.length === 0)
        return Promise.resolve({ data: null, error: { code: 'PGRST116' } });
      if (matches.length > 1)
        return Promise.resolve({ data: null, error: { code: 'PGRST116' } });
      return Promise.resolve({ data: matches[0], error: null });
    },
    maybeSingle() {
      const matches = chain.apply();
      if (matches.length === 0) return Promise.resolve({ data: null, error: null });
      return Promise.resolve({ data: matches[0], error: null });
    },
    then(resolve: (value: { data: unknown[]; error: null; count?: number }) => void) {
      const matches = chain.apply();
      if (opts?.count === 'exact' || opts?.head) {
        return resolve({ data: opts?.head ? [] : matches, error: null, count: matches.length });
      }
      return resolve({ data: matches, error: null });
    },
  };
  return chain;
}

function createMockClient() {
  return {
    from(table: string) {
      return {
        select(_cols: string, opts?: { count?: string; head?: boolean }) {
          return buildSelectChain(table, opts);
        },
        update(payload: unknown) {
          if (table === 'shipments') {
            shipmentsMutations.push({ op: 'update', payload });
          }
          const updateChain = {
            eq() {
              return updateChain;
            },
            then(resolve: (value: { error: null }) => void) {
              return resolve({ error: null });
            },
          };
          return updateChain;
        },
        insert(payload: unknown) {
          if (table === 'shipments') {
            shipmentsMutations.push({ op: 'insert', payload });
          }
          // Phase 45 Plan 02 / D-05: confirmTemplateImport's no_po/unmatched
          // INSERT path calls .insert(...).select('id').single() — return a
          // chain that resolves a synthetic id. Plain await is also supported.
          return {
            select() {
              return {
                single: async () => ({
                  data: { id: 'new-shipment-id' },
                  error: null,
                }),
              };
            },
            then(resolve: (value: { error: null }) => void) {
              return resolve({ error: null });
            },
          };
        },
        upsert(payload: unknown) {
          if (table === 'shipments') {
            shipmentsMutations.push({ op: 'upsert', payload });
          }
          return {
            then(resolve: (value: { error: null }) => void) {
              return resolve({ error: null });
            },
          };
        },
      };
    },
  };
}

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => createMockClient(),
}));

// --- import actions under test AFTER mocks --------------------------------
import { parseUploadTemplate, confirmTemplateImport } from '../upload-actions';
// Phase 45 Plan 02 (Test R): import the mocked createShipment helper so its
// .mock.calls can be inspected for the D-07 regression assertion.
import { createShipment } from '../shipment-mutations';

const TEMPLATE_HEADER = TEMPLATE_COLUMNS.map((c) => c.label).join(',');

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';

function resetDb() {
  db.accounts = [{ id: ACCOUNT_A }];
  db.shipments = [];
  db.purchase_orders = [];
  shipmentsSelectCallCount = 0;
  shipmentNumberInCalls.length = 0;
  shipmentsMutations.length = 0;
  notifyUploadOutcomeMock.mockReset();
  notifyUploadOutcomeMock.mockResolvedValue(undefined);
}

// ST-019: HBL (shipment_number) is now required for every row.
const DEFAULT_HBL = 'HBL-DEFAULT-1';

// Build a CSV data row with all cells empty except PO Number and a default HBL.
// (ST-019: a blank shipment_number is now a hard error, so a default HBL is
// injected — the PO-optional behaviour under test is independent of the HBL.)
function rowWithPo(po: string): string {
  const cells = TEMPLATE_COLUMNS.map((c) => {
    if (c.key === 'po_number') return po;
    if (c.key === 'shipment_number') return DEFAULT_HBL;
    return '';
  });
  return cells.join(',');
}

// Phase 44 Plan 03 helper: build a CSV row with PO Number and Shipment Number
// cells populated. All other cells empty.
function rowWithPoAndShipment(po: string, shipmentNumber: string): string {
  const cells = TEMPLATE_COLUMNS.map((c) => {
    if (c.key === 'po_number') return po;
    if (c.key === 'shipment_number') return shipmentNumber;
    return '';
  });
  return cells.join(',');
}

describe('upload-actions: no_po branch (Phase 44 Plan 01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDb();
  });

  // ============================================================
  // Test A — blank PO field → error (PO is mandatory on upload)
  // ============================================================
  it('classifies a row with a blank PO field as an error (PO is mandatory)', async () => {
    const csv = `${TEMPLATE_HEADER}\n${rowWithPo('')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-no-po.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        poNumber: string;
        rawPoReference?: string | null;
        errorReason?: string;
      }>;
      summary: {
        updateCount: number;
        createCount: number;
        skipCount: number;
        errorCount: number;
        unmatchedCount: number;
        noPoCount: number;
      };
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('error');
    expect(result.rows[0]!.errorReason).toBe('PO Number is required');
    expect(result.rows[0]!.poNumber).toBe('');
    expect(result.summary.errorCount).toBe(1);
    expect(result.summary.noPoCount).toBe(0);
    expect(result.summary.unmatchedCount).toBe(0);
  });

  // ============================================================
  // Test B — whitespace-only PO field → error (trim path)
  // ============================================================
  it('classifies a row with a whitespace-only PO field as an error', async () => {
    const csv = `${TEMPLATE_HEADER}\n${rowWithPo('   ')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-ws-po.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        poNumber: string;
        rawPoReference?: string | null;
        errorReason?: string;
      }>;
      summary: {
        noPoCount: number;
        errorCount: number;
      };
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('error');
    expect(result.rows[0]!.errorReason).toBe('PO Number is required');
    expect(result.rows[0]!.poNumber).toBe('');
    expect(result.summary.errorCount).toBe(1);
    expect(result.summary.noPoCount).toBe(0);
  });

  // ============================================================
  // Test C — blank-PO error row does NOT trigger any shipments lookup
  //
  // Row 1: real PO 'REAL-PO' → one per-row shipments lookup (by HBL).
  // Row 2: blank PO          → error, no per-row lookup. Errors are not part of
  // the no_po/unmatched dedup set either, so no batched dedup fires. Net
  // shipments selects: 1 (just REAL-PO's per-row lookup).
  // ============================================================
  it('skips all shipments lookups for a blank-PO error row', async () => {
    // Phase 44 / POOPT-PARSE-03: seed a matching PO so REAL-PO stays 'create'
    // (otherwise the new contract would reclassify it as 'unmatched').
    db.purchase_orders = [
      { id: '99999999-9999-9999-9999-999999999999', account_id: ACCOUNT_A, po_number: 'REAL-PO' },
    ];
    const csv = [
      TEMPLATE_HEADER,
      rowWithPo('REAL-PO'),
      rowWithPo(''),
    ].join('\n');

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-mixed.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        rawPoReference?: string | null;
        errorReason?: string;
      }>;
      summary: { noPoCount: number; errorCount: number };
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(2);
    // Row 1 (real PO with no existing shipment) is a 'create' row.
    expect(result.rows[0]!.status).toBe('create');
    // Row 2 (blank PO) is an error and must not have triggered a shipments lookup.
    expect(result.rows[1]!.status).toBe('error');
    expect(result.rows[1]!.errorReason).toBe('PO Number is required');
    expect(result.summary.errorCount).toBe(1);
    expect(result.summary.noPoCount).toBe(0);

    // Only REAL-PO's per-row SELECT fires (1). The blank-PO row errors before
    // any lookup and is excluded from the no_po/unmatched dedup batch.
    expect(shipmentsSelectCallCount).toBe(1);
  });

  // ============================================================
  // Test D — non-existent PO → unmatched + verbatim rawPoReference
  // (POOPT-PARSE-03)
  // ============================================================
  it('reclassifies a row whose PO is not in purchase_orders as unmatched with verbatim rawPoReference', async () => {
    // Seed a different PO so the lookup map exists but does not contain LOV-UNKNOWN.
    db.purchase_orders = [
      { id: '22222222-2222-2222-2222-222222222222', account_id: ACCOUNT_A, po_number: 'LOV-100' },
    ];

    const csv = `${TEMPLATE_HEADER}\n${rowWithPo('LOV-UNKNOWN')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-unmatched.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        poNumber: string;
        purchaseOrderId: string | null;
        rawPoReference?: string | null;
      }>;
      summary: {
        updateCount: number;
        createCount: number;
        skipCount: number;
        errorCount: number;
        unmatchedCount: number;
        noPoCount: number;
      };
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('unmatched');
    expect(result.rows[0]!.rawPoReference).toBe('LOV-UNKNOWN');
    expect(result.rows[0]!.purchaseOrderId).toBeNull();
    expect(result.summary.unmatchedCount).toBe(1);
    expect(result.summary.createCount).toBe(0);
    expect(result.summary.errorCount).toBe(0);
  });

  // ============================================================
  // Test E — case + whitespace round-trip on rawPoReference (D-03)
  // ============================================================
  it('preserves verbatim case and whitespace in rawPoReference when reclassifying as unmatched', async () => {
    // Seed an unrelated PO so the post-loop branch runs.
    db.purchase_orders = [
      { id: '33333333-3333-3333-3333-333333333333', account_id: ACCOUNT_A, po_number: 'LOV-OTHER' },
    ];

    const verbatim = '  lov-mixed-Case  ';
    // The CSV cell goes through parseCsvLine (which trims whitespace per cell), so
    // to truly assert verbatim preservation the rawPoCell read must occur PRE-trim.
    // parseCsvLine trims, so the verbatim value the parser sees is 'lov-mixed-Case'.
    // Per D-03 the rawPoReference round-trips the pre-NORMALIZATION (pre-upper,
    // pre-internal-trim) value — i.e. the cell value as it sits after parseCsvLine.
    const csv = `${TEMPLATE_HEADER}\n${rowWithPo(verbatim)}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-case.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        rawPoReference?: string | null;
        purchaseOrderId: string | null;
      }>;
      summary: { unmatchedCount: number };
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('unmatched');
    // parseCsvLine trims outer whitespace; the rawPoReference preserves CASE
    // (which the normalization step would have lost). normalizePoNumber would
    // produce 'LOV-MIXED-CASE'; the verbatim value retains lowercase letters.
    expect(result.rows[0]!.rawPoReference).toBe('lov-mixed-Case');
    expect(result.rows[0]!.purchaseOrderId).toBeNull();
    expect(result.summary.unmatchedCount).toBe(1);
  });

  // ============================================================
  // Test F — matched PO is NOT reclassified (regression guard)
  // ============================================================
  it('does not reclassify a row whose PO is present in purchase_orders', async () => {
    const PO_ID = '44444444-4444-4444-4444-444444444444';
    db.purchase_orders = [
      { id: PO_ID, account_id: ACCOUNT_A, po_number: 'LOV-200' },
    ];

    const csv = `${TEMPLATE_HEADER}\n${rowWithPo('LOV-200')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-matched.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        purchaseOrderId: string | null;
        rawPoReference?: string | null;
      }>;
      summary: {
        unmatchedCount: number;
        createCount: number;
      };
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('create');
    expect(result.rows[0]!.purchaseOrderId).toBe(PO_ID);
    expect(result.summary.unmatchedCount).toBe(0);
    expect(result.summary.createCount).toBe(1);
  });

  // ============================================================
  // Test G — blank PO is an error even when its HBL matches an existing
  // shipment (the mandatory-PO error takes precedence; no dedup runs).
  // ============================================================
  it('errors a blank-PO row even when its shipment_number matches an existing shipment', async () => {
    const SHIP_ID = '55555555-5555-5555-5555-555555555555';
    db.shipments = [
      {
        id: SHIP_ID,
        account_id: ACCOUNT_A,
        po_number: 'EXISTING-PO',
        shipment_number: 'SHP-001',
      },
    ];

    const csv = `${TEMPLATE_HEADER}\n${rowWithPoAndShipment('', 'SHP-001')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-no-po-matched-ship.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        shipmentId: string | null;
        errorReason?: string;
      }>;
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('error');
    expect(result.rows[0]!.errorReason).toBe('PO Number is required');
    expect(result.rows[0]!.shipmentId).toBeNull();
    // The blank-PO row errors before any lookup — no dedup fires.
    expect(shipmentNumberInCalls).toHaveLength(0);
  });

  // ============================================================
  // Test H (ST-019) — a row whose HBL matches an existing shipment is an
  // UPDATE, regardless of whether its PO is unmatched. HBL identifies the
  // shipment now, so the row matches by HBL in the main per-row lookup and
  // never reaches the no_po/unmatched dedup path.
  // ============================================================
  it('updates the shipment matched by HBL even when the row PO is unmatched', async () => {
    const SHIP_ID = '66666666-6666-6666-6666-666666666666';
    db.shipments = [
      {
        id: SHIP_ID,
        account_id: ACCOUNT_A,
        po_number: 'OTHER-PO',
        shipment_number: 'SHP-002',
      },
    ];

    // Row carries an unmatched PO but its HBL (SHP-002) matches the existing
    // shipment, so it binds to that shipment by HBL.
    const csv = `${TEMPLATE_HEADER}\n${rowWithPoAndShipment('LOV-MISSING', 'SHP-002')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-hbl-match.csv',
    })) as {
      success: true;
      rows: Array<{
        status: string;
        shipmentId: string | null;
        purchaseOrderId: string | null;
      }>;
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    // Matched by HBL -> update/skip path, NOT unmatched. No milestone changes in
    // this row, so it's a no-op 'skip', but it is bound to the existing shipment.
    expect(['update', 'skip']).toContain(result.rows[0]!.status);
    expect(result.rows[0]!.shipmentId).toBe(SHIP_ID);
    // update/skip rows don't run the PO batched lookup, so purchaseOrderId stays null.
    expect(result.rows[0]!.purchaseOrderId).toBeNull();
  });

  // ============================================================
  // Test I (ST-019) — the shipment_number dedup lookup runs only for
  // no_po/unmatched rows, not for create rows. A row with a matched PO + HBL
  // is a 'create' row, so the dedup batched lookup must NOT fire for it.
  // ============================================================
  it('does not invoke the shipment_number dedup lookup for create rows', async () => {
    db.purchase_orders = [
      { id: '99999999-9999-9999-9999-999999999999', account_id: ACCOUNT_A, po_number: 'REAL-PO' },
    ];
    const csv = `${TEMPLATE_HEADER}\n${rowWithPo('REAL-PO')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-create-no-dedup.csv',
    })) as {
      success: true;
      rows: Array<{ status: string; shipmentId: string | null }>;
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('create');
    // Dedup lookup must NOT fire — create rows are not dedup candidates.
    expect(shipmentNumberInCalls).toHaveLength(0);
  });

  // ============================================================
  // Test J — blank PO is an error even when its shipment_number matches no
  // existing shipment (still an error; no dedup runs).
  // ============================================================
  it('errors a blank-PO row whose shipment_number does not match any existing shipment', async () => {
    db.shipments = [
      {
        id: '88888888-8888-8888-8888-888888888888',
        account_id: ACCOUNT_A,
        po_number: 'EXISTING-PO',
        shipment_number: 'SHP-003',
      },
    ];

    const csv = `${TEMPLATE_HEADER}\n${rowWithPoAndShipment('', 'SHP-999')}`;

    const result = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'phase44-no-po-unmatched-ship.csv',
    })) as {
      success: true;
      rows: Array<{ status: string; shipmentId: string | null; errorReason?: string }>;
    };

    expect(result.success).toBe(true);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]!.status).toBe('error');
    expect(result.rows[0]!.errorReason).toBe('PO Number is required');
    expect(result.rows[0]!.shipmentId).toBeNull();
    // The blank-PO row errors before any lookup — no dedup fires.
    expect(shipmentNumberInCalls).toHaveLength(0);
  });

  // ============================================================
  // Phase 44 Plan 05 — Tests K / L / M (POOPT-NOTIFY-01..03)
  //
  // confirmTemplateImport now invokes createUploadNotificationService(...)
  // .notifyUploadOutcome(...) exactly once after the upsert loop. The call
  // is awaited (D-11) so a notification-insert error propagates; mailer
  // failures are swallowed inside the service per D-10.
  //
  // Tests use the existing po-optional supabase mock harness; the mock
  // was extended in Plan 05 with .gte/.lte selectors plus update/insert/
  // upsert tracking so these confirmTemplateImport tests can run without
  // pulling in the upsert.test fixtures.
  // ============================================================

  // Build a confirm-payload row carrying every field ConfirmImportSchema
  // expects (a few are unused by this branch but must satisfy the schema —
  // recall enhanceAction is mocked so zod is bypassed at runtime).
  function buildRow(overrides: {
    status: 'update' | 'create' | 'no_po' | 'unmatched';
    shipmentId?: string | null;
    poNumber?: string;
    rawPoReference?: string | null;
  }) {
    return {
      status: overrides.status,
      shipmentId: overrides.shipmentId ?? null,
      poNumber: overrides.poNumber ?? '',
      purchaseOrderId: null,
      orderPlacementDate: null,
      changes: [],
      rawPoReference: overrides.rawPoReference ?? null,
    };
  }

  // ============================================================
  // Test K — exactly-once notifier call with correct counts
  // ============================================================
  it('confirmTemplateImport invokes notifyUploadOutcome exactly once with the expected summary (POOPT-NOTIFY-01..02)', async () => {
    const payload = {
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase44-batch.csv',
      rows: [
        buildRow({ status: 'no_po' }),
        buildRow({ status: 'unmatched', poNumber: 'LOV-X', rawPoReference: 'LOV-X' }),
        buildRow({ status: 'unmatched', poNumber: 'LOV-Y', rawPoReference: 'LOV-Y' }),
      ],
    };

    await confirmTemplateImport(payload as never);

    // Exactly one notifier invocation.
    expect(notifyUploadOutcomeMock).toHaveBeenCalledTimes(1);

    // Argument shape — counts derived from the payload's row statuses.
    // Phase 45 Plan 02: createCount is the number of inserted shipments rows;
    // each no_po/unmatched row without a shipmentId now produces an insert,
    // so this batch (1 no_po + 2 unmatched, all without shipmentId) yields 3.
    // noPoCount / unmatchedCount remain parser-side classification counts (1 / 2).
    expect(notifyUploadOutcomeMock).toHaveBeenCalledWith({
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase44-batch.csv',
      summary: {
        updateCount: 0,
        createCount: 3,
        skipCount: 0,
        errorCount: 0,
        unmatchedCount: 2,
        noPoCount: 1,
      },
    });
  });

  // ============================================================
  // Test L — notifier rejection propagates and short-circuits revalidatePath
  // (D-11: awaited, not fire-and-forget)
  // ============================================================
  it('propagates a notifier rejection out of confirmTemplateImport and skips revalidatePath (POOPT-NOTIFY-03 / D-11)', async () => {
    notifyUploadOutcomeMock.mockRejectedValueOnce(new Error('insert failed'));
    revalidatePathMock.mockClear();

    const payload = {
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase44-fail.csv',
      rows: [buildRow({ status: 'no_po' })],
    };

    await expect(confirmTemplateImport(payload as never)).rejects.toThrow(
      'insert failed',
    );

    // The notifier still ran exactly once.
    expect(notifyUploadOutcomeMock).toHaveBeenCalledTimes(1);

    // revalidatePath sits AFTER the awaited notifier call — must not have run
    // because the rejection short-circuited the action.
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  // ============================================================
  // Test M — Phase 45 update: no_po + unmatched rows now ARE persisted via
  // direct insert. Originally a Phase 44 baseline that asserted zero
  // mutations; Phase 45 Plan 02 (POOPT-PILL-*) implements the upsert path,
  // so the assertion is inverted: the batch produces 3 inserts.
  // ============================================================
  it('writes a shipments insert per no_po/unmatched row when shipmentId is unset (Phase 45 persistence)', async () => {
    const payload = {
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase45-persist.csv',
      rows: [
        buildRow({ status: 'no_po' }),
        buildRow({ status: 'unmatched', poNumber: 'LOV-X', rawPoReference: 'LOV-X' }),
        buildRow({ status: 'unmatched', poNumber: 'LOV-Y', rawPoReference: 'LOV-Y' }),
      ],
    };

    await confirmTemplateImport(payload as never);

    // Phase 45: each row produces exactly one insert against shipments.
    expect(shipmentsMutations).toHaveLength(3);
    expect(shipmentsMutations.every((m) => m.op === 'insert')).toBe(true);
  });

  // ============================================================
  // Phase 45 Plan 02 — Tests N / O / P / Q / R (POOPT-PILL-01..05, D-18)
  //
  // confirmTemplateImport now persists no_po and unmatched rows directly
  // via client.from('shipments').insert/.update. The mock harness was
  // extended above to capture insert/update payloads and to support the
  // .select('id').single() chain that the INSERT path uses.
  // ============================================================

  // ============================================================
  // Test N — insert no_po row with po_number=null, raw_po_reference=null
  // ============================================================
  it('inserts a no_po row with po_number=null, po_link_status=no_po, raw_po_reference=null', async () => {
    const result = (await confirmTemplateImport({
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase45-no-po.csv',
      rows: [buildRow({ status: 'no_po' })],
    } as never)) as { createdCount: number; updatedCount: number };

    const inserts = shipmentsMutations.filter((m) => m.op === 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]!.payload).toMatchObject({
      account_id: ACCOUNT_A,
      po_number: null,
      po_link_status: 'no_po',
      raw_po_reference: null,
    });
    expect(result.createdCount).toBe(1);
  });

  // ============================================================
  // Test O — insert unmatched row with raw_po_reference verbatim
  // ============================================================
  it('inserts an unmatched row with raw_po_reference verbatim', async () => {
    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase45-unmatched.csv',
      rows: [
        buildRow({
          status: 'unmatched',
          poNumber: 'LOV-999',
          rawPoReference: 'LOV-999',
        }),
      ],
    } as never);

    const inserts = shipmentsMutations.filter((m) => m.op === 'insert');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]!.payload).toMatchObject({
      po_number: null,
      po_link_status: 'unmatched',
      raw_po_reference: 'LOV-999',
    });
  });

  // ============================================================
  // Test P — update existing shipment for no_po row when shipmentId is set
  // ============================================================
  it('updates an existing shipment for a no_po row when shipmentId is set', async () => {
    const SHIP_ID = '55555555-5555-5555-5555-555555555555';
    const result = (await confirmTemplateImport({
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase45-no-po-update.csv',
      rows: [buildRow({ status: 'no_po', shipmentId: SHIP_ID })],
    } as never)) as { createdCount: number; updatedCount: number };

    const updates = shipmentsMutations.filter((m) => m.op === 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0]!.payload).toMatchObject({
      po_number: null,
      po_link_status: 'no_po',
      raw_po_reference: null,
    });
    expect(result.updatedCount).toBe(1);
  });

  // ============================================================
  // Test Q — update existing shipment for unmatched row threading raw_po_reference
  // ============================================================
  it('updates an existing shipment for an unmatched row threading raw_po_reference', async () => {
    const SHIP_ID = '66666666-6666-6666-6666-666666666666';
    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase45-unmatched-update.csv',
      rows: [
        buildRow({
          status: 'unmatched',
          shipmentId: SHIP_ID,
          poNumber: 'LOV-999',
          rawPoReference: 'LOV-999',
        }),
      ],
    } as never);

    const updates = shipmentsMutations.filter((m) => m.op === 'update');
    expect(updates).toHaveLength(1);
    expect(updates[0]!.payload).toMatchObject({
      po_link_status: 'unmatched',
      raw_po_reference: 'LOV-999',
    });
  });

  // ============================================================
  // Test R — D-07 regression: matched/create rows do NOT explicitly set
  // po_link_status (rely on Phase 43 enum DEFAULT 'matched').
  // ============================================================
  it('does not explicitly set po_link_status on matched/create rows (D-07 regression)', async () => {
    // The 'create' branch calls createShipment (mocked at module top). Inspect
    // call args via vi.mocked(createShipment).mock.calls.
    vi.mocked(createShipment).mockResolvedValueOnce({
      id: 'created-shipment-id',
      po_number: 'PO-EXISTS',
    } as never);

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      accountSlug: 'acme-lsp',
      fileName: 'phase45-matched-regression.csv',
      rows: [buildRow({ status: 'create', poNumber: 'PO-EXISTS' })],
    } as never);

    const calls = vi.mocked(createShipment).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    const firstCallArg = calls[0]![0] as unknown as Record<string, unknown>;
    expect(firstCallArg).not.toHaveProperty('po_link_status');
  });
});
