import 'server-only';

import { notFound } from 'next/navigation';

import { loadTeamWorkspace } from './team-account-workspace.loader';

/** The account types a page under /home/[account] can be limited to (accounts.account_type). */
export type PageAccountType = 'lsp' | 'shipper';

/**
 * TRZ-530 / TRZ-531: a page that belongs to one kind of account refuses every other kind on the server.
 *
 * The menu hides the LSP pages from a shipper account and the shipper pages from an LSP account, but the address still
 * works if typed in. Calling this at the top of the page answers 404 (as `shipments/unmatched-pos` already did) for an
 * account of another type, or one with no type, before the page loads anything. The workspace it returns is the same
 * cached load the layout makes, so the check costs no extra query.
 *
 * Which pages call it, and with which type, is listed in `__tests__/page-account-types.test.ts`, which fails for a page
 * that is not listed or does not call it.
 */
export async function requireAccountType(accountSlug: string, accountType: PageAccountType) {
  const workspace = await loadTeamWorkspace(accountSlug);

  if (workspace.account.account_type !== accountType) {
    notFound();
  }

  return workspace;
}
