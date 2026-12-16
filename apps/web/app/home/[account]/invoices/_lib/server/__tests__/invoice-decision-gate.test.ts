import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Invoice decisions need invoices.approve: the server action refuses a viewer before it writes anything.
 *
 * A unit test over the action's control flow, with the Supabase client recorded. That the database refuses the same
 * changes is pgTAP's job (apps/web/supabase/tests/database/invoice-decision-permissions.test.sql).
 */

type Result = { data: unknown; error: unknown };

let canApprove: boolean;
let canProcess: boolean;
let currentStatus: string;
let writes: string[];

function query(table: string) {
  const q: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'order', 'limit']) q[m] = vi.fn(() => q);
  q.update = vi.fn(() => {
    writes.push(`update:${table}`);
    return q;
  });
  q.insert = vi.fn(async () => {
    writes.push(`insert:${table}`);
    return { data: null, error: null };
  });
  q.single = vi.fn(async (): Promise<Result> =>
    table === 'invoices' ? { data: { status: currentStatus, id: 'inv-1' }, error: null } : { data: null, error: null },
  );
  q.maybeSingle = q.single;
  return q;
}

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    from: (table: string) => query(table),
    rpc: async (name: string) => {
      if (name === 'can_approve_invoices') return { data: canApprove, error: null };
      if (name === 'has_permission') return { data: canProcess, error: null };
      return { data: null, error: null };
    },
    auth: { getUser: async () => ({ data: { user: { id: 'user-1' } } }) },
  }),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('server-only', () => ({}));

// The approval rules (validated first, no open discrepancies) are not what this file tests: they always pass here.
vi.mock('../check-invoice-status', () => ({
  checkInvoiceStatus: async () => ({
    canValidate: true,
    canApprove: true,
    reasons: [],
    openTaskCount: 0,
    unresolvedDiscrepancies: 0,
    canOverrideTaskBlock: false,
  }),
}));

async function setStatus(to: 'approved' | 'disputed' | 'paid' | 'processing' | 'validated') {
  const { updateInvoiceStatus } = await import('../update-status-action');
  return updateInvoiceStatus('inv-1', 'acc-1', to);
}

beforeEach(() => {
  canApprove = false;
  canProcess = false;
  currentStatus = 'validated';
  writes = [];
});

describe('updateInvoiceStatus · invoice decisions need invoices.approve', () => {
  it.each(['approved', 'disputed', 'paid'] as const)('DG-01: a viewer is refused %s, and nothing is written', async (to) => {
    currentStatus = to === 'paid' ? 'approved' : 'validated';

    await expect(setStatus(to)).rejects.toThrow(/do not have permission/);
    expect(writes).toEqual([]);
  });

  it('DG-02: a viewer cannot undo an approval', async () => {
    currentStatus = 'approved';

    await expect(setStatus('validated')).rejects.toThrow(/do not have permission/);
    expect(writes).toEqual([]);
  });

  it('DG-03: a viewer cannot reopen a dispute; invoices.process can', async () => {
    currentStatus = 'disputed';

    await expect(setStatus('processing')).rejects.toThrow(/reopen a disputed invoice/);
    expect(writes).toEqual([]);

    canProcess = true;
    await expect(setStatus('processing')).resolves.toBeDefined();
    expect(writes).toContain('update:invoices');
  });

  it.each(['approved', 'disputed'] as const)('DG-04: an approver may set %s', async (to) => {
    canApprove = true;

    await expect(setStatus(to)).resolves.toBeDefined();
    expect(writes).toContain('update:invoices');
  });

  it('DG-05: a change that is not a decision needs no invoices.approve', async () => {
    currentStatus = 'received';

    await expect(setStatus('processing')).resolves.toBeDefined();
    expect(writes).toContain('update:invoices');
  });
});
