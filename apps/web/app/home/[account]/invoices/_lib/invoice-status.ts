/**
 * Client-safe source of truth for the invoice editability policy.
 *
 * Both server actions and client components import from this file so
 * the status set never drifts between layers (the previous bug:
 * server EDITABLE_STATUSES = [received, processing, extracted,
 * pending_rate_card, validated, discrepancy_found] vs. client
 * hard-coded `status === 'processing'` only — surfaced 2026-05-25 when
 * Nagi reported the "Add line item" button missing on a validated
 * invoice even after the server-side policy fix landed).
 *
 * The server-only helper `check-invoice-editable.ts` re-exports these
 * constants + a DB-backed `checkInvoiceEditable` async check. Client
 * components should import from this file directly.
 *
 * Policy (revised 2026-05-25): only the three accounting terminal
 * states lock the invoice. Everything else stays editable until the
 * user explicitly moves the invoice into Approved / Paid / Disputed.
 */

export const EDITABLE_STATUSES = [
  'received',
  'processing',
  'extracted',
  'pending_rate_card',
  'validated',
  'discrepancy_found',
] as const;

export const TERMINAL_STATUSES = [
  'approved',
  'paid',
  'disputed',
] as const;

export type EditableStatus = (typeof EDITABLE_STATUSES)[number];
export type TerminalStatus = (typeof TERMINAL_STATUSES)[number];

/**
 * Pure-function status check usable from both server actions and client
 * components. Returns true for any status in EDITABLE_STATUSES, false
 * for null / undefined / unknown / terminal.
 */
export function isStatusEditable(
  status: string | null | undefined,
): boolean {
  if (!status) return false;
  return (EDITABLE_STATUSES as readonly string[]).includes(status);
}
