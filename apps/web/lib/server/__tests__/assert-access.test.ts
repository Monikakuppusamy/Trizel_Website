/**
 * TRZ-314 · the checks a server action makes before it reaches the service-role client refuse an anonymous caller,
 * refuse a caller whose own session says no, and admit one whose session says yes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  signedIn: true,
  rpcAnswer: { data: true as unknown, error: null as unknown },
  row: { data: { id: 'x' } as unknown, error: null as unknown },
  vendor: { data: null as unknown, error: null as unknown },
  calls: [] as string[],
  rpcArgs: null as Record<string, unknown> | null,
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser: async () =>
    state.signedIn ? { data: { id: 'user-1' }, error: null } : { data: null, error: new Error('auth') },
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.calls.push(`rpc:${name}`);
      state.rpcArgs = args;
      return state.rpcAnswer;
    },
    from: (table: string) => {
      state.calls.push(`from:${table}`);
      const chain = {
        select: () => chain,
        eq: () => chain,
        limit: () => chain,
        maybeSingle: async () => (table === 'vendor_relationships' ? state.vendor : state.row),
      };
      return chain;
    },
  }),
}));

import {
  assertAccountAccess,
  assertAccountPermission,
  assertInvoiceAccess,
  assertRateCardAccess,
  assertRateCardUploadAccess,
} from '../assert-access';

beforeEach(() => {
  state.signedIn = true;
  state.rpcAnswer = { data: true, error: null };
  state.row = { data: { id: 'x' }, error: null };
  state.vendor = { data: null, error: null };
  state.calls = [];
});

describe('assertAccountAccess', () => {
  it('admits a signed-in member', async () => {
    await expect(assertAccountAccess('acct-1')).resolves.toMatchObject({ id: 'user-1' });
    expect(state.calls).toEqual(['rpc:has_role_on_account']);
  });

  it('refuses an anonymous caller before asking anything', async () => {
    state.signedIn = false;
    await expect(assertAccountAccess('acct-1')).rejects.toThrow('signed in');
    expect(state.calls).toEqual([]);
  });

  it('refuses a caller with no role on the account, and an error', async () => {
    state.rpcAnswer = { data: false, error: null };
    await expect(assertAccountAccess('acct-1')).rejects.toThrow('access');
    state.rpcAnswer = { data: null, error: { message: 'boom' } };
    await expect(assertAccountAccess('acct-1')).rejects.toThrow('access');
  });

  it('refuses a missing account id', async () => {
    await expect(assertAccountAccess('')).rejects.toThrow('account is required');
  });
});

describe('assertAccountPermission', () => {
  it("asks has_permission of the caller's own session, for the caller, the account and the permission", async () => {
    await expect(assertAccountPermission('acct-1', 'invoices.process')).resolves.toMatchObject({ id: 'user-1' });
    expect(state.calls).toEqual(['rpc:has_permission']);
    expect(state.rpcArgs).toEqual({ user_id: 'user-1', account_id: 'acct-1', permission_name: 'invoices.process' });
  });

  it('refuses without the permission, on an error, an anonymous caller, and a missing account', async () => {
    state.rpcAnswer = { data: false, error: null };
    await expect(assertAccountPermission('acct-1', 'invoices.process')).rejects.toThrow('permission');
    state.rpcAnswer = { data: null, error: { message: 'boom' } };
    await expect(assertAccountPermission('acct-1', 'invoices.process')).rejects.toThrow('permission');
    state.signedIn = false;
    state.calls = [];
    await expect(assertAccountPermission('acct-1', 'invoices.process')).rejects.toThrow('signed in');
    expect(state.calls).toEqual([]);
    await expect(assertAccountPermission('', 'invoices.process')).rejects.toThrow('account is required');
  });
});

describe('assertRateCardUploadAccess', () => {
  it('admits a member of the account without looking further', async () => {
    await expect(assertRateCardUploadAccess('acct-1')).resolves.toMatchObject({ id: 'user-1' });
    expect(state.calls).toEqual(['rpc:has_role_on_account']);
  });

  it('admits a vendor whose own session reads a relationship with the account', async () => {
    state.rpcAnswer = { data: false, error: null };
    state.vendor = { data: { id: 'vr-1' }, error: null };
    await expect(assertRateCardUploadAccess('acct-1')).resolves.toMatchObject({ id: 'user-1' });
    expect(state.calls).toEqual(['rpc:has_role_on_account', 'from:vendor_relationships']);
  });

  it('refuses a caller who is neither a member nor a vendor, or whose read fails', async () => {
    state.rpcAnswer = { data: false, error: null };
    await expect(assertRateCardUploadAccess('acct-1')).rejects.toThrow('cannot upload');
    state.vendor = { data: null, error: { message: 'boom' } };
    await expect(assertRateCardUploadAccess('acct-1')).rejects.toThrow('cannot upload');
  });

  it('refuses an anonymous caller before asking anything, and a missing account id', async () => {
    state.signedIn = false;
    await expect(assertRateCardUploadAccess('acct-1')).rejects.toThrow('signed in');
    expect(state.calls).toEqual([]);
    await expect(assertRateCardUploadAccess('')).rejects.toThrow('account is required');
  });
});

describe.each([
  ['assertInvoiceAccess', () => assertInvoiceAccess('inv-1', 'acct-1'), 'from:invoices', 'Invoice not found'],
  ['assertRateCardAccess', () => assertRateCardAccess('card-1'), 'from:rate_cards', 'Rate card not found'],
] as const)('%s', (_name, run, read, refusal) => {
  it('admits a caller whose own session reads the row', async () => {
    await expect(run()).resolves.toMatchObject({ id: 'user-1' });
    expect(state.calls).toEqual([read]);
  });

  it('refuses an anonymous caller before reading', async () => {
    state.signedIn = false;
    await expect(run()).rejects.toThrow('signed in');
    expect(state.calls).toEqual([]);
  });

  it('refuses when row security hides the row, or the read fails', async () => {
    state.row = { data: null, error: null };
    await expect(run()).rejects.toThrow(refusal);
    state.row = { data: null, error: { message: 'boom' } };
    await expect(run()).rejects.toThrow(refusal);
  });
});
