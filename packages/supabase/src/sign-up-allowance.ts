import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * TRZ-316 · sign-up is by invitation only.
 *
 * Supabase Auth's before_user_created hook (public.trz_before_user_created, migrations dom137 and dom138) refuses a new user
 * unless the address holds an open invitation. Whether the hook also runs for the admin `createUser` call is not something
 * this repository has proven, so every place that creates a user through the admin API, or signs one up on purpose,
 * records the invitation first with this helper and does not depend on the answer.
 *
 * The row is a pending public.vendor_invitations row, written with the service-role client the caller already holds, on an
 * account the caller names. It expires in one day, well inside the 30-day bound the hook trusts. `release` deletes the row
 * this call wrote and nothing else, so an invitation that already existed for the address is left alone. The row's
 * invitation_token is returned because the sign-up page shows its form only for a link that carries it (`?vendor_token=`).
 *
 * This file imports only a type, so the e2e package can load it by relative path without the workspace packages.
 */

// The helper reads one table by name, so it takes a client of any schema.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = SupabaseClient<any, any, any>;

/** The one method of a logger this helper uses. When the caller supplies one, a failed release is logged; otherwise it throws. */
export interface AllowanceLogger {
  error: (context: Record<string, unknown>, message: string) => void;
}

export interface SignUpAllowanceParams {
  /** The address that is about to be created. */
  email: string;
  /** An existing account the row hangs off (vendor_invitations.shipper_account_id). */
  anchorAccountId: string;
  /** The user recorded as having written the row, when there is one. */
  invitedBy?: string | null;
  /** Where a failed release is reported. Without it, release() throws. */
  logger?: AllowanceLogger;
}

export type SignUpAllowanceStatus =
  /** This call wrote the row. */
  | 'seeded'
  /** The account already held a pending, unexpired row for the address. It is used as it is and is not deleted by release(). */
  | 'already-pending'
  /** The account already held a row for the address that is not pending (accepted, cancelled, expired ...). It was NOT changed, and it does not allow sign-up. */
  | 'not-pending'
  /** The row could not be written or read back. See `error`. */
  | 'failed';

export interface SignUpAllowance {
  status: SignUpAllowanceStatus;
  /** True when status is 'seeded'. */
  seeded: boolean;
  /** Why the allowance is not usable (status 'not-pending' or 'failed'); null otherwise. */
  error: string | null;
  /**
   * The row's invitation_token, which is what /auth/sign-up reads as `vendor_token`. Present for 'seeded' and 'already-pending'.
   * The sign-up page shows its form only for a link that carries it.
   */
  token: string | null;
  /** Deletes the row this call wrote, and only that. Safe to call twice. Throws, or logs through `logger`, when the delete fails. */
  release: () => Promise<void>;
}

const UNIQUE_VIOLATION = '23505';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const noRelease = async () => {};

function unusable(
  status: 'not-pending' | 'failed',
  error: string,
): SignUpAllowance {
  return { status, seeded: false, error, token: null, release: noRelease };
}

export async function allowSignUpFor(
  client: AnyClient,
  params: SignUpAllowanceParams,
): Promise<SignUpAllowance> {
  const email = params.email.trim();

  const { data, error } = await client
    .from('vendor_invitations')
    .insert({
      shipper_account_id: params.anchorAccountId,
      vendor_email: email,
      status: 'pending',
      expires_at: new Date(Date.now() + ONE_DAY_MS).toISOString(),
      created_by: params.invitedBy ?? null,
    })
    .select('id, invitation_token')
    .single();

  if (error || !data) {
    if (error?.code !== UNIQUE_VIOLATION) {
      return unusable('failed', error?.message ?? 'no row was returned');
    }

    // The account already holds a row for this address. Read it back and say what it is; an old row is never updated here.
    const { data: existing, error: readError } = await client
      .from('vendor_invitations')
      .select('status, expires_at, invitation_token')
      .eq('shipper_account_id', params.anchorAccountId)
      .eq('vendor_email', email)
      .maybeSingle();

    if (readError || !existing) {
      return unusable(
        'failed',
        readError?.message ?? 'the existing row could not be read back',
      );
    }

    if (existing.status !== 'pending') {
      return unusable(
        'not-pending',
        `the account already holds an invitation for this address with status '${existing.status}'; it does not allow sign-up and was not changed`,
      );
    }

    if (new Date(existing.expires_at).getTime() <= Date.now()) {
      return unusable(
        'not-pending',
        'the account already holds a pending invitation for this address that has expired; it does not allow sign-up and was not changed',
      );
    }

    return {
      status: 'already-pending',
      seeded: false,
      error: null,
      token: existing.invitation_token,
      release: noRelease,
    };
  }

  let released = false;

  return {
    status: 'seeded',
    seeded: true,
    error: null,
    token: data.invitation_token,
    release: async () => {
      if (released) {
        return;
      }

      released = true;

      const { error: deleteError } = await client
        .from('vendor_invitations')
        .delete()
        .eq('id', data.id);

      if (deleteError) {
        if (params.logger) {
          params.logger.error(
            { error: deleteError.message, invitationId: data.id },
            'Could not delete the sign-up invitation this call wrote',
          );

          return;
        }

        throw new Error(
          `Could not delete the sign-up invitation this call wrote: ${deleteError.message}`,
        );
      }
    },
  };
}
