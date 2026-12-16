import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  FRESH_DRAFT_APPROVAL_FIELDS,
  NO_RELATIONSHIP_FIELDS,
  OTHER_VENDOR_CARD_MESSAGE,
  assignFailureMessage,
  customerRateCardCopyFields,
} from '../lsp-rate-card-copy';

// A card that was submitted under older functions and then rejected: it carries every approval column
// the insert guard on public.rate_cards (20261127150000) refuses on a new row.
const submittedAndRejectedOriginal = {
  id: 'rc-1',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-02T00:00:00Z',
  last_modified: '2026-01-02T00:00:00Z',
  rate_card_prefix: 'LSP',
  rate_card_date: '2026-01-01',
  rate_card_id: 'LSP-ABC-001',
  rate_card_name: 'Air export Q1',
  base_currency: 'USD',
  effective_from: '2026-01-01',
  effective_to: '2026-12-31',
  approval_status: 'rejected',
  approval_type: 'under_review',
  is_active: true,
  submitted_at: '2026-01-03T00:00:00Z',
  approved_at: '2026-01-04T00:00:00Z',
  rejected_at: '2026-01-05T00:00:00Z',
  rejection_reason: 'rates too high',
  approval_notes: 'please revise',
  approval_metadata: null,
};

describe('customerRateCardCopyFields', () => {
  it('starts every approval column fresh, with the values the insert guard permits', () => {
    const copy = customerRateCardCopyFields(submittedAndRejectedOriginal);

    // The guard: approval_status null or draft; submitted_at, approved_at, rejected_at,
    // rejection_reason and approval_notes null; approval_type null or 'submitted'.
    expect(copy.approval_status).toBe('draft');
    expect(copy.submitted_at).toBeNull();
    expect(copy.approved_at).toBeNull();
    expect(copy.rejected_at).toBeNull();
    expect(copy.rejection_reason).toBeNull();
    expect(copy.approval_notes).toBeNull();
    expect(copy.approval_type === null || copy.approval_type === 'submitted').toBe(true);
    expect(copy.is_active).toBe(false);
  });

  it('does not carry approval_type under_review from the original', () => {
    expect(customerRateCardCopyFields(submittedAndRejectedOriginal).approval_type).not.toBe(
      'under_review',
    );
  });

  it('keeps the data columns and drops the generated and system ones', () => {
    const copy = customerRateCardCopyFields(submittedAndRejectedOriginal);

    expect(copy.rate_card_name).toBe('Air export Q1');
    expect(copy.base_currency).toBe('USD');
    expect(copy.effective_from).toBe('2026-01-01');
    expect(copy.effective_to).toBe('2026-12-31');

    for (const column of [
      'id',
      'created_at',
      'updated_at',
      'last_modified',
      'rate_card_prefix',
      'rate_card_date',
    ]) {
      expect(copy).not.toHaveProperty(column);
    }
  });

  it('gives the same approval fields whatever the original held', () => {
    const fromDraft = customerRateCardCopyFields({ rate_card_name: 'x', approval_status: 'draft' });
    const fromApproved = customerRateCardCopyFields({
      rate_card_name: 'x',
      approval_status: 'approved',
      approval_type: 'submitted',
      approved_at: '2026-02-01T00:00:00Z',
    });

    for (const [key, value] of Object.entries(FRESH_DRAFT_APPROVAL_FIELDS)) {
      expect(fromDraft[key]).toBe(value);
      expect(fromApproved[key]).toBe(value);
    }
  });

  it('resets the vendor and partner relationship, so the insert guard\'s relationship checks do not refuse the copy', () => {
    // The guard (20261127150000) accepts a vendor_relationship_id only for a relationship whose shipper account is the
    // new card's account, and a partner_relationship_id only for the caller's own partner relationship. The original's
    // relationship is neither for the customer's copy.
    const vendorCard = customerRateCardCopyFields({
      ...submittedAndRejectedOriginal,
      vendor_relationship_id: 'vr-1',
      partner_relationship_id: null,
    });
    const partnerCard = customerRateCardCopyFields({
      ...submittedAndRejectedOriginal,
      vendor_relationship_id: null,
      partner_relationship_id: 'pr-1',
    });
    const bothCard = customerRateCardCopyFields({
      ...submittedAndRejectedOriginal,
      vendor_relationship_id: 'vr-1',
      partner_relationship_id: 'pr-1',
    });

    for (const copy of [vendorCard, partnerCard, bothCard]) {
      expect(copy.vendor_relationship_id).toBeNull();
      expect(copy.partner_relationship_id).toBeNull();
      expect(copy).toMatchObject(NO_RELATIONSHIP_FIELDS);
    }
  });

  it('does not change the original row', () => {
    const original = { ...submittedAndRejectedOriginal };
    customerRateCardCopyFields(original);
    expect(original).toEqual(submittedAndRejectedOriginal);
  });
});

describe('both assign-to-customer actions build the insert through the copy helper', () => {
  const source = readFileSync(resolve(__dirname, '../lsp-rate-card-actions.ts'), 'utf8');

  it('spreads the helper at both rate_cards inserts and never the raw original', () => {
    expect(source.match(/\.\.\.customerRateCardCopyFields\(/g)?.length).toBe(2);
    expect(source).not.toMatch(/\.\.\.rateCardData/);
    expect(source).not.toMatch(/\.\.\.originalRateCard/);
  });
});

describe('assignFailureMessage', () => {
  const LSP = '11111111-1111-4111-8111-111111111111';
  const OTHER_VENDOR = '22222222-2222-4222-8222-222222222222';
  const guardRefusal = {
    code: '42501',
    message: 'you are not entitled to create a rate card for this account and relationship',
  };

  it('explains a refusal for a card whose vendor account is not the assigning LSP', () => {
    expect(assignFailureMessage(guardRefusal, OTHER_VENDOR, LSP)).toBe(OTHER_VENDOR_CARD_MESSAGE);
    expect(OTHER_VENDOR_CARD_MESSAGE).not.toMatch(/42501|entitled|relationship/);
  });

  it('keeps the database message for a refusal on a card that has no vendor account or the LSP\'s own', () => {
    expect(assignFailureMessage(guardRefusal, null, LSP)).toBe(guardRefusal.message);
    expect(assignFailureMessage(guardRefusal, LSP, LSP)).toBe(guardRefusal.message);
  });

  it('keeps the message of any other error, even on a card of another vendor account', () => {
    expect(assignFailureMessage({ code: '23505', message: 'duplicate key' }, OTHER_VENDOR, LSP)).toBe('duplicate key');
    expect(assignFailureMessage({}, OTHER_VENDOR, LSP)).toBe('The rate card could not be assigned');
  });
});

describe('assignRateCardsToCustomersAction reports the refusal through the helper', () => {
  const source = readFileSync(resolve(__dirname, '../lsp-rate-card-actions.ts'), 'utf8');

  it('builds the per-assignment error with assignFailureMessage, not the raw database message', () => {
    expect(source).toMatch(/error: assignFailureMessage\(error, originalRateCard\.vendor_account_id, data\.lspAccountId\)/);
  });
});
