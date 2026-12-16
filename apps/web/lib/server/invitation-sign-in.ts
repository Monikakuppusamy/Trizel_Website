import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import pathsConfig from '~/config/paths.config';
import type { Database } from '~/lib/database.types';

export type InvitationSignIn =
  | { kind: 'new-user'; tokenHash: string }
  | { kind: 'existing-user' };

/**
 * @name prepareInvitationSignIn
 * @description Decides how a signed-out visitor holding an invite link gets signed in. Used by the
 * team invitation (/join, /join/accept) and the business-claim invitation (claim-business).
 *
 * A NEW address gets a one-time Supabase invite link, which creates the user. For an address
 * nobody has claimed yet, holding the emailed link is the proof of the mailbox.
 *
 * An EXISTING user is never signed in from an invite link. They sign in the normal way (password,
 * then MFA if enrolled) and come back to /join, where accepting checks that the signed-in email
 * matches the invitation. An invite link that signs in an existing account would let whoever holds
 * the link into that account (TRZ-032).
 *
 * "Existing" is Auth's own answer: an invite for an address that is already registered is refused
 * with `email_exists`. That avoids reading public.accounts, which can drift from auth.users, and the
 * auth schema, which the API does not expose.
 */
export async function prepareInvitationSignIn(
  adminClient: SupabaseClient<Database>,
  email: string,
): Promise<InvitationSignIn> {
  const { data, error } = await adminClient.auth.admin.generateLink({
    type: 'invite',
    email,
  });

  if (error) {
    // 422 covers older Auth servers that send no error code. Sending someone to the sign-in
    // page by mistake is harmless; it never signs anyone in.
    if (error.code === 'email_exists' || error.status === 422) {
      return { kind: 'existing-user' };
    }

    throw error;
  }

  const actionLink = data.properties?.action_link;
  const tokenHash = actionLink
    ? new URL(actionLink).searchParams.get('token')
    : null;

  if (!tokenHash) {
    throw new Error('Token not found in the invite link from Supabase Auth');
  }

  return { kind: 'new-user', tokenHash };
}

/**
 * @name signInReturningTo
 * @description The normal sign-in page, returning to `returnPath` once signed in.
 * `returnPath` is built by the caller from server data, never from the request.
 */
export function signInReturningTo(
  returnPath: string,
  extraParams: Record<string, string> = {},
) {
  const params = new URLSearchParams({ ...extraParams, next: returnPath });

  return `${pathsConfig.auth.signIn}?${params.toString()}`;
}

/**
 * @name existingUserSignInPath
 * @description The sign-in page, returning to /join with the invite token once signed in.
 */
export function existingUserSignInPath(inviteToken: string) {
  const joinPath = `${pathsConfig.app.joinTeam}?${new URLSearchParams({
    invite_token: inviteToken,
  }).toString()}`;

  return signInReturningTo(joinPath, { invite_token: inviteToken });
}
