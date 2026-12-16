import 'server-only';

import { requireUser } from '@kit/supabase/require-user';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import type { Database } from '~/lib/database.types';

/**
 * TRZ-314 · the checks a server-side function makes before it uses the service-role client for a caller.
 *
 * A function exported from a 'use server' file is a server action: any browser can call it by its id, signed in or
 * not. Each check below first requires a signed-in session (requireUser, with the multi-factor check the app enforces),
 * then asks the CALLER'S OWN session a question that row level security or a membership function answers. Only then may
 * the function reach the service-role client, and only for what its call site's reason in gate-census.json says.
 *
 * Every check throws on refusal, with a plain message, so a caller cannot mistake a refusal for an empty result.
 */

async function signedIn() {
  const client = getSupabaseServerClient();
  const auth = await requireUser(client);

  if (auth.error || !auth.data) {
    throw new Error('You must be signed in');
  }

  return { client, user: auth.data };
}

/** The caller is signed in and holds a role on the account (public.has_role_on_account). */
export async function assertAccountAccess(accountId: string) {
  if (!accountId) {
    throw new Error('An account is required');
  }

  const { client, user } = await signedIn();
  const { data, error } = await client.rpc('has_role_on_account', { account_id: accountId });

  if (error || data !== true) {
    throw new Error('You do not have access to this account');
  }

  return user;
}

/**
 * The caller is signed in and holds the permission on the account (public.has_permission, asked of the caller's own
 * session), for an action that needs more than a role: a bulk write through the service-role client, say.
 */
export async function assertAccountPermission(
  accountId: string,
  permission: Database['public']['Enums']['app_permissions'],
) {
  if (!accountId) {
    throw new Error('An account is required');
  }

  const { client, user } = await signedIn();
  const { data, error } = await client.rpc('has_permission', {
    user_id: user.id,
    account_id: accountId,
    permission_name: permission,
  });

  if (error || data !== true) {
    throw new Error('You do not have permission to do this on this account');
  }

  return user;
}

/**
 * The caller is signed in and may upload rate cards into the account: they hold a role on it (its members, an LSP's
 * partners), or their own session reads a vendor relationship with it as the shipper. Row level security shows a
 * non-member only the relationships whose vendor account they belong to, so the second test admits the account's
 * vendors and nobody else. These are the parties the upload paths already serve; this names the check up front.
 */
export async function assertRateCardUploadAccess(accountId: string) {
  if (!accountId) {
    throw new Error('An account is required');
  }

  const { client, user } = await signedIn();
  const role = await client.rpc('has_role_on_account', { account_id: accountId });

  if (!role.error && role.data === true) {
    return user;
  }

  const vendor = await client
    .from('vendor_relationships')
    .select('id')
    .eq('shipper_account_id', accountId)
    .limit(1)
    .maybeSingle();

  if (vendor.error || !vendor.data) {
    throw new Error('You cannot upload rate cards to this account');
  }

  return user;
}

/**
 * The caller is signed in and their own session can read the invoice in that account. Row level security on
 * public.invoices decides, so whoever may open the invoice (its account's members, or an LSP the policies admit) passes.
 */
export async function assertInvoiceAccess(invoiceId: string, accountId: string) {
  const { client, user } = await signedIn();
  const { data, error } = await client
    .from('invoices')
    .select('id')
    .eq('id', invoiceId)
    .eq('account_id', accountId)
    .maybeSingle();

  if (error || !data) {
    throw new Error('Invoice not found');
  }

  return user;
}

/** The caller is signed in and their own session can read the rate card (row level security on public.rate_cards). */
export async function assertRateCardAccess(rateCardId: string) {
  const { client, user } = await signedIn();
  const { data, error } = await client.from('rate_cards').select('id').eq('id', rateCardId).maybeSingle();

  if (error || !data) {
    throw new Error('Rate card not found');
  }

  return user;
}
