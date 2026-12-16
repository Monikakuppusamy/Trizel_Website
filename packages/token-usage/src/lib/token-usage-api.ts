import type {
  TokenProvider,
  TokenUsageDetailsResponse,
  TokenUsageEntry,
  TokenUsageExportFormat,
  TokenUsageHistoryPeriod,
  TokenUsageHistoryResponse,
  TokenUsageSummary,
  TokenUsageTimeRange,
} from './token-usage-types';
import { mapTokenUsageRecord } from './token-usage-utils';

interface RequestOptions {
  signal?: AbortSignal;
}

async function parseJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Failed to fetch token usage data');
  }

  return response.json();
}

export async function getTokenUsage(
  accountId: string,
  params?: { timeRange?: TokenUsageTimeRange } & RequestOptions,
): Promise<TokenUsageSummary> {
  const searchParams = new URLSearchParams();
  if (params?.timeRange) {
    searchParams.set('timeRange', params.timeRange);
  }

  const response = await fetch(
    `/api/token-usage/${accountId}?${searchParams.toString()}`,
    { signal: params?.signal },
  );

  return parseJson<TokenUsageSummary>(response);
}

export async function getTokenUsageHistory(
  accountId: string,
  params?: {
    period?: TokenUsageHistoryPeriod;
    provider?: TokenProvider;
    page?: number;
    limit?: number;
  } & RequestOptions,
): Promise<TokenUsageHistoryResponse> {
  const searchParams = new URLSearchParams();
  if (params?.period) searchParams.set('period', params.period);
  if (params?.provider) searchParams.set('provider', params.provider);
  if (params?.page) searchParams.set('page', params.page.toString());
  if (params?.limit) searchParams.set('limit', params.limit.toString());

  const response = await fetch(
    `/api/token-usage/${accountId}/history?${searchParams.toString()}`,
    { signal: params?.signal },
  );

  const payload = await parseJson<{
    data: (TokenUsageEntry | (TokenUsageEntry & { invoices?: any }))[];
    pagination: TokenUsageHistoryResponse['pagination'];
    breakdown: TokenUsageHistoryResponse['breakdown'];
  }>(response);

  return {
    ...payload,
    data: payload.data.map((record) =>
      'inputTokens' in record ? (record as TokenUsageEntry) : mapTokenUsageRecord(record as any),
    ),
  };
}

export async function getTokenUsageDetails(
  accountId: string,
  params?: {
    dateFrom?: string;
    dateTo?: string;
    invoiceId?: string;
    provider?: TokenProvider;
    page?: number;
    limit?: number;
  } & RequestOptions,
): Promise<TokenUsageDetailsResponse> {
  const searchParams = new URLSearchParams();
  if (params?.dateFrom) searchParams.set('dateFrom', params.dateFrom);
  if (params?.dateTo) searchParams.set('dateTo', params.dateTo);
  if (params?.invoiceId) searchParams.set('invoiceId', params.invoiceId);
  if (params?.provider) searchParams.set('provider', params.provider);
  if (params?.page) searchParams.set('page', params.page.toString());
  if (params?.limit) searchParams.set('limit', params.limit.toString());

  const response = await fetch(
    `/api/token-usage/${accountId}/details?${searchParams.toString()}`,
    { signal: params?.signal },
  );

  const payload = await parseJson<{
    data: (TokenUsageEntry | (TokenUsageEntry & { invoices?: any }))[];
    pagination: TokenUsageDetailsResponse['pagination'];
  }>(response);

  return {
    ...payload,
    data: payload.data.map((record) =>
      'inputTokens' in record ? (record as TokenUsageEntry) : mapTokenUsageRecord(record as any),
    ),
  };
}

export async function exportTokenUsage(
  accountId: string,
  params: {
    format: TokenUsageExportFormat;
    dateFrom?: string;
    dateTo?: string;
    invoiceId?: string;
    provider?: TokenProvider;
  } & RequestOptions,
) {
  const searchParams = new URLSearchParams();
  searchParams.set('format', params.format);
  if (params.dateFrom) searchParams.set('dateFrom', params.dateFrom);
  if (params.dateTo) searchParams.set('dateTo', params.dateTo);
  if (params.invoiceId) searchParams.set('invoiceId', params.invoiceId);
  if (params.provider) searchParams.set('provider', params.provider);

  const response = await fetch(
    `/api/token-usage/${accountId}/export?${searchParams.toString()}`,
    { signal: params.signal },
  );

  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || 'Failed to export token usage data');
  }

  const contentDisposition = response.headers.get('Content-Disposition') ?? '';
  const filenameMatch = contentDisposition.match(/filename="(.+)"/);
  const filename = filenameMatch ? filenameMatch[1] : `token-usage-${params.format}`;

  // TRZ-359: set when the export stopped at its row limit with more rows matching; the value is the rows written.
  const truncatedAt = response.headers.get('X-Export-Truncated');

  return {
    filename,
    blob: await response.blob(),
    truncatedAt: truncatedAt === null ? null : Number(truncatedAt),
  };
}



