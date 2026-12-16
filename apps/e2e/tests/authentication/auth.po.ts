import { createClient } from '@supabase/supabase-js';

import test, { Page, expect } from '@playwright/test';

import { allowSignUpFor } from '../../../../packages/supabase/src/sign-up-allowance';
import { AUTH_STATES } from '../utils/auth-state';
import { Mailbox } from '../utils/mailbox';

const MFA_KEY = 'NHOHJVGPO3R3LKVPRMNIYLCDMBHUM2SE';

// TRZ-316: sign-up is by invitation only, so a spec that creates an address records an invitation for it first. The row hangs off a
// seeded account (Yusen Logistics, from supabase/seed.sql); E2E_SIGN_UP_ANCHOR_ACCOUNT_ID names another one.
const SIGN_UP_ANCHOR_ACCOUNT_ID =
  process.env.E2E_SIGN_UP_ANCHOR_ACCOUNT_ID ??
  'b8000000-0000-0000-0000-000000000008';

function createServiceClient() {
  return createClient(
    'http://127.0.0.1:54321',
    'PLACEHOLDER_SUPABASE_KEY',
  );
}

/**
 * Record an invitation for the address, with the service-role client. Throws when it cannot be written, so a spec fails here
 * and not later at the sign-up form. Returns the invitation token, which the sign-up page needs in its link
 * (`/auth/sign-up?vendor_token=<token>`, see signUpPath), and `release`, which deletes the row this call wrote. A spec calls
 * release() in a finally block or an afterEach/afterAll, so no allowance outlives it.
 */
export async function allowSignUp(email: string) {
  const allowance = await allowSignUpFor(createServiceClient(), {
    email,
    anchorAccountId: SIGN_UP_ANCHOR_ACCOUNT_ID,
  });

  if (allowance.error || !allowance.token) {
    throw new Error(
      `Failed to record a sign-up invitation (${allowance.status}): ${allowance.error ?? 'no token'}`,
    );
  }

  return { token: allowance.token, release: allowance.release };
}

/** The sign-up page shows its form only for a link that carries an open invitation's token. */
export function signUpPath(token: string, next?: string) {
  return `/auth/sign-up?vendor_token=${token}${next ? `&next=${next}` : ''}`;
}

export class AuthPageObject {
  private readonly page: Page;
  private readonly mailbox: Mailbox;

  static MFA_KEY = MFA_KEY;

  constructor(page: Page) {
    this.page = page;
    this.mailbox = new Mailbox(page);
  }

  static setupSession(user: (typeof AUTH_STATES)[keyof typeof AUTH_STATES]) {
    test.use({ storageState: user });
  }

  goToSignIn(next?: string) {
    return this.page.goto(`/auth/sign-in${next ? `?next=${next}` : ''}`);
  }

  goToSignUp(token: string, next?: string) {
    return this.page.goto(signUpPath(token, next));
  }

  async signOut() {
    await this.page.click('[data-test="account-dropdown-trigger"]');
    await this.page.click('[data-test="account-dropdown-sign-out"]');
  }

  async signIn(params: { email: string; password: string }) {
    await this.page.waitForTimeout(100);

    await this.page.fill('input[name="email"]', params.email);
    await this.page.fill('input[name="password"]', params.password);
    await this.page.click('button[type="submit"]');
  }

  async signUp(params: {
    email: string;
    password: string;
    repeatPassword: string;
  }) {
    await this.page.waitForTimeout(100);

    await this.page.fill('input[name="email"]', params.email);
    await this.page.fill('input[name="password"]', params.password);
    await this.page.fill('input[name="repeatPassword"]', params.repeatPassword);

    await this.page.click('button[type="submit"]');
  }

  async submitMFAVerification(key: string) {
    const period = 30;

    const { TOTP } = await import('totp-generator');

    const { otp } = await TOTP.generate(key, {
      period,
    });

    console.log(`OTP ${otp} code`, {
      period,
    });

    await this.page.fill('[data-input-otp]', otp);
    await this.page.click('[data-test="submit-mfa-button"]');
  }

  async visitConfirmEmailLink(
    email: string,
    params: {
      deleteAfter: boolean;
      subject?: string;
    } = {
      deleteAfter: true,
    },
  ) {
    return expect(async () => {
      const res = await this.mailbox.visitMailbox(email, params);

      expect(res).not.toBeNull();
    }).toPass();
  }

  allowSignUp(email: string) {
    return allowSignUp(email);
  }

  createRandomEmail() {
    const value = Math.random() * 10000000000000;

    return `${value.toFixed(0)}@trizel.ai`;
  }

  async signUpFlow(path: string) {
    const email = this.createRandomEmail();

    const { token, release } = await this.allowSignUp(email);

    try {
      await this.page.goto(signUpPath(token, path));

      await this.signUp({
        email,
        password: 'password',
        repeatPassword: 'password',
      });

      await this.visitConfirmEmailLink(email);
    } finally {
      await release();
    }

    return {
      email,
    };
  }

  async updatePassword(password: string) {
    await this.page.fill('[name="password"]', password);
    await this.page.fill('[name="repeatPassword"]', password);
    await this.page.click('[type="submit"]');
  }

  async loginAsSuperAdmin(params: { next?: string }) {
    await this.loginAsUser({
      email: 'super-admin@trizel.ai',
      next: '/auth/verify',
    });

    // Complete MFA verification
    await this.submitMFAVerification(MFA_KEY);
    await this.page.waitForURL(params.next ?? '/home');
  }

  async bootstrapUser({
    email,
    password,
    name,
  }: {
    email: string;
    password?: string;
    name: string;
  }) {
    const client = createServiceClient();

    // The invitation is recorded first so this does not depend on whether the sign-up hook runs for the admin createUser call.
    const { release } = await allowSignUp(email);

    const { data, error } = await client.auth.admin
      .createUser({
        email,
        password: password || 'testingpassword',
        email_confirm: true,
        user_metadata: {
          name,
        },
      })
      .finally(() => release());

    if (error) {
      throw new Error(`Failed to create user: ${error.message}`);
    }

    return data;
  }

  async loginAsUser(params: {
    email: string;
    password?: string;
    next?: string;
  }) {
    await this.goToSignIn(params.next);

    await this.signIn({
      email: params.email,
      password: params.password || 'testingpassword',
    });

    await this.page.waitForURL(params.next ?? '**/home');
  }
}
