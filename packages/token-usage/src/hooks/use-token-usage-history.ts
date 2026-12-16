'use client';

import { useQuery } from '@tanstack/react-query';

import { getTokenUsageHistory } from '../lib/token-usage-api';
import type {
  TokenProvider,
  TokenUsageHistoryPeriod,
  TokenUsageHistoryResponse,
} from '../lib/token-usage-types';

interface UseTokenUsageHistoryOptions {
  period?: TokenUsageHistoryPeriod;
  provider?: TokenProvider;
  page?: number;
  limit?: number;
  enabled?: boolean;
}

export function useTokenUsageHistory(
  accountId: string | null | undefined,
  options?: UseTokenUsageHistoryOptions,
) {
  return useQuery<TokenUsageHistoryResponse>({
    queryKey: [
      'token-usage-history',
      accountId,
      options?.period ?? 'month',
      options?.provider ?? 'all',
      options?.page ?? 1,
      options?.limit ?? 50,
    ],
    queryFn: () =>
      getTokenUsageHistory(accountId!, {
        period: options?.period,
        provider: options?.provider,
        page: options?.page,
        limit: options?.limit,
      }),
    enabled: Boolean(accountId) && (options?.enabled ?? true),
    placeholderData: (previousData) => previousData,
  });
}



