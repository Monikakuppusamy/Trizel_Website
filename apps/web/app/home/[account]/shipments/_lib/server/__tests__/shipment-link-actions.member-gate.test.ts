import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TRZ-314 · assignShipmentCounterpartyAction checks that the caller holds a role on the acting account
 * (data.accountId) before anything else, as getLinkableCounterpartiesAction does.
 *
 * data.accountId comes from the request. It decides which vendor relationship counts as valid for the
 * shipment and which account is notified, so a caller must not be able to act as an account they are
 * not on. A refused caller reaches no shipment read, no update and no service-role client. It is a
 * unit test over the action's control flow; what the database enforces is pgTAP's job.
 */

type Result = { data: unknown; error: unknown };

function handle(result: Result, calls: string[], label: string) {
  const o: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'in', 'order', 'limit', 'insert', 'update']) {
    o[m] = vi.fn(() => {
      calls.push(`${label}.${m}`);
      return o;
    });
  }
  o.single = vi.fn(async () => result);
  o.maybeSingle = vi.fn(async () => result);
  o.then = (resolve: (v: Result) => unknown) => Promise.resolve(result).then(resolve);
  return o;
}

const CALLER = 'user-1';
const ACTING = '11111111-1111-4111-8111-111111111111';
const LSP = '22222222-2222-4222-8222-222222222222';
const SHIPMENT = '33333333-3333-4333-8333-333333333333';
const RELATIONSHIP = '44444444-4444-4444-8444-444444444444';

let trace: string[];
let isMember: boolean;
let sessionRpc: ReturnType<typeof vi.fn>;
let adminFrom: ReturnType<typeof vi.fn>;
let getShipmentAssignmentOptions: ReturnType<typeof vi.fn>;
let getCounterparties: ReturnType<typeof vi.fn>;

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: vi.fn(async () => ({ data: { id: CALLER }, redirectTo: '/auth/sign-in' })),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: vi.fn(() => ({
    rpc: sessionRpc,
    from: vi.fn((table: string) => {
      trace.push(`session:${table}`);
      const rows: Record<string, Result> = {
        shipments: { data: { id: SHIPMENT, account_id: ACTING, vendor_relationship_id: null }, error: null },
        vendor_relationships: {
          data: { id: RELATIONSHIP, shipper_account_id: ACTING, vendor_account_id: LSP },
          error: null,
        },
      };
      return handle(rows[table] ?? { data: null, error: null }, trace, `session:${table}`);
    }),
  })),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: vi.fn(() => ({ from: adminFrom })),
}));

vi.mock('../shipment-scope', () => ({
  getShipmentAssignmentOptions: (...args: unknown[]) => getShipmentAssignmentOptions(...args),
  getCounterparties: (...args: unknown[]) => getCounterparties(...args),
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

beforeEach(() => {
  vi.clearAllMocks();
  trace = [];
  isMember = true;
  sessionRpc = vi.fn((name: string) => {
    trace.push(`rpc:${name}`);
    const data = name === 'has_role_on_account' ? isMember : name === 'is_shipment_manageable' ? true : null;
    return handle({ data, error: null }, trace, `rpc:${name}`);
  });
  adminFrom = vi.fn((table: string) => {
    trace.push(`ADMIN:${table}`);
    return handle({ data: null, error: null }, trace, `ADMIN:${table}`);
  });
  getShipmentAssignmentOptions = vi.fn(async () => {
    trace.push('ADMIN:assignment-options');
    return { relationshipIds: [RELATIONSHIP], acceptedRelationshipId: null, hasMatchedPo: true };
  });
  getCounterparties = vi.fn(async () => {
    trace.push('ADMIN:counterparties');
    return [{ relationshipId: RELATIONSHIP, counterpartyAccountId: LSP, counterpartyName: 'An LSP' }];
  });
});

async function assign() {
  const { assignShipmentCounterpartyAction } = await import('../shipment-link-actions');
  return assignShipmentCounterpartyAction({
    accountId: ACTING,
    shipmentId: SHIPMENT,
    vendorRelationshipId: RELATIONSHIP,
  });
}

describe('assignShipmentCounterpartyAction · the acting-account check', () => {
  it('checks the acting account named in the request, first', async () => {
    await assign();

    expect(sessionRpc).toHaveBeenCalledWith('has_role_on_account', { account_id: ACTING });
    expect(trace[0]).toBe('rpc:has_role_on_account');
  });

  it('refuses a caller with no role on the acting account: no read, no update, no service-role client', async () => {
    isMember = false;

    const result = await assign();

    expect(result).toEqual({ success: false, error: 'Not authorized.' });
    expect(trace).toEqual(['rpc:has_role_on_account']);
    expect(adminFrom).not.toHaveBeenCalled();
    expect(getShipmentAssignmentOptions).not.toHaveBeenCalled();
    expect(getCounterparties).not.toHaveBeenCalled();
  });

  it('lets a member link the shipment and notify the counterparty', async () => {
    const result = await assign();

    expect(result).toEqual({ success: true });
    expect(trace).toContain('session:shipments.update');
    expect(adminFrom).toHaveBeenCalledWith('notifications');
  });
});
