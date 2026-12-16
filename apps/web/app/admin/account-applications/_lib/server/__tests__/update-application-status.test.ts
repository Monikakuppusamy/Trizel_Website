/**
 * TRZ-528 review follow-up 4: the guard in the real `updateApplicationStatus`, against a fake query builder.
 *
 * application-review.test.ts mocks this function with a copy of its guard, so those cases would still pass if the
 * real `.in(...)` filter or the zero-rows check were deleted. These tests run the real function and fail if either
 * goes.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const calls = vi.hoisted(() => ({
  table: '' as string,
  update: null as Record<string, unknown> | null,
  eq: [] as Array<[string, unknown]>,
  in: [] as Array<[string, unknown[]]>,
  rowsChanged: 1,
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({
    from: (table: string) => {
      calls.table = table;
      const query = {
        update: (values: Record<string, unknown>) => ((calls.update = values), query),
        eq: (column: string, value: unknown) => (calls.eq.push([column, value]), query),
        in: (column: string, values: unknown[]) => (calls.in.push([column, values]), query),
        select: async () => ({ data: Array.from({ length: calls.rowsChanged }, () => ({ id: 'app-1' })), error: null }),
      };
      return query;
    },
  }),
}));

import { ApplicationNotOpenError, updateApplicationStatus } from '../get-account-applications';

const OPEN = ['submitted', 'documents_pending', 'under_review'] as const;

beforeEach(() => {
  calls.table = '';
  calls.update = null;
  calls.eq = [];
  calls.in = [];
  calls.rowsChanged = 1;
});

describe('updateApplicationStatus · the guarded update (TRZ-528)', () => {
  it('limits the update to an application still open for review, in the same statement', async () => {
    await updateApplicationStatus('shipper', 'app-1', 'approved', 'notes', { onlyFrom: [...OPEN] });

    expect(calls.table).toBe('shipper_account_applications');
    expect(calls.eq).toEqual([['id', 'app-1']]);
    expect(calls.in).toEqual([['application_status', [...OPEN]]]);
  });

  it('uses the LSP table and its status column', async () => {
    await updateApplicationStatus('lsp', 'app-1', 'rejected', undefined, { onlyFrom: [...OPEN] });

    expect(calls.table).toBe('lsp_account_applications');
    expect(calls.in).toEqual([['status', [...OPEN]]]);
    expect(calls.update).toMatchObject({ status: 'rejected' });
  });

  it('throws ApplicationNotOpenError when no row changed: decided already, by someone else or a stale tab', async () => {
    calls.rowsChanged = 0;

    await expect(
      updateApplicationStatus('shipper', 'app-1', 'approved', '', { onlyFrom: [...OPEN] }),
    ).rejects.toBeInstanceOf(ApplicationNotOpenError);
  });

  it('records the reviewer passed in, and the rejection reason only when one is given', async () => {
    await updateApplicationStatus('shipper', 'app-1', 'rejected', 'internal', {
      onlyFrom: [...OPEN],
      rejectionReason: 'Missing licence',
      reviewedBy: 'admin-user',
    });
    expect(calls.update).toMatchObject({
      application_status: 'rejected',
      reviewed_by: 'admin-user',
      review_notes: 'internal',
      rejection_reason: 'Missing licence',
    });

    await updateApplicationStatus('shipper', 'app-1', 'under_review', undefined, {});
    expect(calls.update).not.toHaveProperty('rejection_reason');
    expect(calls.update).toMatchObject({ reviewed_by: null });
  });
});
