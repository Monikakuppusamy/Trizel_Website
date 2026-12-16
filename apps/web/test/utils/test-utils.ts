import { createMockSupabaseClient, createMockSupabaseQuery } from './supabase-mock';
import { createMockUser, createMockAuthUser } from './user-mock';
import {
  createMockAccount,
  createMockPersonalAccount,
  createMockTeamAccount,
  createMockLSPAccount,
} from './account-mock';
import { createMockPricingTier } from './pricing-mock';
import { createMockRateCard, createMockRateCardCharge } from './rate-card-mock';
import { createMockInvoice, createMockInvoiceLineItem } from './invoice-mock';
import { createMockSubcontractorRelationship } from './subcontractor-mock';

export * from './supabase-mock';
export * from './user-mock';
export * from './account-mock';
export * from './pricing-mock';
export * from './rate-card-mock';
export * from './invoice-mock';
export * from './subcontractor-mock';
export * from './render';

// Re-export all mock creators for convenience
export const mocks = {
  supabase: {
    client: createMockSupabaseClient,
    query: createMockSupabaseQuery,
  },
  user: {
    default: createMockUser,
    auth: createMockAuthUser,
  },
  account: {
    default: createMockAccount,
    personal: createMockPersonalAccount,
    team: createMockTeamAccount,
    lsp: createMockLSPAccount,
  },
  pricing: {
    tier: createMockPricingTier,
  },
  rateCard: {
    default: createMockRateCard,
    charge: createMockRateCardCharge,
  },
  invoice: {
    default: createMockInvoice,
    lineItem: createMockInvoiceLineItem,
  },
  subcontractor: {
    relationship: createMockSubcontractorRelationship,
  },
};