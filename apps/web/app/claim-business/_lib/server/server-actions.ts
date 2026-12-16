'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  prepareInvitationSignIn,
  signInReturningTo,
} from '~/lib/server/invitation-sign-in';

const ClaimBusinessAccountSchema = z.object({
  inviteToken: z.string().min(1),
});

export const claimBusinessAccountAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();
    const { inviteToken } = data;

    if (!user) {
      return {
        error: 'You must be signed in to claim this account.',
      };
    }

    const { data: result, error } = await client.rpc('claim_business_account_ownership', {
      p_invite_token: inviteToken,
    });

    if (error) {
      console.error('Error claiming business account:', error);

      if (error.message.includes('Email mismatch')) {
        return {
          error: 'Please sign in with the email address that received the invitation.',
        };
      }

      if (error.message.includes('Invalid or expired')) {
        return {
          error: 'This invitation is invalid or has expired. Please request a new invitation.',
        };
      }

      return {
        error: error.message || 'Failed to claim account. Please try again.',
      };
    }

    return {
      success: true,
      accountSlug: (result as any)?.account_slug || null,
    };
  },
  {
    auth: true,
    schema: ClaimBusinessAccountSchema,
  },
);

const GenerateAuthLinkSchema = z.object({
  inviteToken: z.string().min(1),
});

/**
 * @name generateAuthLinkAction
 * @description Signs a signed-out visitor in to claim a business account, from the claim token.
 *
 * The address is the INVITATION's, looked up by its token, never one the browser sends: anything a
 * caller can put in the request cannot decide whose account a sign-in link is for (TRZ-032). A new
 * address gets a Supabase invite link; an existing user is sent to the normal sign-in and comes back
 * to the claim page, where claiming checks the signed-in email matches the invitation.
 */
export const generateAuthLinkAction = enhanceAction(
  async (data) => {
    const { inviteToken } = data;
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = { name: 'claim-business.generate-auth-link' };

    const { data: invitation } = await adminClient
      .from('invitations')
      .select('email')
      .eq('invite_token', inviteToken)
      .eq('invitation_type', 'account_owner')
      .gte('expires_at', new Date().toISOString())
      .maybeSingle();

    if (!invitation?.email) {
      return {
        error: 'This invitation is invalid or has expired. Please request a new invitation.',
      };
    }

    const claimPath = `/claim-business/${encodeURIComponent(inviteToken)}`;

    try {
      const signIn = await prepareInvitationSignIn(adminClient, invitation.email);

      if (signIn.kind === 'existing-user') {
        return { redirectUrl: signInReturningTo(claimPath) };
      }

      const verifyParams = new URLSearchParams({
        token_hash: signIn.tokenHash,
        type: 'invite',
        next: claimPath,
      });

      return {
        redirectUrl: `/auth/verify-email?${verifyParams.toString()}`,
      };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to prepare the claim sign-in');

      return {
        error: 'Failed to process invitation. Please try again.',
      };
    }
  },
  {
    auth: false,
    schema: GenerateAuthLinkSchema,
  },
);
