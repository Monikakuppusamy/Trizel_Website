/**
 * #428. A customer who also owns a shipper (or any team) account saw "Error: Customer account not
 * found" on the LSP customer dashboard. The lookup filtered `accounts` by `primary_owner_user_id`
 * only, which matches the personal account AND every team account the user owns, and `.single()`
 * refuses more than one row.
 *
 * The stub below answers the way PostgREST does: it applies the `.eq()` filters to an in-memory
 * table, `.single()` errors unless exactly one row matches, `.maybeSingle()` errors on more than one.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { loadCustomerPersonalAccount } from '../load-customer-personal-account';

type Row = {
  id: string;
  name: string;
  primary_owner_user_id: string;
  is_personal_account: boolean;
  account_type: string | null;
};

const USER = '11111111-1111-4111-8111-111111111111';

const PERSONAL: Row = {
  id: USER,
  name: 'Priya (personal)',
  primary_owner_user_id: USER,
  is_personal_account: true,
  account_type: null,
};

const SHIPPER_A: Row = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Priya Exports',
  primary_owner_user_id: USER,
  is_personal_account: false,
  account_type: 'shipper',
};

const SHIPPER_B: Row = {
  id: '33333333-3333-4333-8333-333333333333',
  name: 'Priya Imports',
  primary_owner_user_id: USER,
  is_personal_account: false,
  account_type: 'shipper',
};

const OTHER_PERSONAL: Row = {
  id: '44444444-4444-4444-8444-444444444444',
  name: 'Someone else',
  primary_owner_user_id: '44444444-4444-4444-8444-444444444444',
  is_personal_account: true,
  account_type: null,
};

function clientOver(rows: Row[], failWith?: { message: string }) {
  const filters: [keyof Row, unknown][] = [];
  const pick = () => rows.filter((r) => filters.every(([k, v]) => r[k] === v));

  const builder = {
    select: () => builder,
    eq: (column: keyof Row, value: unknown) => {
      filters.push([column, value]);
      return builder;
    },
    single: async () => {
      if (failWith) return { data: null, error: failWith };
      const hit = pick();
      return hit.length === 1
        ? { data: hit[0], error: null }
        : { data: null, error: { code: 'PGRST116', message: `${hit.length} rows` } };
    },
    maybeSingle: async () => {
      if (failWith) return { data: null, error: failWith };
      const hit = pick();
      if (hit.length > 1) return { data: null, error: { code: 'PGRST116', message: `${hit.length} rows` } };
      return { data: hit[0] ?? null, error: null };
    },
  };

  return { from: () => builder } as unknown as Parameters<typeof loadCustomerPersonalAccount>[0];
}

describe('loadCustomerPersonalAccount (#428)', () => {
  it('finds the personal account of a customer who owns nothing else', async () => {
    const account = await loadCustomerPersonalAccount(clientOver([PERSONAL, OTHER_PERSONAL]), USER);
    expect(account?.id).toBe(USER);
  });

  it('finds the personal account of a customer who also owns two shipper accounts', async () => {
    const account = await loadCustomerPersonalAccount(
      clientOver([PERSONAL, SHIPPER_A, SHIPPER_B, OTHER_PERSONAL]),
      USER,
    );
    expect(account?.id).toBe(USER);
    expect(account?.name).toBe('Priya (personal)');
  });

  it('never returns a team account, even when the personal account is not readable', async () => {
    const account = await loadCustomerPersonalAccount(clientOver([SHIPPER_A]), USER);
    expect(account).toBeNull();
  });

  it('returns null when the query fails, so the page shows its message instead of crashing', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const account = await loadCustomerPersonalAccount(clientOver([PERSONAL], { message: 'boom' }), USER);
    expect(account).toBeNull();
  });
});
