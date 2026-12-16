import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { Database } from '~/lib/database.types';

// ----------------------------------------------------------------
// Shipment email — sender allow-list.
//
// Only emails from a known party are processed (the chosen policy): a member of
// the recipient account, or a linked-LSP contact (vendor_relationships
// primary_contact_email). Everything else is rejected. The matched member's
// user id becomes the actor for attribution; for an LSP-contact match we fall
// back to the recipient account's primary owner. The sender address itself is
// always recorded by the caller for audit ("from whom the mail came").
// ----------------------------------------------------------------

export interface SenderAuthorization {
  allowed: boolean;
  /** User id to attribute the import to, when allowed. */
  actorUserId: string | null;
  /** Set when not allowed, for the rejection record + notification. */
  reason?: string;
}

/** Extract a bare lowercase email from a raw From value ("Name <a@b>" or "a@b"). */
export function normalizeSenderEmail(raw: string | null | undefined): string {
  if (!raw) return '';
  const angle = raw.match(/<([^>]+)>/);
  const value = angle?.[1] ?? raw;
  return value.trim().toLowerCase();
}

export async function resolveSenderAuthorization(
  client: SupabaseClient<Database>,
  accountId: string,
  rawSender: string | null | undefined,
): Promise<SenderAuthorization> {
  const sender = normalizeSenderEmail(rawSender);

  if (!sender) {
    return { allowed: false, actorUserId: null, reason: 'Missing sender address' };
  }

  // 1) Member match — personal-account email == the user's email; the personal
  //    account id == the user id, so the match also yields the actor user id.
  const { data: memberships } = await client
    .from('accounts_memberships')
    .select('user_id')
    .eq('account_id', accountId);

  const memberIds = (memberships ?? []).map((m) => m.user_id);

  if (memberIds.length > 0) {
    const { data: memberAccounts } = await client
      .from('accounts')
      .select('id, email')
      .in('id', memberIds)
      .eq('is_personal_account', true);

    const match = (memberAccounts ?? []).find(
      (a) => (a.email ?? '').toLowerCase() === sender,
    );
    if (match) {
      return { allowed: true, actorUserId: match.id };
    }
  }

  // 2) Linked-LSP contact match (either direction of the relationship).
  const { data: relationships } = await client
    .from('vendor_relationships')
    .select('primary_contact_email')
    .or(`shipper_account_id.eq.${accountId},vendor_account_id.eq.${accountId}`);

  const lspMatch = (relationships ?? []).some(
    (r) => (r.primary_contact_email ?? '').toLowerCase() === sender,
  );

  if (lspMatch) {
    // Attribute to the recipient account's primary owner (a real user on the
    // account); the sender is recorded separately for audit.
    const { data: account } = await client
      .from('accounts')
      .select('primary_owner_user_id')
      .eq('id', accountId)
      .single();

    return { allowed: true, actorUserId: account?.primary_owner_user_id ?? null };
  }

  return {
    allowed: false,
    actorUserId: null,
    reason: `Sender ${sender} is not an authorised member or linked-LSP contact for this account`,
  };
}
