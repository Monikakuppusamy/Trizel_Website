/**
 * TRZ-316 · the sign-up route refuses without a valid invitation.
 *
 * The page used to render the sign-up form for any visitor. It now renders the form only when
 * loadSignUpInvitation finds an open invitation for the link's token, and an "invitation only"
 * notice otherwise.
 */
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import SignUpPage from '../page';

vi.mock('server-only', () => ({}));

vi.mock('~/lib/i18n/with-i18n', () => ({
  withI18n: <T,>(component: T) => component,
}));

vi.mock('~/lib/i18n/i18n.server', () => ({
  createI18nServerInstance: async () => ({ t: (key: string) => key }),
}));

vi.mock('@kit/ui/trans', () => ({
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}));

vi.mock('@kit/auth/sign-up', () => ({
  SignUpMethodsContainer: () => <div data-test={'sign-up-form'} />,
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => ({}),
}));

const { loadSignUpInvitation } = vi.hoisted(() => ({
  loadSignUpInvitation: vi.fn(),
}));

vi.mock('../_lib/server/load-sign-up-invitation', () => ({
  loadSignUpInvitation,
}));

async function renderPage(searchParams: Record<string, string>) {
  const element = await (
    SignUpPage as unknown as (props: {
      searchParams: Promise<Record<string, string>>;
    }) => Promise<React.ReactElement>
  )({ searchParams: Promise.resolve(searchParams) });

  return render(element);
}

describe('/auth/sign-up', () => {
  beforeEach(() => {
    loadSignUpInvitation.mockReset();
  });

  it('shows no form without a valid invitation', async () => {
    loadSignUpInvitation.mockResolvedValue(null);

    const { container } = await renderPage({ email: 'anyone@example.com' });

    expect(
      container.querySelector('[data-test="sign-up-invitation-only"]'),
    ).not.toBeNull();
    expect(container.querySelector('[data-test="sign-up-form"]')).toBeNull();
    expect(screen.getByText('auth:signUpInvitationOnlyHeading')).toBeTruthy();
  });

  it('passes the link parameters to the invitation lookup', async () => {
    loadSignUpInvitation.mockResolvedValue(null);

    await renderPage({ token: 'abc', email: 'x@example.com' });

    expect(loadSignUpInvitation).toHaveBeenCalledWith(expect.anything(), {
      token: 'abc',
      email: 'x@example.com',
    });
  });

  it('shows the form for an open invitation', async () => {
    loadSignUpInvitation.mockResolvedValue({
      kind: 'partner',
      email: 'partner@example.com',
    });

    const { container } = await renderPage({ token: 'abc' });

    expect(
      container.querySelector('[data-test="sign-up-form"]'),
    ).not.toBeNull();
    expect(
      container.querySelector('[data-test="sign-up-invitation-only"]'),
    ).toBeNull();
  });
});
