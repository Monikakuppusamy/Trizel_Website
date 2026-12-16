import { NextRequest, NextResponse } from 'next/server';

import { z } from 'zod';

import { getLogger } from '@kit/shared/logger';

import pathsConfig from '~/config/paths.config';

/**
 * The recovery email's own token. Supabase's {{ .TokenHash }} is hex; the bound is generous and
 * only keeps junk out of the redirect.
 */
const RecoveryLinkSchema = z.object({
  token_hash: z.string().regex(/^[A-Za-z0-9_-]{8,256}$/),
  type: z.literal('recovery'),
});

/**
 * @name GET /auth/reset-password-accept
 * @description Server-side hop that keeps corporate email scanners from consuming the single-use
 * password-recovery token in the email.
 *
 * Flow:
 * 1. User (or scanner) GETs /auth/reset-password-accept?token_hash=…&type=recovery&email=…
 *    (the link in supabase/templates/reset-password.html).
 * 2. Route 302-redirects to /auth/verify-email?token_hash=<the SAME token>&type=recovery&next=/update-password
 * 3. /auth/verify-email verifies the token inside a client-side useEffect. A scanner that does not
 *    run JavaScript cannot consume it during pre-fetch.
 * 4. The real user's browser verifies the token, gets a session and lands on /update-password.
 *
 * THIS ROUTE CREATES NOTHING (TRZ-032). It used to mint a fresh recovery token for the `email` in the
 * query string without checking the incoming token, so anyone who knew an address could sign in as
 * that user. It now forwards only the token the email carried, and Supabase checks it. The `email`
 * parameter is still in the template and is ignored.
 *
 * The trade-off: a scanner that DOES run JavaScript can consume the token, and the user then has to
 * request a new reset email. That is the price of not handing out sign-ins for any address.
 *
 * Plain `export async function GET` rather than enhanceRouteHandler: it is public by design and
 * reads only the query string, which is validated with Zod.
 */
export async function GET(request: NextRequest) {
  const logger = await getLogger();
  const requestUrl = new URL(request.url);

  // Fall back to the request origin when NEXT_PUBLIC_SITE_URL is absent/empty —
  // `new URL('/path', undefined)` throws TypeError and would 500 the route (CR-01).
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || requestUrl.origin;

  const parsed = RecoveryLinkSchema.safeParse({
    token_hash: requestUrl.searchParams.get('token_hash'),
    type: requestUrl.searchParams.get('type'),
  });

  // The token is a credential, so it is never logged.
  const ctx = { name: 'auth.reset-password-accept' };

  if (!parsed.success) {
    logger.warn(ctx, 'Missing or invalid query params for recovery accept');

    return redirectToVerifyEmailWithoutToken(siteUrl);
  }

  const verifyEmailUrl = new URL('/auth/verify-email', siteUrl);
  verifyEmailUrl.searchParams.set('token_hash', parsed.data.token_hash);
  verifyEmailUrl.searchParams.set('type', 'recovery');
  // next=/update-password is HARD-CODED (D-06), never read from inbound request
  // to avoid an open-redirect surface.
  verifyEmailUrl.searchParams.set('next', pathsConfig.auth.passwordUpdate);

  logger.info(
    { ...ctx, redirectPath: verifyEmailUrl.pathname },
    'Forwarding the recovery token to verify-email',
  );

  return NextResponse.redirect(verifyEmailUrl);
}

/**
 * @name redirectToVerifyEmailWithoutToken
 * @description Fallback redirect that leverages the existing /auth/verify-email
 * client-side error Alert. Intentionally passes NO query params — per D-01 / D-02 / D-03
 * the single error surface is the existing "Invalid verification link. No token provided."
 * Alert already rendered by /auth/verify-email/page.tsx when tokenHash is absent.
 */
function redirectToVerifyEmailWithoutToken(siteUrl: string): NextResponse {
  const fallbackUrl = new URL('/auth/verify-email', siteUrl);
  return NextResponse.redirect(fallbackUrl);
}
