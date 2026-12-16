import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import { z } from 'zod';

import type { Database } from '~/lib/database.types';

/**
 * TRZ-316 · sign-up is by invitation only.
 *
 * The sign-up page shows the form only when its link carries the token of an invitation that is still
 * open. The database enforces the same rule for every way an account can be created (the
 * before_user_created hook, migration dom137), so this check is what the page shows, not the gate.
 *
 * The three link shapes that reach the page:
 *   invite_token  team, customer and claim-business invitations (public.invitations)
 *   token         partner invitations (/auth/accept-partner-invitation)
 *   vendor_token  vendor invitations (/vendor-onboarding)
 */
export type SignUpInvitation = {
  kind: 'team' | 'partner' | 'vendor';
  email: string;
};

const SignUpParamsSchema = z.object({
  invite_token: z.string().trim().min(1).max(255).optional().catch(undefined),
  token: z.string().uuid().optional().catch(undefined),
  vendor_token: z.string().uuid().optional().catch(undefined),
});

const MAX_INVITATION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export type SignUpSearchParams = Record<string, string | string[] | undefined>;

export async function loadSignUpInvitation(
  adminClient: SupabaseClient<Database>,
  searchParams: SignUpSearchParams,
): Promise<SignUpInvitation | null> {
  const params = SignUpParamsSchema.parse({
    invite_token: single(searchParams.invite_token),
    token: single(searchParams.token),
    vendor_token: single(searchParams.vendor_token),
  });

  const now = new Date().toISOString();

  if (params.invite_token) {
    const { data } = await adminClient
      .from('invitations')
      .select('email')
      .eq('invite_token', params.invite_token)
      .gt('expires_at', now)
      .maybeSingle();

    if (data?.email) {
      return { kind: 'team', email: data.email };
    }
  }

  if (params.token) {
    const { data } = await adminClient
      .from('partner_invitations')
      .select('partner_email')
      .eq('invitation_token', params.token)
      .eq('status', 'pending')
      .gt('expires_at', now)
      .maybeSingle();

    if (data?.partner_email) {
      return { kind: 'partner', email: data.partner_email };
    }
  }

  if (params.vendor_token) {
    // The database hook trusts a vendor row only while its expiry is no more than 30 days away (migration dom138), so a row
    // with a longer expiry is not open here either.
    const latestExpiry = new Date(
      Date.now() + MAX_INVITATION_LIFETIME_MS,
    ).toISOString();

    const { data } = await adminClient
      .from('vendor_invitations')
      .select('vendor_email')
      .eq('invitation_token', params.vendor_token)
      .eq('status', 'pending')
      .gt('expires_at', now)
      .lte('expires_at', latestExpiry)
      .maybeSingle();

    if (data?.vendor_email) {
      return { kind: 'vendor', email: data.vendor_email };
    }
  }

  return null;
}

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
