import type { Tables } from '@kit/supabase/database';

export function createMockSubcontractorRelationship(
  overrides?: Partial<Tables<'subcontractor_relationships'>>,
): Tables<'subcontractor_relationships'> {
  return {
    id: 'test-subcontractor-relationship-id',
    primary_account_id: 'test-primary-lsp-id',
    subcontractor_account_id: 'test-subcontractor-id',
    status: 'active',
    markup_percentage: 20,
    markup_type: 'percentage',
    effective_from: new Date().toISOString(),
    effective_to: null,
    metadata: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: 'test-user-id',
    updated_by: 'test-user-id',
    ...overrides,
  };
}

export function createMockSubcontractorInvitation(
  overrides?: Partial<Tables<'subcontractor_invitations'>>,
): Tables<'subcontractor_invitations'> {
  return {
    id: 'test-invitation-id',
    primary_account_id: 'test-primary-lsp-id',
    email: 'subcontractor@example.com',
    company_name: 'Test Subcontractor Co',
    markup_percentage: 15,
    markup_type: 'percentage',
    status: 'pending',
    invite_token: 'test-token-123',
    expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    accepted_at: null,
    accepted_by: null,
    rejected_at: null,
    rejected_by: null,
    rejection_reason: null,
    personal_message: 'Looking forward to working with you!',
    metadata: {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    created_by: 'test-user-id',
    updated_by: 'test-user-id',
    ...overrides,
  };
}