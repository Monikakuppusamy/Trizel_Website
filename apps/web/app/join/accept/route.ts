import { NextRequest, NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import pathsConfig from '~/config/paths.config';

import {
  existingUserSignInPath,
  prepareInvitationSignIn,
} from '~/lib/server/invitation-sign-in';

/**
 * @name GET
 * @description Middleware route that validates team invitation and generates fresh auth link on-demand.
 *
 * Flow:
 * 1. User clicks email link: /join/accept?invite_token=xxx
 * 2. Validate invitation exists and not expired (7-day window)
 * 3. Existing user: redirect to sign-in, returning to /join to accept (never signed in from the link)
 * 4. New user: generate a Supabase invite link and redirect to /auth/invite-accept with it
 */
export async function GET(request: NextRequest) {
  const logger = await getLogger();
  const { searchParams } = new URL(request.url);
  const inviteToken = searchParams.get('invite_token');

  // The invite token is a credential, so it is never logged.
  const ctx = {
    name: 'join.accept',
  };

  // Validate invite token is provided
  if (!inviteToken) {
    logger.warn(ctx, 'Missing invite_token parameter');

    return redirectToError('Invalid invitation link');
  }

  try {
    const adminClient = getSupabaseServerAdminClient();

    // Query invitation from database
    const { data: invitation, error: invitationError } = await adminClient
      .from('invitations')
      .select('id, email')
      .eq('invite_token', inviteToken)
      .gte('expires_at', new Date().toISOString())
      .single();

    // Handle invitation not found or expired
    if (invitationError || !invitation) {
      logger.warn(
        {
          ...ctx,
          error: invitationError,
        },
        'Invitation not found or expired',
      );

      return redirectToError('Invitation not found or expired');
    }

    const ctxWithInvite = { ...ctx, invitationId: invitation.id };

    // An existing user signs in the normal way and accepts on /join; only a new address
    // is signed in from the link (see prepareInvitationSignIn).
    const signIn = await prepareInvitationSignIn(adminClient, invitation.email);

    if (signIn.kind === 'existing-user') {
      logger.info(ctxWithInvite, 'Invitee already has an account. Sending to sign-in');

      return NextResponse.redirect(
        new URL(existingUserSignInPath(inviteToken), siteOrigin(request)),
      );
    }

    // Build redirect URL to client-side invite-accept page with fresh token.
    // We redirect to /auth/invite-accept (client-side verifyOtp) instead of
    // /auth/confirm (server-side) because corporate email scanners follow
    // server redirects and consume the single-use token before the user clicks.
    // Mirrors PR #203 (reset-password-accept) pattern.
    const inviteAcceptUrl = new URL('/auth/invite-accept', siteOrigin(request));

    inviteAcceptUrl.searchParams.set('token_hash', signIn.tokenHash);
    inviteAcceptUrl.searchParams.set('type', 'invite');
    inviteAcceptUrl.searchParams.set('invite_token', inviteToken);

    // A new user, so the /join page can redirect to /identities
    inviteAcceptUrl.searchParams.set('is_new_user', 'true');

    logger.info(
      {
        ...ctxWithInvite,
        redirectUrl: inviteAcceptUrl.pathname,
      },
      'Redirecting to client-side invite-accept with fresh token',
    );

    return NextResponse.redirect(inviteAcceptUrl);
  } catch (error) {
    logger.error(
      {
        ...ctx,
        error,
      },
      'Failed to process invitation acceptance',
    );

    return redirectToError('An error occurred processing your invitation');
  }
}

function siteOrigin(request: NextRequest) {
  return process.env.NEXT_PUBLIC_SITE_URL || request.nextUrl.origin;
}

/**
 * @name redirectToError
 * @description Redirects to join page with error message
 */
function redirectToError(message: string): NextResponse {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  const errorUrl = new URL(pathsConfig.app.joinTeam, siteUrl);

  errorUrl.searchParams.set('error', message);

  return NextResponse.redirect(errorUrl);
}
