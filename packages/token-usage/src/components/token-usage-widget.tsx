'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Skeleton } from '@kit/ui/skeleton';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Brain, Zap, Sparkles, TrendingUp, TrendingDown, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';

import { useTokenUsage } from '../hooks/use-token-usage';
import { useTokenUsageHistory } from '../hooks/use-token-usage-history';
import type { TokenUsageTimeRange } from '../lib/token-usage-types';
import { formatTokenCount, buildChartDataFromMonthlyBreakdown } from '../lib/token-usage-utils';

interface TokenUsageWidgetProps {
  accountId: string;
  accountSlug?: string;
  showDetailsButton?: boolean;
  timeRange?: TokenUsageTimeRange;
  adminView?: boolean;
  className?: string;
}

export function TokenUsageWidget({
  accountId,
  accountSlug,
  showDetailsButton = true,
  timeRange: initialTimeRange = 'month',
  adminView = false,
  className,
}: TokenUsageWidgetProps) {
  const [timeRange, setTimeRange] = useState<TokenUsageTimeRange>(initialTimeRange);

  const { data: summary, isLoading: summaryLoading, error: summaryError } = useTokenUsage(
    accountId,
    { timeRange }
  );

  const { data: history, isLoading: historyLoading } = useTokenUsageHistory(
    accountId,
    { period: 'month', limit: 30 }
  );

  const chartData = (history as { breakdown?: { monthly?: Record<string, { inputTokens: number; outputTokens: number; totalTokens: number; count: number }> } })?.breakdown?.monthly
    ? buildChartDataFromMonthlyBreakdown((history as { breakdown: { monthly: Record<string, { inputTokens: number; outputTokens: number; totalTokens: number; count: number }> } }).breakdown.monthly)
    : [];

  if (summaryLoading) {
    return (
      <Card className={className}>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-8 w-24" />
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-8 w-20" />
              </div>
            ))}
          </div>
          <Skeleton className="h-32 w-full" />
        </CardContent>
      </Card>
    );
  }

  if (summaryError || !summary) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Brain className="h-5 w-5 text-purple-500" />
            AI Token Usage
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
            <Brain className="h-12 w-12 mb-4 opacity-50" />
            <p className="text-sm">No token usage data available</p>
            <p className="text-xs mt-1">Token usage will appear here as invoices are processed</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  const getChangeIndicator = (change: number) => {
    if (change > 0) {
      return (
        <span className="flex items-center text-xs text-orange-600">
          <TrendingUp className="h-3 w-3 mr-1" />
          +{change.toFixed(1)}%
        </span>
      );
    }
    if (change < 0) {
      return (
        <span className="flex items-center text-xs text-green-600">
          <TrendingDown className="h-3 w-3 mr-1" />
          {change.toFixed(1)}%
        </span>
      );
    }
    return <span className="text-xs text-muted-foreground">No change</span>;
  };

  const timeRangeLabels: Record<TokenUsageTimeRange, string> = {
    '24h': 'Last 24 Hours',
    'week': 'Last 7 Days',
    'month': 'This Month',
  };
  const timeRangeLabel = timeRangeLabels[timeRange];

  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Brain className="h-5 w-5 text-purple-500" />
            AI Token Usage
          </CardTitle>
          <Select value={timeRange} onValueChange={(v) => setTimeRange(v as TokenUsageTimeRange)}>
            <SelectTrigger className="w-[130px] h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="24h">Last 24 Hours</SelectItem>
              <SelectItem value="week">Last 7 Days</SelectItem>
              <SelectItem value="month">This Month</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <p className="text-xs text-muted-foreground">{timeRangeLabel}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Token Metrics */}
        <div className="grid grid-cols-3 gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Zap className="h-3 w-3 text-blue-500" />
              Input
            </div>
            <div className="text-lg font-bold text-blue-600">
              {formatTokenCount(summary.current.inputTokens)}
            </div>
            {getChangeIndicator(summary.change.inputTokens)}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Sparkles className="h-3 w-3 text-green-500" />
              Output
            </div>
            <div className="text-lg font-bold text-green-600">
              {formatTokenCount(summary.current.outputTokens)}
            </div>
            {getChangeIndicator(summary.change.outputTokens)}
          </div>

          <div className="space-y-1">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Brain className="h-3 w-3 text-purple-500" />
              Total
            </div>
            <div className="text-lg font-bold text-purple-600">
              {formatTokenCount(summary.current.totalTokens)}
            </div>
            {getChangeIndicator(summary.change.totalTokens)}
          </div>
        </div>

        {/* Chart */}
        {!historyLoading && chartData.length > 0 && (
          <div className="h-32">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 5, right: 5, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  stroke="var(--muted-foreground)"
                />
                <YAxis
                  tick={{ fontSize: 10 }}
                  stroke="var(--muted-foreground)"
                  tickFormatter={(v) => formatTokenCount(v)}
                />
                <Tooltip
                  formatter={(value: number) => [formatTokenCount(value), '']}
                  contentStyle={{
                    backgroundColor: 'var(--popover)',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    fontSize: '12px'
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="input"
                  stroke="#3b82f6"
                  strokeWidth={2}
                  dot={false}
                  name="Input"
                />
                <Line
                  type="monotone"
                  dataKey="output"
                  stroke="#22c55e"
                  strokeWidth={2}
                  dot={false}
                  name="Output"
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Comparison with previous period */}
        <div className="flex items-center justify-between pt-2 border-t">
          <div className="text-xs text-muted-foreground">
            Previous period: {formatTokenCount(summary.previous.totalTokens)} tokens
          </div>
          {showDetailsButton && accountSlug && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" asChild>
              <Link href={`/home/${accountSlug}/usage`}>
                View Details
                <ExternalLink className="h-3 w-3 ml-1" />
              </Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
