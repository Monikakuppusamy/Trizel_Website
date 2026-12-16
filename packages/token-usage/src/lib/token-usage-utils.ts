import {
  type AiTokenUsageRow,
  type InvoiceRow,
  type TokenUsageEntry,
  type TokenUsageMonthlyBreakdown,
} from './token-usage-types';

const tokenNumberFormatter = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

export function formatTokenCount(value: number, options?: { compact?: boolean }) {
  if (!Number.isFinite(value)) {
    return '0';
  }

  if (options?.compact) {
    return `${tokenNumberFormatter.format(value)} tokens`;
  }

  return `${value.toLocaleString()} tokens`;
}

export function calculatePercentageChange(current: number, previous: number) {
  if (!previous) {
    return current > 0 ? 100 : 0;
  }

  return ((current - previous) / previous) * 100;
}

export function formatDateLabel(date: string | Date) {
  const target = typeof date === 'string' ? new Date(date) : date;
  return target.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function buildChartDataFromMonthlyBreakdown(
  breakdown: Record<string, TokenUsageMonthlyBreakdown>,
) {
  return Object.entries(breakdown)
    .sort(([a], [b]) => (a > b ? 1 : -1))
    .map(([month, data]) => {
      const parts = month.split('-').map(Number);
      const year = parts[0] ?? new Date().getFullYear();
      const monthIndex = parts[1] ?? 1;
      const date = new Date(year, monthIndex - 1, 1);
      return {
        name: date.toLocaleDateString(undefined, { month: 'short' }),
        label: date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' }),
        monthKey: month,
        input: data.inputTokens,
        output: data.outputTokens,
        total: data.totalTokens,
        inputTokens: data.inputTokens,
        outputTokens: data.outputTokens,
        totalTokens: data.totalTokens,
      };
    });
}

export function mapTokenUsageRecord(
  record: AiTokenUsageRow & { invoices?: Partial<InvoiceRow> | null },
): TokenUsageEntry {
  const invoiceData = record.invoices as {
    id?: string;
    invoice_number?: string | null;
    invoice_date?: string | null;
    total_amount?: number | null;
    currency?: string | null;
  } | null | undefined;

  return {
    id: record.id,
    accountId: record.account_id,
    invoiceId: record.invoice_id,
    provider: record.provider,
    modelName: record.model_name,
    inputTokens: record.input_tokens ?? 0,
    outputTokens: record.output_tokens ?? 0,
    totalTokens: record.total_tokens ?? 0,
    status: record.status,
    source: record.source,
    usesCustomApiKey: Boolean(record.uses_custom_api_key),
    processingTimestamp: record.processing_timestamp,
    createdAt: record.created_at,
    invoice: invoiceData
      ? {
          id: invoiceData.id ?? record.invoice_id ?? '',
          invoiceNumber: invoiceData.invoice_number ?? null,
          invoiceDate: invoiceData.invoice_date ?? null,
          totalAmount: invoiceData.total_amount ?? null,
          currency: invoiceData.currency ?? null,
        }
      : null,
  };
}

export function sumTokens(entries: TokenUsageEntry[]) {
  return entries.reduce(
    (acc, entry) => {
      acc.inputTokens += entry.inputTokens;
      acc.outputTokens += entry.outputTokens;
      acc.totalTokens += entry.totalTokens;
      return acc;
    },
    { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
  );
}


