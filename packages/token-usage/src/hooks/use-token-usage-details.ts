'use client';

import { useQuery } from '@tanstack/react-query';

import { getTokenUsageDetails } from '../lib/token-usage-api';
import type {
  TokenProvider,
  TokenUsageDetailsResponse,
} from '../lib/token-usage-types';

interface UseTokenUsageDetailsOptions {
  dateFrom?: string;
  dateTo?: string;
  invoiceId?: string;
  provider?: TokenProvider;
  page?: number;
  limit?: number;
  enabled?: boolean;
}

export function useTokenUsageDetails(
  accountId: string | null | undefined,
  options?: UseTokenUsageDetailsOptions,
) {
  return useQuery<TokenUsageDetailsResponse>({
    queryKey: [
      'token-usage-details',
      accountId,
      options?.dateFrom ?? 'none',
      options?.dateTo ?? 'none',
      options?.invoiceId ?? 'none',
      options?.provider ?? 'all',
      options?.page ?? 1,
      options?.limit ?? 50,
    ],
    queryFn: () =>
      getTokenUsageDetails(accountId!, {
        dateFrom: options?.dateFrom,
        dateTo: options?.dateTo,
        invoiceId: options?.invoiceId,
        provider: options?.provider,
        page: options?.page,
        limit: options?.limit,
      }),
    enabled: Boolean(accountId) && (options?.enabled ?? true),
    placeholderData: (previousData) => previousData,
  });
}


