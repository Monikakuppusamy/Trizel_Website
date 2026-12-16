/**
 * TRZ-032 · the received customer invitations the screen gets carry no invitation token.
 *
 * get_received_customer_invitations returns the token with each row; it is a credential the screen
 * never needs (accepting goes by invitation id), so the action drops it.
 */
import { describe, expect, it, vi } from 'vitest';

import { getReceivedCustomerInvitationsAction } from '../received-customer-invitation-actions';

vi.mock('server-only', () => ({}));

const SECRET_TOKEN = 'secret-invite-token-0004';

vi.mock('@kit/next/actions', () => ({
  enhanceAction:
    (fn: (data: unknown, user: unknown) => unknown) => async (data: unknown) =>
      fn(data, { id: 'user-1' }),
}));

vi.mock('@kit/shared/logger', () => ({
  getLogger: async () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async () => ({
      data: [
        {
          id: 'inv-1',
          lsp_name: 'Operator',
          customer_email: 'customer@example.com',
          invitation_token: SECRET_TOKEN,
        },
      ],
      error: null,
    }),
  }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

describe('getReceivedCustomerInvitationsAction', () => {
  it('drops the invitation token from the rows it returns', async () => {
    const result = await getReceivedCustomerInvitationsAction({
      accountId: '11111111-1111-1111-1111-111111111111',
    } as never);

    expect(result).toMatchObject({
      success: true,
      data: [{ id: 'inv-1', lsp_name: 'Operator' }],
    });
    expect(JSON.stringify(result)).not.toContain(SECRET_TOKEN);
  });
});
