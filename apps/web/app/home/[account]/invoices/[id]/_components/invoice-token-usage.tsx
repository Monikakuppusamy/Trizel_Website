'use client';

import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Skeleton } from '@kit/ui/skeleton';
import { Brain, Zap, Sparkles, Cpu, Clock } from 'lucide-react';

interface TokenUsageData {
  id: string;
  provider: string | null;
  model_name: string | null;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  status: string | null;
  source: string | null;
  uses_custom_api_key: boolean;
  processing_timestamp: string;
}

interface InvoiceTokenUsageProps {
  invoiceId: string;
  accountId: string;
}

async function fetchInvoiceTokenUsage(accountId: string, invoiceId: string): Promise<TokenUsageData[]> {
  const response = await fetch(`/api/token-usage/${accountId}/details?invoiceId=${invoiceId}`);
  if (!response.ok) {
    throw new Error('Failed to fetch token usage');
  }
  const data = await response.json();
  return data.data || [];
}

function formatTokenCount(count: number): string {
  if (count >= 1_000_000) {
    return `${(count / 1_000_000).toFixed(1)}M`;
  }
  if (count >= 1_000) {
    return `${(count / 1_000).toFixed(1)}K`;
  }
  return count.toLocaleString();
}

function formatDateTime(dateString: string): string {
  return new Date(dateString).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getProviderColor(provider: string | null): string {
  switch (provider?.toLowerCase()) {
    case 'gemini':
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400';
    case 'claude':
      return 'bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400';
    case 'openai':
      return 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400';
    default:
      return 'bg-gray-100 text-gray-800 dark:bg-gray-900/30 dark:text-gray-400';
  }
}

export function InvoiceTokenUsage({ invoiceId, accountId }: InvoiceTokenUsageProps) {
  const { data: usageRecords, isLoading, error } = useQuery({
    queryKey: ['invoice-token-usage', accountId, invoiceId],
    queryFn: () => fetchInvoiceTokenUsage(accountId, invoiceId),
    staleTime: 60_000,
  });

  if (isLoading) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <Skeleton className="h-5 w-32" />
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            <Skeleton className="h-16 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error || !usageRecords || usageRecords.length === 0) {
    return (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Brain className="h-4 w-4 text-purple-500" />
            AI Processing
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-4 text-muted-foreground">
            <Brain className="h-8 w-8 mb-2 opacity-50" />
            <p className="text-xs">No AI token usage recorded</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  // Aggregate totals
  const totals = usageRecords.reduce(
    (acc, record) => ({
      input: acc.input + (record.input_tokens || 0),
      output: acc.output + (record.output_tokens || 0),
      total: acc.total + (record.total_tokens || 0),
    }),
    { input: 0, output: 0, total: 0 }
  );

  // Get unique providers and models used
  const providers = [...new Set(usageRecords.map((r) => r.provider).filter(Boolean))];
  const models = [...new Set(usageRecords.map((r) => r.model_name).filter(Boolean))];

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-purple-500" />
            AI Processing
          </span>
          <div className="flex gap-1">
            {providers.map((provider) => (
              <Badge
                key={provider}
                variant="secondary"
                className={`text-xs ${getProviderColor(provider)}`}
              >
                {provider}
              </Badge>
            ))}
          </div>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Token Summary */}
        <div className="grid grid-cols-3 gap-3">
          <div className="text-center p-2 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
            <Zap className="h-4 w-4 text-blue-500 mx-auto mb-1" />
            <div className="text-lg font-bold text-blue-600 dark:text-blue-400">
              {formatTokenCount(totals.input)}
            </div>
            <div className="text-xs text-muted-foreground">Input</div>
          </div>
          <div className="text-center p-2 bg-green-50 dark:bg-green-900/20 rounded-lg">
            <Sparkles className="h-4 w-4 text-green-500 mx-auto mb-1" />
            <div className="text-lg font-bold text-green-600 dark:text-green-400">
              {formatTokenCount(totals.output)}
            </div>
            <div className="text-xs text-muted-foreground">Output</div>
          </div>
          <div className="text-center p-2 bg-purple-50 dark:bg-purple-900/20 rounded-lg">
            <Brain className="h-4 w-4 text-purple-500 mx-auto mb-1" />
            <div className="text-lg font-bold text-purple-600 dark:text-purple-400">
              {formatTokenCount(totals.total)}
            </div>
            <div className="text-xs text-muted-foreground">Total</div>
          </div>
        </div>

        {/* Model Info */}
        {models.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Cpu className="h-3 w-3" />
            <span>Model{models.length > 1 ? 's' : ''}:</span>
            <span className="font-medium">{models.join(', ')}</span>
          </div>
        )}

        {/* Processing Records */}
        {usageRecords.length > 1 && (
          <div className="space-y-2 pt-2 border-t">
            <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
              <Clock className="h-3 w-3" />
              Processing History ({usageRecords.length} operations)
            </div>
            <div className="max-h-32 overflow-y-auto space-y-1">
              {usageRecords.map((record) => (
                <div
                  key={record.id}
                  className="flex items-center justify-between text-xs p-1.5 bg-muted/50 rounded"
                >
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-[10px] px-1">
                      {record.source || 'unknown'}
                    </Badge>
                    <span className="text-muted-foreground">
                      {formatDateTime(record.processing_timestamp)}
                    </span>
                  </div>
                  <span className="font-medium">
                    {formatTokenCount(record.total_tokens || 0)} tokens
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom API Key indicator */}
        {usageRecords.some((r) => r.uses_custom_api_key) && (
          <div className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
            <Badge variant="outline" className="text-[10px] bg-amber-50 dark:bg-amber-900/20">
              Custom API Key
            </Badge>
            <span>Using your own API key</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
