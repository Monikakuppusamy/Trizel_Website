import type { Tables } from '@kit/supabase/database';

export function createMockRateCard(
  overrides?: Partial<Tables<'rate_cards'>>,
): Tables<'rate_cards'> {
  return {
    id: 'test-rate-card-id',
    rate_card_id: 'RC-2024-001',
    account_id: 'test-account-id',
    vendor_account_id: null,
    name: 'Test Rate Card',
    effective_from: '2024-01-01',
    effective_to: '2024-12-31',
    incoterms: 'FOB',
    equipment_type: '20GP',
    cargo_type: 'General',
    currency: 'USD',
    approval_status: 'draft',
    approval_date: null,
    approved_by: null,
    rejection_reason: null,
    metadata: {},
    version: 1,
    subcontractor_source_account_id: null,
    subcontractor_relationship_id: null,
    markup_applied: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: 'test-user-id',
    updated_by: 'test-user-id',
    ...overrides,
  };
}

export function createMockRateCardCharge(
  overrides?: Partial<Tables<'rate_card_charges'>>,
): Tables<'rate_card_charges'> {
  return {
    id: 'test-charge-id',
    rate_card_id: 'test-rate-card-id',
    charge_code: 'OCEAN-FREIGHT',
    charge_amount: 1000,
    unit: 'container',
    min_charge: 0,
    max_charge: null,
    notes: null,
    metadata: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: 'test-user-id',
    updated_by: 'test-user-id',
    ...overrides,
  };
}