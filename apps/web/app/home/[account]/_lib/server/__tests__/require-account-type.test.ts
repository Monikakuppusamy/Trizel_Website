import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * requireAccountType (TRZ-530, TRZ-531) answers 404 for an account of another type, or one with no type, and hands
 * back the workspace for the right one.
 */
vi.mock('server-only', () => ({}));

const state = vi.hoisted(() => ({ accountType: null as string | null }));

vi.mock('../team-account-workspace.loader', () => ({
  loadTeamWorkspace: vi.fn(async (slug: string) => ({
    account: { id: `id-${slug}`, slug, account_type: state.accountType },
  })),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

const { requireAccountType } = await import('../require-account-type');

beforeEach(() => {
  state.accountType = null;
});

describe('requireAccountType', () => {
  it('RAT-01: an LSP page opens for an LSP account and returns its workspace', async () => {
    state.accountType = 'lsp';

    await expect(requireAccountType('acme-lsp', 'lsp')).resolves.toMatchObject({
      account: { slug: 'acme-lsp', account_type: 'lsp' },
    });
  });

  it('RAT-02: an LSP page is 404 for a shipper account', async () => {
    state.accountType = 'shipper';

    await expect(requireAccountType('acme-shipper', 'lsp')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('RAT-03: a shipper page is 404 for an LSP account', async () => {
    state.accountType = 'lsp';

    await expect(requireAccountType('acme-lsp', 'shipper')).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('RAT-04: an account with no type opens neither kind of page', async () => {
    await expect(requireAccountType('untyped', 'lsp')).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(requireAccountType('untyped', 'shipper')).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
