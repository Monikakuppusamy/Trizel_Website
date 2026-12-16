import type { Tables } from '@kit/supabase/database';

export function createMockAccount(
  overrides?: Partial<Tables<'accounts'>>,
): Tables<'accounts'> {
  return {
    id: 'test-account-id',
    name: 'Test Account',
    slug: 'test-account',
    email: 'account@example.com',
    is_personal_account: false,
    primary_owner_user_id: 'test-user-id',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: 'test-user-id',
    updated_by: 'test-user-id',
    picture_url: null,
    public_data: {},
    account_type: 'customer',
    ...overrides,
  };
}

export function createMockPersonalAccount(
  userId: string,
  overrides?: Partial<Tables<'accounts'>>,
): Tables<'accounts'> {
  return createMockAccount({
    id: userId,
    name: 'Personal Account',
    slug: null,
    is_personal_account: true,
    primary_owner_user_id: userId,
    ...overrides,
  });
}

export function createMockTeamAccount(
  overrides?: Partial<Tables<'accounts'>>,
): Tables<'accounts'> {
  return createMockAccount({
    name: 'Team Account',
    slug: 'team-account',
    account_type: 'shipper',
    ...overrides,
  });
}

export function createMockLSPAccount(
  overrides?: Partial<Tables<'accounts'>>,
): Tables<'accounts'> {
  return createMockAccount({
    name: 'LSP Account',
    slug: 'lsp-account',
    account_type: 'lsp',
    ...overrides,
  });
}