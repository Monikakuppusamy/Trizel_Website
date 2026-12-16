/**
 * Client-safe types + pure helpers for the "assign ANY LSP" flow.
 *
 * The shipper can assign a PO to any LSP they have a relationship with — whether
 * or not that LSP has a rate-card lane matching the PO's route. Matched lanes are
 * shown as comparable rows (with FASTEST / LOWEST COST / MATCHED highlights);
 * LSPs with no matching lane are still offered for assignment (lane = null).
 *
 * Kept free of any server-only import so both server and client modules can use
 * these helpers/types.
 */
import type { MatchedLaneOption } from './server/po-assignment-queries';

/** Every active LSP the shipper has a relationship with (assignable regardless of rates). */
export interface LspDirectoryEntry {
  lsp_account_id: string;
  vendor_relationship_id: string | null;
  lsp_name: string;
  lsp_logo: string | null;
  /** Whether this LSP has at least one approved, active rate card on file. */
  has_rate_card: boolean;
}

/** Why an LSP appears without a comparable lane row. Drives the muted hint shown in the UI. */
export type UnmatchedRateStatus =
  | 'no_match_for_route' // has a rate card, but no lane matches this PO's route
  | 'no_rate_card' // no rate card on file at all
  | 'rates_by_route'; // bulk + mixed routes: rates vary, assign at LSP level

/** An LSP shown without a per-lane comparison; still assignable (lane = null). */
export interface UnmatchedLspRow {
  lsp_account_id: string;
  vendor_relationship_id: string | null;
  lsp_name: string;
  lsp_logo: string | null;
  rate_status: UnmatchedRateStatus;
}

/** Count of distinct LSPs that have at least one matched lane. */
export function matchedLspCount(options: MatchedLaneOption[]): number {
  return new Set(options.map((o) => o.lsp_account_id)).size;
}

/**
 * Given the matched lane options for a PO and the shipper's full LSP directory,
 * return the LSPs that have NO matching lane for this PO — so the UI can still
 * offer to assign them. `no_match_for_route` when they have a rate card but no
 * matching lane, `no_rate_card` when they have none at all.
 */
export function unmatchedLspsForOptions(
  matchedOptions: MatchedLaneOption[],
  directory: LspDirectoryEntry[],
): UnmatchedLspRow[] {
  const matchedIds = new Set(matchedOptions.map((o) => o.lsp_account_id));

  return directory
    .filter((d) => !matchedIds.has(d.lsp_account_id))
    .map((d) => ({
      lsp_account_id: d.lsp_account_id,
      vendor_relationship_id: d.vendor_relationship_id,
      lsp_name: d.lsp_name,
      lsp_logo: d.lsp_logo,
      rate_status: (d.has_rate_card
        ? 'no_match_for_route'
        : 'no_rate_card') as UnmatchedRateStatus,
    }))
    .sort((a, b) => a.lsp_name.localeCompare(b.lsp_name));
}

/**
 * Bulk + mixed-route: rates aren't comparable across different routes, so every
 * LSP is shown at LSP level (no lane). Assignment applies to all selected POs
 * with lane = null.
 */
export function lspLevelRows(directory: LspDirectoryEntry[]): UnmatchedLspRow[] {
  return directory
    .map((d) => ({
      lsp_account_id: d.lsp_account_id,
      vendor_relationship_id: d.vendor_relationship_id,
      lsp_name: d.lsp_name,
      lsp_logo: d.lsp_logo,
      rate_status: (d.has_rate_card
        ? 'rates_by_route'
        : 'no_rate_card') as UnmatchedRateStatus,
    }))
    .sort((a, b) => a.lsp_name.localeCompare(b.lsp_name));
}
