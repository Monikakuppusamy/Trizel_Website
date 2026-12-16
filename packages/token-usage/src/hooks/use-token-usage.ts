'use client';

import { useQuery } from '@tanstack/react-query';

import { getTokenUsage } from '../lib/token-usage-api';
import type { TokenUsageSummary, TokenUsageTimeRange } from '../lib/token-usage-types';

interface UseTokenUsageOptions {
  timeRange?: TokenUsageTimeRange;
  enabled?: boolean;
  refetchInterval?: number | false;
}

export function useTokenUsage(
  accountId: string | null | undefined,
  options?: UseTokenUsageOptions,
) {
  return useQuery<TokenUsageSummary>({
    queryKey: ['token-usage-summary', accountId, options?.timeRange ?? 'month'],
    queryFn: () =>
      getTokenUsage(accountId!, {
        timeRange: options?.timeRange,
      }),
    enabled: Boolean(accountId) && (options?.enabled ?? true),
    refetchInterval: options?.refetchInterval ?? 60_000,
  });
}



