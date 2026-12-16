'use client';

import { RateCardListWithVendorClient } from './rate-card-list-with-vendor-client';

interface RateCard {
  id: string;
  rate_card_id: string;
  rate_card_name: string;
  vendor_account_id?: string;
  vendor_account?: {
    id: string;
    name: string;
    account_type: string;
  };
  lane_pairs: Array<{ count: number }>;
  // ... other fields
}

interface RateCardListWithComparisonProps {
  rateCards: RateCard[];
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  noResultsMessage: {
    title: string;
    description: string;
    showCreateButton: boolean;
  };
  showingFilteredResults: boolean;
  isVendor?: boolean;
  vendorAccountId?: string | null;
  lspAccountId?: string;
}

export function RateCardListWithComparison(props: RateCardListWithComparisonProps) {
  // Simply render the regular list - comparison is now handled via dedicated page
  return <RateCardListWithVendorClient {...(props as any)} />;
}