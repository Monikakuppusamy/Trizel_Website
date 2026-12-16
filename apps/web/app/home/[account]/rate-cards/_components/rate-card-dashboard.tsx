'use client';

import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { RateCardFilterSection } from './rate-card-filter-section';
import { RateCardList } from './rate-card-list';

interface FilterState {
  search: string;
  status: string[];
  carriers: string[];
  serviceTypes: string[];
  currencies: string[];
  dateRange: {
    from: string;
    to: string;
  };
  effectiveDate: {
    from: string;
    to: string;
  };
}

interface RateCard {
  id: string;
  rate_card_name: string;
  carrier_id: string;
  service_type_id: string;
  currency_id: string;
  effective_from: string;
  effective_to: string | null;
  created_at: string;
  updated_at: string;
  carrier: { 
    id: string;
    carrier_name: string; 
    carrier_code: string;
  } | null;
  service_type: { 
    id: string;
    service_type: string; 
  } | null;
  currency: { 
    id: string;
    currency_code: string; 
  } | null;
  lane_pairs_count?: number;
  charge_mappings_count?: number;
}

interface RateCardDashboardProps {
  accountId: string;
  accountSlug: string;
  accountName: string;
  initialRateCards: RateCard[];
  totalCount: number;
  carriers: Array<{ id: string; carrier_name: string; carrier_code: string }>;
  serviceTypes: Array<{ id: string; service_type: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
}

export function RateCardDashboard({ 
  accountId,
  accountSlug, 
  accountName, 
  initialRateCards,
  totalCount,
  carriers,
  serviceTypes,
  currencies
}: RateCardDashboardProps) {
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    status: [],
    carriers: [],
    serviceTypes: [],
    currencies: [],
    dateRange: { from: '', to: '' },
    effectiveDate: { from: '', to: '' },
  });

  const handleFiltersChange = (newFilters: FilterState) => {
    setFilters(newFilters);
    // In a real implementation, this would trigger a server-side refetch
    // For now, filtering is handled client-side in RateCardList
  };

  // Calculate filtered count (this is approximate since we're doing client-side filtering)
  const filteredCount = initialRateCards.length; // This would be calculated based on actual filters in production

  return (
    <div className="animate-in fade-in flex flex-col space-y-6 pb-36 duration-500">
      {/* Filters and Search */}
      <RateCardFilterSection
        {...{
          onFiltersChange: handleFiltersChange,
          totalRateCards: totalCount,
          filteredCount,
          carriers,
          serviceTypes,
          currencies,
        } as any}
      />

      {/* Rate Cards List */}
      <Card>
        <CardHeader>
          <CardTitle>All Rate Cards</CardTitle>
          <CardDescription>
            Complete list of freight rate cards for {accountName}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RateCardList
            {...{
              rateCards: initialRateCards,
              accountSlug,
              filters,
              carriers,
              serviceTypes,
              currencies,
            } as any}
          />
        </CardContent>
      </Card>
    </div>
  );
} 