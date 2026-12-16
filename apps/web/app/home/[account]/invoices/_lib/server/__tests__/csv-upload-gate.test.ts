/**
 * TRZ-314 · the CSV invoice upload writes invoices with the service-role client, so it asks for invoices.process on the
 * account first (the permission the normal invoice upload asks for), and a refusal reaches no service-role client.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  allowed: true,
  asked: [] as Array<[string, string]>,
  adminClients: 0,
}));

vi.mock('@kit/next/actions', () => ({
  enhanceAction:
    (fn: (data: unknown, user: unknown) => unknown) => async (data: unknown) =>
      fn(data, { id: 'user-1' }),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('~/lib/server/assert-access', () => ({
  assertAccountPermission: async (accountId: string, permission: string) => {
    state.asked.push([accountId, permission]);
    if (!state.allowed) throw new Error('You do not have permission to do this on this account');
    return { id: 'user-1' };
  },
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => {
    state.adminClients += 1;
    // Any use past this point is out of scope for this test: fail loudly rather than pretend to write.
    return new Proxy({}, { get: () => { throw new Error('service-role client used'); } });
  },
}));

import { uploadInvoicesCsvAction } from '../csv-upload-actions';

const accountId = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  state.allowed = true;
  state.asked = [];
  state.adminClients = 0;
});

describe('uploadInvoicesCsvAction gate', () => {
  it('asks for invoices.process on the account it writes into', async () => {
    state.allowed = false;
    await expect(uploadInvoicesCsvAction({ accountId, invoices: [] })).rejects.toThrow('permission');
    expect(state.asked).toEqual([[accountId, 'invoices.process']]);
  });

  it('reaches no service-role client when the permission is refused', async () => {
    state.allowed = false;
    await expect(uploadInvoicesCsvAction({ accountId, invoices: [] })).rejects.toThrow();
    expect(state.adminClients).toBe(0);
  });
});
