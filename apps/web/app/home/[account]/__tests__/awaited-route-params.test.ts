/**
 * TRZ-358 · the customer page and the my-rate-cards layout read the route parameters by awaiting them.
 *
 * In Next.js 16 a page's and a layout's `params` is a Promise. Both files destructured it directly, so the account slug
 * and the customer id were `undefined`: the page loaded no customer and the layout redirected to /home/undefined/rate-cards.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CustomerDetailsPage from '../customers/[id]/page';
import MyRateCardsLayout from '../my-rate-cards/layout';

const { calls } = vi.hoisted(() => ({ calls: { workspace: [] as unknown[], customer: [] as unknown[][], redirect: [] as unknown[] } }));

vi.mock('~/lib/i18n/with-i18n', () => ({ withI18n: (component: unknown) => component }));
vi.mock('../_lib/server/team-account-workspace.loader', () => ({
  // customers/[id] is an LSP page (TRZ-530), so the account here is an LSP's
  loadTeamWorkspace: async (slug: string) => { calls.workspace.push(slug); return { account: { id: 'acct-1', slug, account_type: 'lsp' } }; },
}));
vi.mock('../customers/_lib/server/get-customer-details', () => ({
  getCustomerDetails: async (...args: unknown[]) => { calls.customer.push(args); return { id: args[1], customer_name: 'Gw Customer' }; },
}));
vi.mock('../customers/[id]/_components/customer-details-view', () => ({ CustomerDetailsView: () => null }));
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NEXT_NOT_FOUND'); },
  redirect: (url: string) => { calls.redirect.push(url); throw new Error('NEXT_REDIRECT'); },
}));

beforeEach(() => {
  calls.workspace.length = 0;
  calls.customer.length = 0;
  calls.redirect.length = 0;
});

describe('pages and layouts read the awaited route parameters', () => {
  it('customers/[id] loads that customer in that account', async () => {
    const page = CustomerDetailsPage as unknown as (props: { params: Promise<{ account: string; id: string }> }) => Promise<unknown>;

    await page({ params: Promise.resolve({ account: 'acme', id: 'cust-358' }) });

    expect(calls.workspace).toEqual(['acme']);
    expect(calls.customer).toEqual([['acct-1', 'cust-358']]);
  });

  it('my-rate-cards redirects to that account\'s rate cards', async () => {
    const layout = MyRateCardsLayout as unknown as (props: { children: null; params: Promise<{ account: string }> }) => Promise<unknown>;

    await expect(Promise.resolve().then(() => layout({ children: null, params: Promise.resolve({ account: 'acme' }) }))).rejects.toThrow('NEXT_REDIRECT');
    expect(calls.redirect).toEqual(['/home/acme/rate-cards']);
  });
});
