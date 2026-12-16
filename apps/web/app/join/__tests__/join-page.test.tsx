/**
 * #433 · /join says when a valid invitation was sent to another address.
 *
 * Signed in as one user and opening an invitation sent to another, the page used to say "Invite not found or
 * expired", which is the wrong reason: the invitation is neither missing nor expired. It now says the invitation is
 * for another address, names the signed-in user, offers to sign out and come back to this invitation, and does not
 * show the invited address. A missing or expired invitation still says "not found or expired", and the invitee
 * still gets the accept screen.
 */
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import JoinTeamAccountPage from '../page';

vi.mock('server-only', () => ({}));

vi.mock('~/lib/i18n/with-i18n', () => ({
  withI18n: <T,>(component: T) => component,
}));

vi.mock('~/lib/i18n/i18n.server', () => ({
  createI18nServerInstance: async () => ({ t: (key: string) => key }),
}));

vi.mock('@kit/ui/trans', () => ({
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) => (
    <>{values ? `${i18nKey} ${JSON.stringify(values)}` : i18nKey}</>
  ),
}));

vi.mock('@kit/auth/shared', () => ({
  AuthLayoutShell: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
}));

vi.mock('~/components/app-logo', () => ({ AppLogo: () => null }));

vi.mock('~/config/auth.config', () => ({
  default: { providers: { magicLink: false, otp: false, password: true } },
}));

vi.mock('@kit/team-accounts/components', () => ({
  AcceptInvitationContainer: () => <div data-test="accept-invitation" />,
  SignOutInvitationButton: ({ nextPath }: { nextPath: string }) => (
    <button data-test="sign-out-invitation" data-next={nextPath} />
  ),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('notFound');
  }),
  redirect: vi.fn((to: string) => {
    throw new Error(`redirect ${to}`);
  }),
}));

const { requireUser, getInvitation } = vi.hoisted(() => ({
  requireUser: vi.fn(),
  getInvitation: vi.fn(),
}));

vi.mock('@kit/supabase/require-user', () => ({
  requireUser,
  MultiFactorAuthError: class MultiFactorAuthError extends Error {},
}));

function queryChain() {
  const o: Record<string, unknown> = {};
  for (const m of ['select', 'eq']) o[m] = () => o;
  o.single = async () => ({ data: null, error: null });
  return o;
}

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async () => ({ data: false, error: null }),
    from: () => queryChain(),
  }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

vi.mock('@kit/team-accounts/api', () => ({
  createTeamAccountsApi: () => ({ getInvitation }),
}));

const TOKEN = 'invite-token-433';
const INVITED = 'invited.customer@example.com';
const SIGNED_IN = 'shipper@trizel.ai';

const invitation = {
  id: 'inv-433',
  email: INVITED,
  account: { id: 'acc-1', name: 'ACME Logistics', slug: 'acme-logistics', picture_url: '' },
};

async function renderJoin() {
  const element = await (
    JoinTeamAccountPage as unknown as (props: {
      searchParams: Promise<Record<string, string>>;
    }) => Promise<React.ReactElement>
  )({ searchParams: Promise.resolve({ invite_token: TOKEN }) });

  return render(element);
}

describe('/join · #433', () => {
  beforeEach(() => {
    requireUser.mockReset();
    getInvitation.mockReset();
  });

  it('says a valid invitation for another address is for another address, not that it is missing', async () => {
    requireUser.mockResolvedValue({ data: { id: 'user-1', email: SIGNED_IN }, error: null });
    getInvitation.mockResolvedValue(invitation);

    const { container } = await renderJoin();
    const text = container.textContent ?? '';

    expect(container.querySelector('[data-test="invite-for-another-address"]')).not.toBeNull();
    expect(text).toContain('teams:inviteForAnotherAddress');
    expect(text).toContain(SIGNED_IN);
    expect(text).not.toContain('teams:inviteNotFoundOrExpired');

    // Holding the link does not make you its owner: the invited address is not shown.
    expect(text).not.toContain(INVITED);

    // Switching account signs out, then signs in and comes back to this invitation.
    const next = container
      .querySelector('[data-test="sign-out-invitation"]')
      ?.getAttribute('data-next');
    expect(next).toBeTruthy();
    const url = new URL(next!, 'http://localhost');
    expect(url.searchParams.get('invite_token')).toBe(TOKEN);
    expect(url.searchParams.get('next')).toBe(`/join?invite_token=${TOKEN}`);
  });

  it('still says "not found or expired" when there is no open invitation', async () => {
    requireUser.mockResolvedValue({ data: { id: 'user-1', email: SIGNED_IN }, error: null });
    getInvitation.mockResolvedValue(null);

    const { container } = await renderJoin();

    expect(container.textContent).toContain('teams:inviteNotFoundOrExpired');
    expect(container.querySelector('[data-test="invite-for-another-address"]')).toBeNull();
  });

  it('still offers the invitee the accept screen, whatever the case of the address', async () => {
    requireUser.mockResolvedValue({
      data: { id: 'user-2', email: INVITED.toUpperCase() },
      error: null,
    });
    getInvitation.mockResolvedValue(invitation);

    const { container } = await renderJoin();

    expect(container.querySelector('[data-test="accept-invitation"]')).not.toBeNull();
    expect(container.querySelector('[data-test="invite-for-another-address"]')).toBeNull();
  });
});
