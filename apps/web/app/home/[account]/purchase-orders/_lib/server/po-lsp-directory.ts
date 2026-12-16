import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import type { LspDirectoryEntry } from '../lsp-assign-rows';

/**
 * getShipperLspDirectory
 * Returns every ACTIVE LSP the shipper has a relationship with, so the assign
 * screens can list them all — assignable whether or not they have a rate-card
 * lane matching the PO's route ("assign ANY LSP").
 *
 * Mirrors the matcher's authorization model: a membership gate on the shipper
 * account, then admin-client reads (the shipper does not own the LSP account
 * rows or their rate cards under RLS, but is authorized to see the vendors they
 * have a relationship with).
 */
export async function getShipperLspDirectory(
  accountId: string,
): Promise<LspDirectoryEntry[]> {
  const rls = getSupabaseServerClient();
  const { data: canAccess } = await rls.rpc('has_role_on_account', {
    account_id: accountId,
  });

  if (!canAccess) {
    return [];
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin = getSupabaseServerAdminClient() as any;

  // 1. Active LSP relationships for this shipper.
  const { data: relsRaw } = await admin
    .from('vendor_relationships')
    .select(
      'id, vendor_account_id, linked_lsp_account_id, vendor_name, vendor_status',
    )
    .eq('shipper_account_id', accountId)
    .eq('vendor_status', 'active');

  const rels = (relsRaw ?? []) as Array<{
    id: string;
    vendor_account_id: string | null;
    linked_lsp_account_id: string | null;
    vendor_name: string | null;
    vendor_status: string | null;
  }>;

  if (rels.length === 0) return [];

  // Resolve each relationship to a real LSP account id (the account the LSP team
  // signs in with — required so they can accept and so shipments can be shared).
  const byLspAccount = new Map<
    string,
    { relationshipId: string; vendorName: string | null }
  >();
  for (const r of rels) {
    const lspId = r.vendor_account_id ?? r.linked_lsp_account_id;
    if (!lspId) continue;
    // Keep the first relationship per LSP account (one row per LSP in the list).
    if (!byLspAccount.has(lspId)) {
      byLspAccount.set(lspId, {
        relationshipId: r.id,
        vendorName: r.vendor_name,
      });
    }
  }

  const lspAccountIds = [...byLspAccount.keys()];
  if (lspAccountIds.length === 0) return [];

  // 2. LSP account names/logos (only real LSP-type accounts) + which relationships
  //    have an approved, active, non-expired rate card on file.
  const today = new Date().toISOString().split('T')[0];
  const relationshipIds = rels.map((r) => r.id);

  const [accountsRes, rateCardsRes] = await Promise.all([
    admin
      .from('accounts')
      .select('id, name, picture_url, account_type')
      .in('id', lspAccountIds),
    admin
      .from('rate_cards')
      .select('vendor_relationship_id')
      .eq('account_id', accountId)
      .in('vendor_relationship_id', relationshipIds)
      .eq('approval_status', 'approved')
      .eq('is_latest_version', true)
      .eq('is_active', true)
      .or(`effective_to.gte.${today},effective_to.is.null`),
  ]);

  const accountById = new Map(
    (
      (accountsRes.data ?? []) as Array<{
        id: string;
        name: string | null;
        picture_url: string | null;
        account_type: string | null;
      }>
    ).map((a) => [a.id, a]),
  );

  const relsWithRateCard = new Set(
    (
      (rateCardsRes.data ?? []) as Array<{ vendor_relationship_id: string | null }>
    )
      .map((rc) => rc.vendor_relationship_id)
      .filter(Boolean) as string[],
  );

  const directory: LspDirectoryEntry[] = [];
  for (const [lspAccountId, info] of byLspAccount) {
    const account = accountById.get(lspAccountId);
    // Only surface accounts that are real LSP platform accounts.
    if (!account || account.account_type !== 'lsp') continue;

    directory.push({
      lsp_account_id: lspAccountId,
      vendor_relationship_id: info.relationshipId,
      lsp_name: account.name ?? info.vendorName ?? 'LSP',
      lsp_logo: account.picture_url ?? null,
      has_rate_card: relsWithRateCard.has(info.relationshipId),
    });
  }

  directory.sort((a, b) => a.lsp_name.localeCompare(b.lsp_name));
  return directory;
}
