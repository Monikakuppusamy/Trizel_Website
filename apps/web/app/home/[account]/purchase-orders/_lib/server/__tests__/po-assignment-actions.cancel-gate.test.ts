import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TRZ-314 · cancelPoAssignmentAction checks purchase_orders.manage on the shipper account, as
 * assignPoToLspAction does.
 *
 * Row security on po_lsp_assignments lets the LSP side update a row too (to accept or decline) and
 * leaves the status rules to the server action, so the action is where "only the shipper withdraws an
 * assignment" is enforced. These tests prove the check is made with the caller's id, on the account the
 * assignment is filtered by, and that a refused caller reaches no read, no write and no service-role
 * client. It is a unit test over the action's control flow; what the database enforces is pgTAP's job.
 */

type Result = { data: unknown; error: unknown };

function handle(result: Result, calls: string[], label: string) {
  const o: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order', 'limit', 'insert', 'update']) {
    o[m] = vi.fn((...args: unknown[]) => {
      calls.push(`${label}.${m}${m === 'update' || m === 'insert' ? `:${JSON.stringify(args[0])}` : ''}`);
      return o;
    });
  }
  o.single = vi.fn(async () => result);
  o.maybeSingle = vi.fn(async () => result);
  o.then = (resolve: (v: Result) => unknown) => Promise.resolve(result).then(resolve);
  return o;
}

const CALLER = 'user-1';
const SHIPPER = '11111111-1111-4111-8111-111111111111';
const LSP = '22222222-2222-4222-8222-222222222222';
const ASSIGNMENT = '33333333-3333-4333-8333-333333333333';

let trace: string[];
let canManage: boolean;
let sessionRpc: ReturnType<typeof vi.fn>;
let adminFrom: ReturnType<typeof vi.fn>;

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn(async () => ({ data: { id: CALLER }, redirectTo: '/auth/sign-in' })),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: sessionRpc,
    from: vi.fn((table: string) => {
      trace.push(`session:${table}`);
      const rows: Record<string, Result> = {
        po_lsp_assignments: {
          data: { id: ASSIGNMENT, lsp_account_id: LSP, purchase_order_id: 'po-1', status: 'pending', shipment_id: null },
          error: null,
        },
        accounts: { data: { slug: 'lsp' }, error: null },
        purchase_orders: { data: { po_number: 'PO-1' }, error: null },
      };
      return handle(rows[table] ?? { data: null, error: null }, trace, `session:${table}`);
    }),
  })),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => ({ from: adminFrom })),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn(async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() })),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('redirect called: the test user should have been authenticated');
  }),
}));

vi.mock('../po-assignment-settings', () => ({ isPoAutoAcceptEnabled: vi.fn(async () => false) }));

beforeEach(() => {
  vi.clearAllMocks();
  trace = [];
  canManage = true;
  sessionRpc = vi.fn((name: string, args: Record<string, unknown>) => {
    trace.push(`rpc:${name}`);
    void args;
    return handle({ data: name === 'has_permission' ? canManage : null, error: null }, trace, `rpc:${name}`);
  });
  adminFrom = vi.fn((table: string) => {
    trace.push(`ADMIN:${table}`);
    return handle({ data: null, error: null }, trace, `ADMIN:${table}`);
  });
});

async function cancel() {
  const { cancelPoAssignmentAction } = await import('../po-assignment-actions');
  return cancelPoAssignmentAction({ accountId: SHIPPER, assignmentId: ASSIGNMENT });
}

describe('cancelPoAssignmentAction · the purchase_orders.manage check', () => {
  it('checks the caller, on the shipper account the assignment is filtered by, with the database enum value', async () => {
    await cancel();

    expect(sessionRpc).toHaveBeenCalledWith('has_permission', {
      user_id: CALLER,
      account_id: SHIPPER,
      permission_name: 'purchase_orders.manage',
    });
  });

  it('checks before anything is read or written', async () => {
    await cancel();

    expect(trace[0]).toBe('rpc:has_permission');
  });

  it('refuses a caller without the permission: no read, no update, no service-role client', async () => {
    canManage = false;

    const result = await cancel();

    expect(result).toEqual({
      success: false,
      error: 'You do not have permission to cancel purchase order assignments.',
    });
    expect(trace).toEqual(['rpc:has_permission']);
    expect(adminFrom).not.toHaveBeenCalled();
  });

  it('lets a caller with the permission cancel and notify the LSP', async () => {
    const result = await cancel();

    expect(result).toEqual({ success: true });
    expect(trace.some((t) => t.startsWith('session:po_lsp_assignments.update:') && t.includes('"status":"cancelled"'))).toBe(true);
    expect(adminFrom).toHaveBeenCalledWith('notifications');
  });
});
