import 'server-only';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import type { AuditTrailEntry } from '../types';

// A plain server module, not a 'use server' file, so no browser can call this read directly (TRZ-314). Its only
// importer is the InvoiceAuditTrail server component.

// Sentinel user_id written by triggers when there is no auth context
// (see audit_invoice_changes() in 52-inaudit-rls-policies.sql). These rows
// represent system/automated actions, not a real user.
const SYSTEM_AUDIT_USER_IDS = new Set([
  'system',
  '00000000-0000-0000-0000-000000000000',
]);

// Get audit trail for an invoice
export async function getInvoiceAuditTrail(invoiceId: string, accountId: string): Promise<AuditTrailEntry[]> {
  const client = getSupabaseServerClient();

  // NOTE: we deliberately do NOT embed `auth.users` here. The `auth` schema is
  // not exposed to PostgREST (see supabase/config.toml) and is RLS-locked, so a
  // `user:user_id (...)` embed silently resolves to null — which is why every
  // actor previously rendered as "Unknown User".
  //
  // The audit-trail read below is RLS-gated to the invoice the caller can see,
  // so reaching this code already proves the caller is authorised to view this
  // invoice's activity.
  const { data, error } = await client
    .from('invoice_audit_trail')
    .select('*')
    .eq('invoice_id', invoiceId)
    .order('timestamp', { ascending: false });

  if (error) {
    console.error('Error fetching audit trail:', error);
    throw new Error('Failed to fetch audit trail');
  }

  const rows = (data || []) as unknown as AuditTrailEntry[];

  // Collect the distinct real-user ids (excluding system sentinels) and resolve
  // their display names.
  const userIds = Array.from(
    new Set(
      rows
        .map((row) => row.user_id)
        .filter(
          (id): id is string => Boolean(id) && !SYSTEM_AUDIT_USER_IDS.has(id),
        ),
    ),
  );

  if (userIds.length === 0) {
    return rows;
  }

  // Resolve actor names from public.accounts via the ADMIN client.
  //
  // Per the Makerkit invariant (accounts.id === auth.users.id for personal
  // accounts — see audit-trail-helpers.ts I-01), the actor's name lives on
  // their personal account row whose id IS the user id. We cannot read that row
  // with the RLS-scoped client: `accounts` SELECT policies only expose the
  // caller's own account and same-team/relationship accounts, NOT an arbitrary
  // editor's PERSONAL account — so the RLS-scoped lookup returns nothing and
  // every actor falls back to "Unknown User".
  //
  // Authorisation is already established above (the RLS-gated audit read proves
  // the caller may view this invoice), and we expose ONLY display name + email
  // for the specific user_ids that appear in this invoice's audit trail — no
  // broader account data and no caller-supplied id list.
  const adminClient = getSupabaseServerAdminClient();

  const { data: accounts, error: accountsError } = await adminClient
    .from('accounts')
    .select('id, name, email')
    .in('id', userIds);

  if (accountsError) {
    // Non-fatal: fall back to the raw rows (UI will show "System"/"Unknown").
    console.error('Error resolving audit trail user names:', accountsError);
    return rows;
  }

  const accountById = new Map(
    (accounts || []).map((account) => [account.id, account] as const),
  );

  return rows.map((row) => {
    const account = row.user_id ? accountById.get(row.user_id) : undefined;

    if (!account) {
      return row;
    }

    return {
      ...row,
      user: {
        name: account.name ?? undefined,
        email: account.email ?? undefined,
      },
    };
  });
}
