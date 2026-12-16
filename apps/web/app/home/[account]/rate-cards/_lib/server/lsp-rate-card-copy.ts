// The columns of an LSP rate card that are copied into the card assigned to a customer.
//
// This is not a 'use server' file on purpose: the copy is a plain function, so it can be unit tested
// and shared by both assign actions in lsp-rate-card-actions.ts.
//
// The database guard on public.rate_cards (BEFORE INSERT, signed-in sessions) accepts only a fresh
// draft: approval_status draft, no submitted_at, approved_at, rejected_at, rejection_reason or
// approval_notes, and an approval_type that is empty or 'submitted'. A card that was submitted under
// older functions carries approval_type 'under_review' (and a rejected one carries rejected_at and
// rejection_reason), so spreading the original row into the insert gets the copy refused. The fields
// below are therefore taken out of the copy and set to the values the guard permits.

// The same guard checks the relationship columns of the new row against the inserter. With a
// vendor_relationship_id it asks for a relationship whose shipper account is the new card's account_id, and with a
// partner_relationship_id for one whose primary LSP account is that account_id and whose partner is the caller. The copy
// is a card in the customer's account (account_id) that the LSP owns (vendor_account_id), outside any vendor or partner
// relationship, and the original's relationship belongs to the original card, so the copy would be refused (42501)
// if it kept either id. Both are reset to null here, which is the branch the guard admits for an LSP-owned card: the
// inserter has a role on vendor_account_id. The copy is therefore never a vendor card or a partner card; the page
// then treats the LSP account as its owning party. Partner cards have their own assign path in lsp-rate-card-actions.ts.

// Left out of the copy: generated and system columns, and every approval column (reset below).
const COLUMNS_NOT_COPIED = [
  'id',
  'created_at',
  'updated_at',
  'last_modified',
  'rate_card_prefix',
  'rate_card_date',
  'approval_status',
  'approval_type',
  'is_active',
  'submitted_at',
  'approved_at',
  'rejected_at',
  'rejection_reason',
  'approval_notes',
] as const;

// What a card that starts fresh for the customer holds in those columns.
export const FRESH_DRAFT_APPROVAL_FIELDS = {
  approval_status: 'draft',
  approval_type: null,
  is_active: false,
  submitted_at: null,
  approved_at: null,
  rejected_at: null,
  rejection_reason: null,
  approval_notes: null,
} as const;

// The relationship columns of the copy: none. See the note above.
export const NO_RELATIONSHIP_FIELDS = {
  vendor_relationship_id: null,
  partner_relationship_id: null,
} as const;

/**
 * The part of the insert for the customer's copy that comes from the original card: its data columns
 * as they are, the approval columns as a fresh draft and the vendor and partner relationship columns reset. The caller adds the identity columns
 * (rate_card_id, account_id, vendor_account_id, vendor_name, parent/source, created_by, updated_by).
 */
export function customerRateCardCopyFields(
  originalRateCard: Record<string, unknown>,
): Record<string, unknown> {
  const copied: Record<string, unknown> = { ...originalRateCard };

  for (const column of COLUMNS_NOT_COPIED) {
    delete copied[column];
  }

  return { ...copied, ...FRESH_DRAFT_APPROVAL_FIELDS, ...NO_RELATIONSHIP_FIELDS };
}

/** What the user is told when the copy for a customer is refused because the card belongs to another vendor account. */
export const OTHER_VENDOR_CARD_MESSAGE =
  'This rate card belongs to another vendor account, so it cannot be assigned to a customer from this account. Open it from the account that owns it to assign it.';

/**
 * The message for a failed assignment. The insert of the copy links it to the original card (parent_rate_card_id), and
 * validate_rate_card_ownership then sets the copy's vendor_account_id to the original's. When the original's vendor
 * account is not the assigning LSP account, the insert guard on public.rate_cards refuses the stored row (42501): the
 * copy would sit under another vendor. That refusal is kept, and the user gets a sentence instead of the database
 * error. Hiding such cards from the assign screen is a later change. Any other error keeps its own message.
 */
export function assignFailureMessage(
  error: { code?: string | null; message?: string | null },
  originalVendorAccountId: string | null | undefined,
  lspAccountId: string,
): string {
  if (
    error.code === '42501' &&
    !!originalVendorAccountId &&
    originalVendorAccountId !== lspAccountId
  ) {
    return OTHER_VENDOR_CARD_MESSAGE;
  }

  return error.message || 'The rate card could not be assigned';
}
