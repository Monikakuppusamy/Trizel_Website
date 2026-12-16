/**
 * TRZ-314 · createTaskAction checks the invoice and the assignee before anything is written, because the notification
 * it sends is written with the service-role client to the assignee it is given.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({
  invoiceAccess: true,
  members: [] as Array<{ user_id: string; role: string }>,
  // vendor_relationships rows the caller's session can read for the shipper; the mock applies .eq() filters to them.
  vendors: [] as Array<{ id: string; vendor_account_id: string; vendor_status: string }>,
  invoiceVendor: null as string | null,
  inserted: [] as string[],
  notified: 0,
}));

vi.mock('@kit/next/actions', () => ({
  enhanceAction:
    (fn: (data: unknown, user: unknown) => unknown) => async (data: unknown) =>
      fn(data, { id: 'user-1' }),
}));

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

vi.mock('~/lib/server/assert-access', () => ({
  assertInvoiceAccess: async () => {
    if (!state.invoiceAccess) throw new Error('Invoice not found');
    return { id: 'user-1' };
  },
}));

vi.mock('../task-notifications', () => ({
  createTaskAssignmentNotification: async () => {
    state.notified += 1;
    return { success: true };
  },
  createTaskCompletionNotification: async () => ({ success: true }),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async () => ({ data: state.members, error: null }),
    from: (table: string) => {
      const filters: Array<[string, unknown]> = [];
      const chain = {
        select: () => chain,
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          return chain;
        },
        limit: () => chain,
        insert: () => {
          state.inserted.push(table);
          return chain;
        },
        maybeSingle: async () => {
          if (table === 'accounts') return { data: { slug: 'acme' }, error: null };
          if (table === 'invoices') return { data: { vendor_account_id: state.invoiceVendor }, error: null };
          const rows = state.vendors.filter((row) =>
            filters.every(([column, value]) => column === 'shipper_account_id' || row[column as keyof typeof row] === value),
          );
          return { data: rows[0] ?? null, error: null };
        },
        single: async () => ({ data: { id: 'task-1', invoice_number: 'INV-1' }, error: null }),
        then: (resolve: (v: unknown) => unknown) => resolve({ data: null, error: null }),
      };
      return chain;
    },
  }),
}));

import { createTaskAction } from '../task-actions';

const base = {
  invoiceId: '00000000-0000-4000-8000-000000000001',
  accountId: '00000000-0000-4000-8000-000000000002',
  accountSlug: 'acme',
  content: 'Fix the charge code',
  taskCategoryId: '00000000-0000-4000-8000-000000000003',
};
const memberId = '00000000-0000-4000-8000-0000000000aa';
const vendorAccountId = '00000000-0000-4000-8000-0000000000bb';

beforeEach(() => {
  state.invoiceAccess = true;
  state.members = [{ user_id: memberId, role: 'member' }];
  state.vendors = [];
  state.invoiceVendor = null;
  state.inserted = [];
  state.notified = 0;
});

describe('createTaskAction gate', () => {
  it('refuses a caller who cannot read the invoice, before writing anything', async () => {
    state.invoiceAccess = false;
    await expect(createTaskAction({ ...base, assigneeUserId: memberId })).rejects.toThrow('Invoice not found');
    expect(state.inserted).toEqual([]);
    expect(state.notified).toBe(0);
  });

  it('refuses an assignee who is not a member of the account', async () => {
    await expect(
      createTaskAction({ ...base, assigneeUserId: '00000000-0000-4000-8000-0000000000cc' }),
    ).rejects.toThrow('not on this account');
    expect(state.inserted).toEqual([]);
  });

  it('refuses a member in a role the assign list does not offer', async () => {
    state.members = [{ user_id: memberId, role: 'customer' }];
    await expect(createTaskAction({ ...base, assigneeUserId: memberId })).rejects.toThrow('not on this account');
  });

  it('refuses an assignee account that is not a vendor of the account, or not an active one', async () => {
    await expect(createTaskAction({ ...base, assigneeAccountId: vendorAccountId })).rejects.toThrow(
      'not a vendor of this account',
    );
    state.vendors = [{ id: 'vr-1', vendor_account_id: vendorAccountId, vendor_status: 'inactive' }];
    await expect(createTaskAction({ ...base, assigneeAccountId: vendorAccountId })).rejects.toThrow(
      'not a vendor of this account',
    );
    expect(state.inserted).toEqual([]);
  });

  it("refuses another vendor of the account when the invoice has its own vendor", async () => {
    state.vendors = [{ id: 'vr-1', vendor_account_id: vendorAccountId, vendor_status: 'active' }];
    state.invoiceVendor = '00000000-0000-4000-8000-0000000000dd';
    await expect(createTaskAction({ ...base, assigneeAccountId: vendorAccountId })).rejects.toThrow(
      "not this invoice's vendor",
    );
    expect(state.inserted).toEqual([]);
    expect(state.notified).toBe(0);
  });

  it('creates the task and notifies a member, or an active vendor', async () => {
    await expect(createTaskAction({ ...base, assigneeUserId: memberId })).resolves.toMatchObject({ success: true });
    state.vendors = [{ id: 'vr-1', vendor_account_id: vendorAccountId, vendor_status: 'active' }];
    state.invoiceVendor = vendorAccountId;
    await expect(createTaskAction({ ...base, assigneeAccountId: vendorAccountId })).resolves.toMatchObject({
      success: true,
    });
    expect(state.inserted).toContain('invoice_comments');
    expect(state.notified).toBe(2);
  });
});
