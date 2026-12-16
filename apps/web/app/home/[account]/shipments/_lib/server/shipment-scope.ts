import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = SupabaseClient<any>;

/**
 * Cross-account "party" scoping for shipments (Model 2).
 *
 * A shipment is shared between its owner (shipper) and the LSP named by its
 * vendor_relationship_id. These helpers let the existing account-scoped queries
 * also surface shipments linked to the current account via a relationship.
 * Row-level access is independently enforced by the shipments RLS party policy,
 * so this only widens the fetch to the correct set — it never grants access.
 */

/** Relationship ids where this account is the shipper OR the vendor (LSP). */
export async function getShipmentRelationshipIds(
  client: Client,
  accountId: string,
): Promise<string[]> {
  const { data } = await client
    .from('vendor_relationships')
    .select('id')
    .or(`shipper_account_id.eq.${accountId},vendor_account_id.eq.${accountId}`);

  return ((data ?? []) as Array<{ id: string }>).map((r) => r.id);
}

/**
 * Build a PostgREST `.or()` filter scoping shipments to the account's own rows
 * plus any linked to it through a vendor relationship. Falls back to a plain
 * account match when there are no relationships (avoids an empty `.in()`).
 */
export function shipmentScopeOr(
  accountId: string,
  relationshipIds: string[],
): string {
  if (relationshipIds.length === 0) {
    return `account_id.eq.${accountId}`;
  }
  return `account_id.eq.${accountId},vendor_relationship_id.in.(${relationshipIds.join(',')})`;
}

export interface Counterparty {
  relationshipId: string;
  counterpartyAccountId: string;
  counterpartyName: string;
  role: 'lsp' | 'customer'; // the counterparty's role relative to `accountId`
}

/**
 * The accounts this account can share a shipment with, via its vendor
 * relationships: for a shipper the counterparties are its LSPs; for an LSP they
 * are its customers. Pass an admin client (caller validates membership) so names
 * resolve regardless of cross-account RLS on accounts.
 */
export async function getCounterparties(
  client: Client,
  accountId: string,
): Promise<Counterparty[]> {
  const { data: rels } = await client
    .from('vendor_relationships')
    .select('id, shipper_account_id, vendor_account_id, vendor_name')
    .or(`shipper_account_id.eq.${accountId},vendor_account_id.eq.${accountId}`);

  const list = (rels ?? []) as Array<{
    id: string;
    shipper_account_id: string;
    vendor_account_id: string;
    vendor_name: string | null;
  }>;
  if (list.length === 0) return [];

  const counterpartyIds = [
    ...new Set(
      list.map((r) =>
        r.shipper_account_id === accountId
          ? r.vendor_account_id
          : r.shipper_account_id,
      ),
    ),
  ];

  const { data: accts } = await client
    .from('accounts')
    .select('id, name')
    .in('id', counterpartyIds);
  const nameById = new Map(
    ((accts ?? []) as Array<{ id: string; name: string }>).map((a) => [
      a.id,
      a.name,
    ]),
  );

  return list.map((r) => {
    const isShipper = r.shipper_account_id === accountId;
    const cpId = isShipper ? r.vendor_account_id : r.shipper_account_id;
    // For shippers, prefer the vendor_relationship.vendor_name (the name the shipper
    // assigned in Vendor Management) over the LSP's raw account name.
    // For LSPs, always use the shipper's account name.
    const resolvedName = isShipper
      ? (r.vendor_name || nameById.get(cpId) || 'LSP')
      : (nameById.get(cpId) || 'Customer');
    return {
      relationshipId: r.id,
      counterpartyAccountId: cpId,
      counterpartyName: resolvedName,
      role: isShipper ? 'lsp' : 'customer',
    };
  });
}

export interface LspFilterOption {
  id: string; // vendor_relationship_id — matches shipments.vendor_relationship_id
  name: string;
}

/**
 * LSP filter dropdown options for the shipment list page: the shipper's
 * vendor relationships, keyed by relationship id so selecting one maps
 * directly to a `.eq('vendor_relationship_id', ...)` filter (see
 * shipmentScopeOr, which scopes shipments the same way). For an LSP account
 * (no 'lsp' counterparties of its own) this returns an empty list — the
 * filter is only meaningful from the shipper side.
 */
export async function getLspFilterOptions(
  client: Client,
  accountId: string,
): Promise<LspFilterOption[]> {
  const counterparties = await getCounterparties(client, accountId);

  return counterparties
    .filter((c) => c.role === 'lsp')
    .map((c) => ({ id: c.relationshipId, name: c.counterpartyName }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The LSPs a shipment can be "Assigned To": only those that have a PO assigned
 * to this shipment (po_lsp_assignments with status pending/accepted), keyed by
 * vendor_relationship_id. Also reports the relationship that has ACCEPTED a PO
 * for this shipment (if any) — the assignment is then locked to that LSP and may
 * not be changed.
 *
 * `ownerAccountId` is the shipment's owner (shipper) account, which owns the
 * po_shipment_links rows.
 */
export async function getShipmentAssignmentOptions(
  client: Client,
  ownerAccountId: string,
  shipmentId: string,
): Promise<{
  relationshipIds: string[];
  acceptedRelationshipId: string | null;
  // Whether the shipment is linked to at least one matched PO. Distinguishes
  // "matched PO not yet assigned to an LSP" (guide the user to assign the PO)
  // from "no/unmatched PO" (nothing to assign from).
  hasMatchedPo: boolean;
}> {
  const { data: links } = await client
    .from('po_shipment_links')
    .select('purchase_order_id')
    .eq('shipment_id', shipmentId)
    .eq('account_id', ownerAccountId);

  const poIds = ((links ?? []) as Array<{ purchase_order_id: string }>).map(
    (l) => l.purchase_order_id,
  );
  if (poIds.length === 0) {
    return {
      relationshipIds: [],
      acceptedRelationshipId: null,
      hasMatchedPo: false,
    };
  }

  const { data: assignments } = await client
    .from('po_lsp_assignments')
    .select('vendor_relationship_id, status')
    .in('purchase_order_id', poIds)
    .in('status', ['pending', 'accepted']);

  const rows = (assignments ?? []) as Array<{
    vendor_relationship_id: string | null;
    status: string;
  }>;

  const relationshipIds = [
    ...new Set(
      rows
        .map((r) => r.vendor_relationship_id)
        .filter((v): v is string => Boolean(v)),
    ),
  ];
  const accepted = rows.find(
    (r) => r.status === 'accepted' && r.vendor_relationship_id,
  );

  return {
    relationshipIds,
    acceptedRelationshipId: accepted?.vendor_relationship_id ?? null,
    hasMatchedPo: true,
  };
}
