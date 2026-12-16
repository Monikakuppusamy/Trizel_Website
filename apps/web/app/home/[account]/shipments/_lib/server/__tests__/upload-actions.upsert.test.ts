/**
 * Phase 42 Plan 02 — Vitest integration tests for the UPSERT semantics in
 * `upload-actions.ts`. Covers AC-01..AC-08 + AC-12 (cross-tenant block on the
 * eager-resolve path).
 *
 * Pattern follows `po-upload-page-actions.test.ts` (Phase 40): we mock
 * `@kit/next/actions.enhanceAction` to bypass auth + Zod and call the inner
 * handler directly with a synthetic FAKE_USER. The Supabase client is replaced
 * with a hand-rolled mock that supports the chain calls used in
 * upload-actions.ts (`from(...).select(...).eq(...).single() / maybeSingle() /
 * raw`, `from(...).insert(...).select(...).single()`, `from(...).update(...)
 * .eq(...).eq(...)`, `from(...).upsert(..., { onConflict, ignoreDuplicates })`,
 * `from(...).select(..., { count, head }).eq(...)`).
 *
 * The mock uses a per-test in-memory store keyed by table so we can:
 *   - seed pre-existing shipments / purchase_orders before parseUploadTemplate
 *   - assert post-confirm rows in shipments / po_shipment_links
 *
 * This is a unit-style integration test — it verifies the action's branch
 * logic + DB-call shape without round-tripping a real Postgres instance. The
 * PgTAP suite in Plan 01 (po-auto-link-trigger.test.sql, po-shipment-links-rls
 * .test.sql) covers the DB-side trigger + RLS surface.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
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

// --- mock the shipment-mutations.createShipment and risk-engine -----------
//
// The test focuses on branch logic in upload-actions.ts (UPSERT semantics,
// ambiguity guard, batched PO lookup, eager-link UPSERT). The actual shipment
// row insert and risk recalc are exercised by their own unit tests; here we
// stub them so we can observe call args + record the synthetic new shipment
// id into the in-memory store.
let nextShipmentId = 1;
const newShipmentIds: string[] = [];

vi.mock('../shipment-mutations', () => ({
  createShipment: vi.fn(async (input: { accountId: string; poNumber: string; orderPlacementDate: string }) => {
    const id = `00000000-0000-0000-0000-${String(nextShipmentId++).padStart(12, '0')}`;
    newShipmentIds.push(id);
    // Mirror createShipment defaults so subsequent .update lands on a real row.
    db.shipments.push({
      id,
      account_id: input.accountId,
      po_number: input.poNumber,
      order_placement_date: input.orderPlacementDate,
      status: 'created',
      phase: 'origin',
      is_at_risk: false,
      booking_date: null,
      empty_pickup_date: null,
      container_loading_date: null,
      gate_in_date: null,
      etd: null,
      atd: null,
      eta: null,
      ata: null,
      customs_clearance_date: null,
      actual_delivery_date: null,
      empty_return_date: null,
      shipment_number: null,
      container_number: null,
      vendor_relationship_id: null,
    });
    return { id, po_number: input.poNumber };
  }),
}));

// Phase 44 / POOPT-NOTIFY-01..03: mock notifier so upsert tests are not
// gated on mailer/notifications wiring. The service is a no-op for batches
// with zero unmatched/no_po rows, but the import chain needs satisfying.
vi.mock('../upload-notification.service', () => ({
  createUploadNotificationService: vi.fn(() => ({
    notifyUploadOutcome: vi.fn(async () => undefined),
  })),
}));
vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

vi.mock('../risk-engine', () => ({
  recalculateShipmentRisk: vi.fn(async () => undefined),
}));

// --- in-memory DB stub -----------------------------------------------------
//
// Each test resets these arrays in beforeEach. The mock client matches the
// chain calls used in upload-actions.ts.
type ShipmentRow = {
  id: string;
  account_id: string;
  po_number: string;
  order_placement_date: string;
  status: string;
  phase: string;
  is_at_risk: boolean;
  booking_date: string | null;
  empty_pickup_date: string | null;
  container_loading_date: string | null;
  gate_in_date: string | null;
  etd: string | null;
  atd: string | null;
  eta: string | null;
  ata: string | null;
  customs_clearance_date: string | null;
  actual_delivery_date: string | null;
  empty_return_date: string | null;
  shipment_number: string | null;
  container_number: string | null;
  vendor_relationship_id?: string | null;
};

type PoRow = { id: string; account_id: string; po_number: string };

type LinkRow = {
  account_id: string;
  purchase_order_id: string;
  shipment_id: string;
};

type ContainerRow = {
  account_id: string;
  shipment_id: string;
  container_number: string;
};

type PoLspAssignmentRow = {
  purchase_order_id: string;
  vendor_relationship_id: string | null;
  status: string;
};

const db: {
  accounts: { id: string }[];
  shipments: ShipmentRow[];
  purchase_orders: PoRow[];
  po_shipment_links: LinkRow[];
  shipment_containers: ContainerRow[];
  po_lsp_assignments: PoLspAssignmentRow[];
  shipment_audit_log: { account_id: string; change_source: string; created_at: string }[];
  shipment_eta_history: unknown[];
} = {
  accounts: [],
  shipments: [],
  purchase_orders: [],
  po_shipment_links: [],
  shipment_containers: [],
  po_lsp_assignments: [],
  shipment_audit_log: [],
  shipment_eta_history: [],
};

function buildSelectChain(table: string, opts?: { count?: string; head?: boolean }) {
  const filters: { field: string; value: unknown; op: 'eq' | 'in' | 'gte' | 'lte' }[] = [];
  const chain = {
    eq(field: string, value: unknown) {
      filters.push({ field, value, op: 'eq' });
      return chain;
    },
    in(field: string, value: unknown[]) {
      filters.push({ field, value, op: 'in' });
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
    limit() {
      return chain;
    },
    apply(): unknown[] {
      const rows: unknown[] = ((db as unknown) as Record<string, unknown[]>)[table] ?? [];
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
      if (matches.length === 0) return Promise.resolve({ data: null, error: { code: 'PGRST116' } });
      if (matches.length > 1) return Promise.resolve({ data: null, error: { code: 'PGRST116' } });
      return Promise.resolve({ data: matches[0], error: null });
    },
    maybeSingle() {
      const matches = chain.apply();
      if (matches.length === 0) return Promise.resolve({ data: null, error: null });
      if (matches.length > 1) return Promise.resolve({ data: null, error: { message: 'multi-match' } });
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
        insert(payload: unknown) {
          // One-shot insert. Used for shipment_eta_history, shipment_audit_log.
          // For the test we just record into the table; real DBs would assign
          // an id, but our test-side rows don't read it back via this insert path.
          const arr = ((db as unknown) as Record<string, unknown[]>)[table];
          if (Array.isArray(arr)) {
            if (Array.isArray(payload)) arr.push(...payload);
            else arr.push(payload);
          }
          return {
            select() {
              return {
                single: () => Promise.resolve({ data: payload, error: null }),
              };
            },
            then(resolve: (value: { data: unknown; error: null }) => void) {
              return resolve({ data: payload, error: null });
            },
          };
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
        upsert(
          payload: { account_id: string; purchase_order_id: string; shipment_id: string },
          opts: { onConflict: string; ignoreDuplicates: boolean },
        ) {
          // Account-scoped tenant boundary: an upsert targeting a PO that
          // belongs to a different account is rejected (mirrors the
          // po_shipment_links_insert RLS policy WITH CHECK clause —
          // can_manage_purchase_orders OR can_manage_shipments — both helpers
          // enforce account_id equality at the DB layer). We model that
          // boundary here as a stricter consistency check: the row's
          // account_id MUST match the PO's account_id, otherwise the upsert
          // fails (the test exercises this path in AC-12).
          if (table === 'po_shipment_links') {
            const po = db.purchase_orders.find((p) => p.id === payload.purchase_order_id);
            if (po && po.account_id !== payload.account_id) {
              return {
                then(resolve: (value: { error: { message: string } }) => void) {
                  return resolve({ error: { message: 'cross-tenant rejected' } });
                },
              };
            }
            // Idempotency: if a row already exists with the same conflict key,
            // ignoreDuplicates makes this a no-op.
            const existing = db.po_shipment_links.find(
              (l) =>
                l.purchase_order_id === payload.purchase_order_id &&
                l.shipment_id === payload.shipment_id,
            );
            if (existing && opts.ignoreDuplicates) {
              return {
                then(resolve: (value: { error: null }) => void) {
                  return resolve({ error: null });
                },
              };
            }
            db.po_shipment_links.push(payload);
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

// --- import the actions UNDER TEST after mocks are in place ---------------
import {
  parseUploadTemplate,
  confirmTemplateImport,
} from '../upload-actions';
import { TEMPLATE_COLUMNS } from '../template-config';

// --- shared CSV header (derived from TEMPLATE_COLUMNS so it always matches) ---
// Data rows below fill only the original leading columns (po_number ..
// empty_return_date); appended columns (mbl_number, origin/destination) stay
// blank and parse to empty, which is the intended no-op.
const TEMPLATE_HEADER = TEMPLATE_COLUMNS.map((c) => c.label).join(',');

// ST-019: HBL (shipment_number) is now required and is the shipment key.
const DEFAULT_HBL = 'HBL-DEFAULT-1';

// Build a CSV data row from a partial {columnKey: value} map, placing each value
// at its column's position in TEMPLATE_COLUMNS. Order-independent, so adding or
// reordering template columns never invalidates these fixtures.
// ST-019: a default shipment_number is injected when the caller doesn't set one,
// since every row now needs an HBL to parse (blank HBL = hard error).
function dataRow(values: Record<string, string>): string {
  const withHbl: Record<string, string> = { shipment_number: DEFAULT_HBL, ...values };
  return TEMPLATE_COLUMNS.map((c) => withHbl[c.key] ?? '').join(',');
}

const ACCOUNT_A = '11111111-1111-1111-1111-111111111111';
const ACCOUNT_B = '22222222-2222-2222-2222-222222222222';

function resetDb() {
  db.accounts = [{ id: ACCOUNT_A }, { id: ACCOUNT_B }];
  db.shipments = [];
  db.purchase_orders = [];
  db.po_shipment_links = [];
  db.shipment_containers = [];
  db.po_lsp_assignments = [];
  db.shipment_audit_log = [];
  db.shipment_eta_history = [];
  newShipmentIds.length = 0;
  nextShipmentId = 1;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

describe('upload-actions: UPSERT semantics (Phase 42 / v1.11)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetDb();
    accessGate.allowed = true;
  });

  it('TRZ-314: refuses a caller with no role on the account before anything is written', async () => {
    accessGate.allowed = false;
    await expect(
      confirmTemplateImport({ accountId: ACCOUNT_A, rows: [] } as never),
    ).rejects.toThrow('You do not have access to this account');
    expect(db.shipments).toHaveLength(0);
    expect(db.shipment_audit_log).toHaveLength(0);
  });

  // ============================================================
  // AC-01 — SHIP-01 happy path: new shipment created when PO has no match.
  // ============================================================
  it('AC-01: creates a new shipment when PO Number matches no existing shipment', async () => {
    // Phase 44 / POOPT-PARSE-03: seed matching PO so the row stays 'create'.
    db.purchase_orders.push({
      id: '00000000-0000-0000-0000-eeeeeeeeee01',
      account_id: ACCOUNT_A,
      po_number: 'NEWPO-001',
    });
    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'NEWPO-001' })}`;

    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as {
      success: true;
      rows: Array<{ status: string; errorReason?: string }>;
      summary: { createCount: number; updateCount: number; errorCount: number };
    };

    expect(parseResult.success).toBe(true);
    expect(parseResult.rows[0]!.status).toBe('create');
    expect(parseResult.rows[0]!.errorReason).toBeUndefined();
    // The old "PO not found in system" error must be gone.
    const csvText = JSON.stringify(parseResult);
    expect(csvText).not.toContain('PO not found in system');
    expect(parseResult.summary.createCount).toBe(1);

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows.filter((r) => r.status === 'create'),
    } as never);

    const newShipments = db.shipments.filter(
      (s) => s.account_id === ACCOUNT_A && s.po_number === 'NEWPO-001',
    );
    expect(newShipments).toHaveLength(1);
    expect(newShipments[0]!.status).toBe('created');
    expect(newShipments[0]!.phase).toBe('origin');
  });

  // ============================================================
  // AC-02 — Update path preserved.
  // ============================================================
  it('AC-02: updates an existing single-match shipment without creating a new one', async () => {
    const existingId = '00000000-0000-0000-0000-aaaaaaaaaaaa';
    db.shipments.push({
      id: existingId,
      account_id: ACCOUNT_A,
      po_number: 'EXISTING-001',
      order_placement_date: '2026-01-01',
      status: 'created',
      phase: 'origin',
      is_at_risk: false,
      booking_date: null,
      empty_pickup_date: null,
      container_loading_date: null,
      gate_in_date: null,
      etd: null,
      atd: null,
      eta: null,
      ata: null,
      customs_clearance_date: null,
      actual_delivery_date: null,
      empty_return_date: null,
      shipment_number: DEFAULT_HBL,
      container_number: null,
    });

    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'EXISTING-001', etd: '2026-06-01' })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as { success: true; rows: Array<{ status: string; shipmentId: string; changes: unknown[] }> };

    expect(parseResult.rows[0]!.status).toBe('update'); // renamed label per D-10

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows
        .filter((r) => r.status === 'update')
        .map((r) => ({
          status: 'update' as const,
          shipmentId: r.shipmentId,
          poNumber: 'EXISTING-001',
          purchaseOrderId: null,
          orderPlacementDate: null,
          changes: r.changes,
        })),
    } as never);

    const updated = db.shipments.find((s) => s.id === existingId);
    expect(updated?.etd).toBe('2026-06-01');
    // No second shipment with EXISTING-001
    expect(
      db.shipments.filter((s) => s.account_id === ACCOUNT_A && s.po_number === 'EXISTING-001'),
    ).toHaveLength(1);
  });

  // ============================================================
  // AC-03 (ST-019) — duplicate HBL (legacy data) is rejected.
  // After HBL-keyed matching, >1 shipment sharing an HBL only happens for
  // legacy duplicate data created before HBL grouping; it surfaces as an error.
  // ============================================================
  it('AC-03: rejects rows whose HBL matches multiple legacy-duplicate shipments', async () => {
    const seedShipment = (id: string) => {
      db.shipments.push({
        id,
        account_id: ACCOUNT_A,
        po_number: 'DUP-001',
        order_placement_date: '2026-01-01',
        status: 'created',
        phase: 'origin',
        is_at_risk: false,
        booking_date: null,
        empty_pickup_date: null,
        container_loading_date: null,
        gate_in_date: null,
        etd: null,
        atd: null,
        eta: null,
        ata: null,
        customs_clearance_date: null,
        actual_delivery_date: null,
        empty_return_date: null,
        shipment_number: DEFAULT_HBL,
        container_number: null,
      });
    };
    seedShipment('00000000-0000-0000-0000-bbbbbbbbbbb1');
    seedShipment('00000000-0000-0000-0000-bbbbbbbbbbb2');

    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'DUP-001', etd: '2026-06-01' })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as { success: true; rows: Array<{ status: string; errorReason?: string }> };

    expect(parseResult.rows[0]!.status).toBe('error');
    expect(parseResult.rows[0]!.errorReason).toContain('Duplicate shipments');
    expect(parseResult.rows[0]!.errorReason).toContain('2 shipments share HBL');

    // No mutation on either seeded shipment.
    expect(db.shipments.every((s) => s.etd === null)).toBe(true);
  });

  // ============================================================
  // AC-04 — Fallback A: booking_date wins.
  // ============================================================
  it('AC-04: order_placement_date falls back to booking_date', async () => {
    // Phase 44 / POOPT-PARSE-03: a row whose PO is not in purchase_orders is
    // now reclassified as 'unmatched' instead of staying 'create'. Seed the
    // matching PO so this test keeps exercising the create+fallback path.
    db.purchase_orders.push({
      id: '00000000-0000-0000-0000-eeeeeeeeee04',
      account_id: ACCOUNT_A,
      po_number: 'FALLBACK-A',
    });
    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'FALLBACK-A', booking_date: '2026-05-01', etd: '2026-05-10' })}`;

    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as { success: true; rows: Array<{ status: string }> };

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows.filter((r) => r.status === 'create'),
    } as never);

    const newShipment = db.shipments.find((s) => s.po_number === 'FALLBACK-A');
    expect(newShipment).toBeDefined();
    expect(newShipment!.order_placement_date).toBe('2026-05-01');
  });

  // ============================================================
  // AC-05 — Fallback B: etd when no booking_date.
  // ============================================================
  it('AC-05: order_placement_date falls back to etd when booking_date absent', async () => {
    db.purchase_orders.push({
      id: '00000000-0000-0000-0000-eeeeeeeeee05',
      account_id: ACCOUNT_A,
      po_number: 'FALLBACK-B',
    });
    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'FALLBACK-B', etd: '2026-05-10' })}`;

    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as { success: true; rows: Array<{ status: string }> };

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows.filter((r) => r.status === 'create'),
    } as never);

    const newShipment = db.shipments.find((s) => s.po_number === 'FALLBACK-B');
    expect(newShipment).toBeDefined();
    expect(newShipment!.order_placement_date).toBe('2026-05-10');
  });

  // ============================================================
  // AC-06 — Fallback C: today when neither booking_date nor etd present.
  // ============================================================
  it('AC-06: order_placement_date falls back to today when both absent', async () => {
    db.purchase_orders.push({
      id: '00000000-0000-0000-0000-eeeeeeeeee06',
      account_id: ACCOUNT_A,
      po_number: 'FALLBACK-C',
    });
    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'FALLBACK-C' })}`;

    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as { success: true; rows: Array<{ status: string }> };

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows.filter((r) => r.status === 'create'),
    } as never);

    const newShipment = db.shipments.find((s) => s.po_number === 'FALLBACK-C');
    expect(newShipment).toBeDefined();
    expect(newShipment!.order_placement_date).toBe(todayIso());
  });

  // ============================================================
  // AC-07 — Eager link present when matching PO exists in same account.
  // ============================================================
  it('AC-07: creates eager po_shipment_links row when matching PO exists', async () => {
    const poId = '00000000-0000-0000-0000-cccccccccccc';
    db.purchase_orders.push({ id: poId, account_id: ACCOUNT_A, po_number: 'LINKED-1' });

    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'LINKED-1' })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as {
      success: true;
      rows: Array<{ status: string; purchaseOrderId: string | null; orderPlacementDate: string | null; createFields: Record<string, string | null> }>;
    };

    expect(parseResult.rows[0]!.purchaseOrderId).toBe(poId);

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows
        .filter((r) => r.status === 'create')
        .map((r) => ({
          status: 'create' as const,
          shipmentId: null,
          poNumber: 'LINKED-1',
          purchaseOrderId: r.purchaseOrderId,
          orderPlacementDate: r.orderPlacementDate,
          changes: [],
          createFields: r.createFields,
        })),
    } as never);

    expect(db.po_shipment_links).toHaveLength(1);
    expect(db.po_shipment_links[0]).toMatchObject({
      account_id: ACCOUNT_A,
      purchase_order_id: poId,
      // shipment_id is the assigned id from createShipment mock — verify it's the new one.
    });
    const newShipment = db.shipments.find((s) => s.po_number === 'LINKED-1');
    expect(newShipment).toBeDefined();
    expect(db.po_shipment_links[0]!.shipment_id).toBe(newShipment!.id);
  });

  // ============================================================
  // AC-08 — Eager link absent when no matching PO.
  // ============================================================
  it('AC-08: creates no po_shipment_links row when no matching PO exists', async () => {
    // Phase 44 / POOPT-PARSE-03: an unknown PO is now reclassified 'unmatched'
    // (quarantined — confirm step ignores it). To preserve AC-08's intent —
    // "shipment created, no eager link" — seed the matching PO but keep no
    // po_shipment_link pre-existing; the eager-resolve path will create the
    // link only if a matching PO exists in the same account. To test the
    // "no link" branch we use a different PO that doesn't match the row
    // exactly — but in the new contract that path is now `'unmatched'`.
    // So this test now asserts the new contract: no shipment created and no
    // links created when the PO is unknown.
    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'ORPHAN-1' })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'test.csv',
    })) as {
      success: true;
      rows: Array<{ status: string; purchaseOrderId: string | null; orderPlacementDate: string | null; createFields: Record<string, string | null> }>;
    };

    // New contract: row with unknown PO is reclassified 'unmatched', not 'create'.
    expect(parseResult.rows[0]!.status).toBe('unmatched');
    expect(parseResult.rows[0]!.purchaseOrderId).toBeNull();

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows
        .filter((r) => r.status === 'create')
        .map((r) => ({
          status: 'create' as const,
          shipmentId: null,
          poNumber: 'ORPHAN-1',
          purchaseOrderId: r.purchaseOrderId,
          orderPlacementDate: r.orderPlacementDate,
          changes: [],
          createFields: r.createFields,
        })),
    } as never);

    // Unmatched rows are quarantined: no shipment, no link.
    expect(db.shipments.filter((s) => s.po_number === 'ORPHAN-1')).toHaveLength(0);
    expect(db.po_shipment_links).toHaveLength(0);
  });

  // ============================================================
  // AC-12 — Cross-tenant block on the eager-resolve path.
  //
  // Fixture (single source of truth):
  //   - Account A: ZERO shipments + ZERO POs matching 'CROSS-X'.
  //   - Account B: PO P_B with po_number = 'CROSS-X'.
  //
  // Act: Upload CSV in account A with one row PO Number = 'CROSS-X', confirm.
  //
  // Assert:
  //   - A new shipment exists in account A (proves the create branch was
  //     exercised — the row hit the create path).
  //   - ZERO po_shipment_links rows reference P_B.id (account B's PO).
  //   - ZERO po_shipment_links rows reference the new shipment at all.
  // ============================================================
  it('AC-12: cross-tenant block (eager path) — PO in account B does NOT link to shipment in account A', async () => {
    const pbId = '00000000-0000-0000-0000-dddddddddddd';
    db.purchase_orders.push({ id: pbId, account_id: ACCOUNT_B, po_number: 'CROSS-X' });

    const csv = `${TEMPLATE_HEADER}\n${dataRow({ po_number: 'CROSS-X' })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'cross.csv',
    })) as {
      success: true;
      rows: Array<{ status: string; purchaseOrderId: string | null; orderPlacementDate: string | null; createFields: Record<string, string | null> }>;
    };

    // Phase 44 / POOPT-PARSE-03: cross-tenant PO is invisible to account A's
    // batched lookup — row is now reclassified 'unmatched' (not 'create').
    expect(parseResult.rows[0]!.status).toBe('unmatched');
    expect(parseResult.rows[0]!.purchaseOrderId).toBeNull();

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows
        .filter((r) => r.status === 'create')
        .map((r) => ({
          status: 'create' as const,
          shipmentId: null,
          poNumber: 'CROSS-X',
          purchaseOrderId: r.purchaseOrderId,
          orderPlacementDate: r.orderPlacementDate,
          changes: [],
          createFields: r.createFields,
        })),
    } as never);

    // 3a. Unmatched rows are quarantined: no shipment created in account A.
    const newInA = db.shipments.filter((s) => s.account_id === ACCOUNT_A && s.po_number === 'CROSS-X');
    expect(newInA).toHaveLength(0);

    // 3b. ZERO po_shipment_links reference P_B.id (cross-tenant block holds).
    expect(db.po_shipment_links.filter((l) => l.purchase_order_id === pbId)).toHaveLength(0);

    // 3c. ZERO po_shipment_links overall (no shipment, so no link target).
    expect(
      db.po_shipment_links.filter((l) => true),
    ).toHaveLength(0);
  });

  // ============================================================
  // ST-019 — HBL grouping: multiple rows with the same HBL collapse into ONE
  // shipment, and each row's container is written to shipment_containers.
  // ============================================================
  it('ST-019: groups same-HBL rows into one shipment with many containers', async () => {
    db.purchase_orders.push({
      id: '00000000-0000-0000-0000-0000000000a1',
      account_id: ACCOUNT_A,
      po_number: 'GRP-PO',
    });
    const hbl = 'HBL-GRP-1';
    const csv = [
      TEMPLATE_HEADER,
      dataRow({ po_number: 'GRP-PO', shipment_number: hbl, container_number: 'CONT-1' }),
      dataRow({ po_number: 'GRP-PO', shipment_number: hbl, container_number: 'CONT-2' }),
      dataRow({ po_number: 'GRP-PO', shipment_number: hbl, container_number: 'CONT-3' }),
    ].join('\n');

    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'group.csv',
    })) as { success: true; rows: Array<{ status: string }> };

    // All three rows parse as 'create' (HBL not yet in the DB).
    expect(parseResult.rows).toHaveLength(3);
    expect(parseResult.rows.every((r) => r.status === 'create')).toBe(true);

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows,
    } as never);

    // Exactly ONE shipment for the HBL — not three duplicates.
    const ships = db.shipments.filter((s) => s.shipment_number === hbl);
    expect(ships).toHaveLength(1);

    // All three containers attached to that single shipment.
    const containers = db.shipment_containers.filter((c) => c.shipment_id === ships[0]!.id);
    expect(containers.map((c) => c.container_number).sort()).toEqual([
      'CONT-1',
      'CONT-2',
      'CONT-3',
    ]);
  });

  // ============================================================
  // ST-019 — M:N: the same HBL carrying different POs links ALL of those POs
  // to the one shipment.
  // ============================================================
  it('ST-019: links every distinct PO of a grouped HBL to the one shipment', async () => {
    const poAId = '00000000-0000-0000-0000-0000000000b1';
    const poBId = '00000000-0000-0000-0000-0000000000b2';
    db.purchase_orders.push({ id: poAId, account_id: ACCOUNT_A, po_number: 'PO-AAA' });
    db.purchase_orders.push({ id: poBId, account_id: ACCOUNT_A, po_number: 'PO-BBB' });

    const hbl = 'HBL-MN-1';
    const csv = [
      TEMPLATE_HEADER,
      dataRow({ po_number: 'PO-AAA', shipment_number: hbl, container_number: 'C1' }),
      dataRow({ po_number: 'PO-BBB', shipment_number: hbl, container_number: 'C2' }),
    ].join('\n');

    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'mn.csv',
    })) as { success: true; rows: Array<{ status: string }> };

    await confirmTemplateImport({
      accountId: ACCOUNT_A,
      rows: parseResult.rows,
    } as never);

    const ships = db.shipments.filter((s) => s.shipment_number === hbl);
    expect(ships).toHaveLength(1);

    const links = db.po_shipment_links.filter((l) => l.shipment_id === ships[0]!.id);
    expect(links.map((l) => l.purchase_order_id).sort()).toEqual([poAId, poBId].sort());
  });

  // ============================================================
  // Assigned To — set vendor_relationship_id from a PO that an LSP has ACCEPTED.
  // ============================================================
  it('Assigned To: sets vendor_relationship_id from a PO with an accepted LSP assignment', async () => {
    const poId = '00000000-0000-0000-0000-0000000000c1';
    const VR = '00000000-0000-0000-0000-0000000000d1';
    db.purchase_orders.push({ id: poId, account_id: ACCOUNT_A, po_number: 'ASSIGN-PO' });
    db.po_lsp_assignments.push({
      purchase_order_id: poId,
      vendor_relationship_id: VR,
      status: 'accepted',
    });

    const csv = `${TEMPLATE_HEADER}\n${dataRow({
      po_number: 'ASSIGN-PO',
      shipment_number: 'HBL-AS-1',
      container_number: 'C1',
    })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'assign.csv',
    })) as { success: true; rows: Array<{ status: string }> };
    await confirmTemplateImport({ accountId: ACCOUNT_A, rows: parseResult.rows } as never);

    const ship = db.shipments.find((s) => s.shipment_number === 'HBL-AS-1');
    expect(ship?.vendor_relationship_id).toBe(VR);
  });

  // ============================================================
  // Assigned To — pending/declined assignments do NOT assign (stays Unassigned).
  // ============================================================
  it('Assigned To: leaves Unassigned when the PO assignment is pending or declined', async () => {
    const poId = '00000000-0000-0000-0000-0000000000c2';
    const VR = '00000000-0000-0000-0000-0000000000d2';
    db.purchase_orders.push({ id: poId, account_id: ACCOUNT_A, po_number: 'PENDING-PO' });
    db.po_lsp_assignments.push({
      purchase_order_id: poId,
      vendor_relationship_id: VR,
      status: 'pending',
    });
    db.po_lsp_assignments.push({
      purchase_order_id: poId,
      vendor_relationship_id: VR,
      status: 'declined',
    });

    const csv = `${TEMPLATE_HEADER}\n${dataRow({
      po_number: 'PENDING-PO',
      shipment_number: 'HBL-AS-2',
      container_number: 'C2',
    })}`;
    const parseResult = (await parseUploadTemplate({
      accountId: ACCOUNT_A,
      fileContent: csv,
      fileName: 'pending.csv',
    })) as { success: true; rows: Array<{ status: string }> };
    await confirmTemplateImport({ accountId: ACCOUNT_A, rows: parseResult.rows } as never);

    const ship = db.shipments.find((s) => s.shipment_number === 'HBL-AS-2');
    expect(ship?.vendor_relationship_id ?? null).toBeNull();
  });
});
