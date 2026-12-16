import type { Tables } from '@kit/supabase/database';

export type AiTokenUsageRow = Tables<'ai_token_usage'>;
export type InvoiceRow = Tables<'invoices'>;

export type TokenProvider = AiTokenUsageRow['provider'];

export interface TokenUsageEntry {
  id: string;
  accountId: string;
  invoiceId: string | null;
  provider: TokenProvider | null;
  modelName: string | null;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  status: AiTokenUsageRow['status'] | null;
  source: AiTokenUsageRow['source'] | null;
  usesCustomApiKey: boolean;
  processingTimestamp: string;
  createdAt: string;
  invoice?: {
    id: string;
    invoiceNumber: string | null;
    invoiceDate: string | null;
    totalAmount: number | null;
    currency: string | null;
  } | null;
}

export interface TokenUsageSummary {
  current: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    period: {
      start: string;
      end: string;
    };
  };
  previous: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    period: {
      start: string;
      end: string;
    };
  };
  change: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  breakdown: {
    input: number;
    output: number;
  };
  /** TRZ-359 · true when a period had more usage rows than one request reads: the totals are lower bounds. */
  truncated?: boolean;
}

export interface TokenUsagePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface TokenUsageMonthlyBreakdown {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  count: number;
}

export interface TokenUsageProviderBreakdown {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  count: number;
}

export interface TokenUsageHistoryResponse {
  data: TokenUsageEntry[];
  pagination: TokenUsagePagination;
  breakdown: {
    monthly: Record<string, TokenUsageMonthlyBreakdown>;
    byProvider: Record<string, TokenUsageProviderBreakdown>;
  };
}

export interface TokenUsageDetailsResponse {
  data: TokenUsageEntry[];
  pagination: TokenUsagePagination;
}

export type TokenUsageTimeRange = '24h' | 'week' | 'month';
export type TokenUsageHistoryPeriod = 'month' | 'year' | 'all';
export type TokenUsageExportFormat = 'json' | 'csv' | 'excel';


