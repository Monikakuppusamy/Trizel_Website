import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  EDITABLE_STATUSES,
  TERMINAL_STATUSES,
  isStatusEditable,
  type EditableStatus,
  type TerminalStatus,
} from '../invoice-status';

/**
 * Phase 50 / Plan 50-18 — Status-gating helper for editable invoice
 * detail fields (D-02). Policy revised 2026-05-25.
 *
 * Constants + the pure isStatusEditable function live in
 * ../invoice-status.ts (client-safe) so client components can apply
 * the same policy. This file adds the DB-backed async check used at
 * the top of every server-action section save.
 *
 * WHY validated is editable (regression fix 2026-05-25): every Phase 50
 * section save calls rerunValidationSafe, which writes status='validated'
 * back onto the invoice when the math is clean. Treating 'validated' as
 * terminal meant a single edit that happened to match the rate card
 * locked the invoice immediately. Editability now ends only when the
 * user explicitly moves the invoice into Approved / Paid / Disputed.
 *
 * NOTE (CONTEXT.md resolved Q#2): the `invoice_status` enum has NO
 * value that means "denied" or "declined" — earlier discussions used
 * such a phrase, but it maps to `disputed` in this codebase. Do not
 * introduce a literal for a non-existent status anywhere in this file.
 */

// Re-export the shared client-safe primitives for callers that still
// import from this server-only module.
export {
  EDITABLE_STATUSES,
  TERMINAL_STATUSES,
  isStatusEditable,
  type EditableStatus,
  type TerminalStatus,
};

export interface InvoiceEditableCheck {
  isEditable: boolean;
  invoiceStatus: string;
  accountId: string | null;
  reason?: string;
}

/**
 * Async check that loads the invoice and applies the status gate.
 *
 * Used at the top of every Phase 50 section-save server action before any
 * permission checks. Returns `isEditable=false` (with a reason) for:
 *   - non-existent invoices
 *   - invoices in TERMINAL_STATUSES (approved/paid/disputed)
 *   - invoices with any status outside EDITABLE_STATUSES (defense in depth)
 *
 * Returns `isEditable=true` only when the invoice's status is in
 * EDITABLE_STATUSES.
 */
export async function checkInvoiceEditable(
  invoiceId: string,
): Promise<InvoiceEditableCheck> {
  const client = getSupabaseServerClient();

  const { data: invoice, error } = await client
    .from('invoices')
    .select('id, status, account_id')
    .eq('id', invoiceId)
    .single();

  if (error || !invoice) {
    return {
      isEditable: false,
      invoiceStatus: 'unknown',
      accountId: null,
      reason: 'Invoice not found',
    };
  }

  const status = invoice.status as string;

  if ((TERMINAL_STATUSES as readonly string[]).includes(status)) {
    return {
      isEditable: false,
      invoiceStatus: status,
      accountId: invoice.account_id,
      reason: `Invoice is ${status} and cannot be edited`,
    };
  }

  if (!(EDITABLE_STATUSES as readonly string[]).includes(status)) {
    return {
      isEditable: false,
      invoiceStatus: status,
      accountId: invoice.account_id,
      reason: `Invoice status ${status} is not editable`,
    };
  }

  return {
    isEditable: true,
    invoiceStatus: status,
    accountId: invoice.account_id,
  };
}
