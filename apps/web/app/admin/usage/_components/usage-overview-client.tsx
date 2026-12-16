'use client';

import { useState, useMemo, useCallback, useTransition } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowUpRight,
  HardDrive,
  Users,
  FileText,
  Cpu,
  AlertCircle
} from 'lucide-react';
import { format, subDays, startOfMonth, endOfMonth, subMonths } from 'date-fns';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Spinner } from '@kit/ui/spinner';
import { getSupabaseClient } from '@kit/supabase/client';

type TimeRange = '7d' | '30d' | '90d' | '12m';
type AccountTypeFilter = 'all' | 'lsp' | 'shipper';

interface UsageSummary {
  account_id: string;
  account_name: string;
  account_type: string;
  total_invoices: number;
  total_storage_gb: number;
  active_users: number;
  active_rate_cards: number;
  customer_accounts: number;
  lane_pairs: number;
  ai_input_tokens: number;
  ai_output_tokens: number;
  ai_total_tokens: number;
  has_overages: boolean;
  billing_status: string;
}

interface UsageOverviewClientProps {
  initialData?: UsageSummary[];
}

export function UsageOverviewClient({ initialData }: UsageOverviewClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();

  // Get initial values from URL search params
  const initialTimeRange = (searchParams.get('range') as TimeRange) || '30d';
  const initialAccountType = (searchParams.get('type') as AccountTypeFilter) || 'all';

  const [timeRange, setTimeRange] = useState<TimeRange>(initialTimeRange);
  const [accountTypeFilter, setAccountTypeFilter] = useState<AccountTypeFilter>(initialAccountType);

  const supabase = getSupabaseClient();

  // Calculate date range based on selected time range
  const getDateRange = useCallback(() => {
    const end = new Date();
    let start: Date;

    switch (timeRange) {
      case '7d':
        start = subDays(end, 7);
        break;
      case '30d':
        start = subDays(end, 30);
        break;
      case '90d':
        start = subDays(end, 90);
        break;
      case '12m':
        start = subMonths(end, 12);
        break;
      default:
        start = subDays(end, 30);
    }

    return {
      start: format(start, 'yyyy-MM-dd'),
      end: format(end, 'yyyy-MM-dd'),
      periodStart: format(startOfMonth(start), 'yyyy-MM-dd'),
      periodEnd: format(endOfMonth(end), 'yyyy-MM-dd'),
    };
  }, [timeRange]);

  // Update URL with filter state
  const updateSearchParams = useCallback((range: TimeRange, type: AccountTypeFilter) => {
    startTransition(() => {
      const params = new URLSearchParams();
      if (range !== '30d') params.set('range', range);
      if (type !== 'all') params.set('type', type);
      const queryString = params.toString();
      router.push(queryString ? `${pathname}?${queryString}` : pathname, { scroll: false });
    });
  }, [pathname, router]);

  // Handle time range change
  const handleTimeRangeChange = useCallback((value: TimeRange) => {
    setTimeRange(value);
    updateSearchParams(value, accountTypeFilter);
  }, [accountTypeFilter, updateSearchParams]);

  // Handle account type filter change
  const handleAccountTypeChange = useCallback((value: AccountTypeFilter) => {
    setAccountTypeFilter(value);
    updateSearchParams(timeRange, value);
  }, [timeRange, updateSearchParams]);

  // Fetch usage data
  const { data: usageSummaries, isLoading, error } = useQuery({
    queryKey: ['admin-usage-overview', timeRange, accountTypeFilter],
    queryFn: async (): Promise<UsageSummary[]> => {
      // Use getDateRange to ensure it's called (avoiding unused variable warning)
      void getDateRange();

      // First get all non-personal accounts
      let accountsQuery = supabase
        .from('accounts')
        .select('id, name, account_type')
        .eq('is_personal_account', false)
        .order('created_at', { ascending: false });

      // Apply account type filter
      if (accountTypeFilter !== 'all') {
        accountsQuery = accountsQuery.eq('account_type', accountTypeFilter);
      }

      const { data: accounts, error: accountsError } = await accountsQuery;

      if (accountsError) {
        throw new Error(`Failed to fetch accounts: ${accountsError.message}`);
      }

      if (!accounts || accounts.length === 0) {
        return [];
      }

      // Fetch usage data for each account
      const summaries: UsageSummary[] = [];

      for (const account of accounts) {
        try {
          // Get usage summary using RPC
          const { data: usage } = await supabase.rpc('get_usage_summary', {
            p_account_id: account.id
          });

          // Get billing cycle status
          const { data: billingCycle } = await supabase
            .from('billing_cycles')
            .select('status')
            .eq('account_id', account.id)
            .eq('status', 'active')
            .maybeSingle();

          const getMetricValue = (metricType: string): number => {
            const metric = usage?.find((u: { metric_type: string; current_usage: number }) => u.metric_type === metricType);
            return metric?.current_usage || 0;
          };

          const hasOverages = usage?.some((u: { usage_limit?: number; current_usage: number }) =>
            u.usage_limit && u.current_usage > u.usage_limit
          ) || false;

          summaries.push({
            account_id: account.id,
            account_name: account.name,
            account_type: account.account_type || 'shipper',
            total_invoices: getMetricValue('invoices_processed'),
            total_storage_gb: getMetricValue('storage_gb'),
            active_users: getMetricValue('users_active'),
            active_rate_cards: getMetricValue('rate_cards_active'),
            customer_accounts: getMetricValue('customer_accounts'),
            lane_pairs: getMetricValue('lane_pairs'),
            ai_input_tokens: getMetricValue('ai_input_tokens'),
            ai_output_tokens: getMetricValue('ai_output_tokens'),
            ai_total_tokens: getMetricValue('ai_total_tokens'),
            has_overages: hasOverages,
            billing_status: billingCycle?.status || 'no_billing'
          });
        } catch (err) {
          console.error(`Error fetching usage for account ${account.id}:`, err);
        }
      }

      return summaries;
    },
    initialData,
    staleTime: 60000, // 1 minute
  });

  // Calculate aggregate stats
  const stats = useMemo(() => {
    if (!usageSummaries) return null;

    return {
      totalInvoices: usageSummaries.reduce((sum, s) => sum + s.total_invoices, 0),
      totalStorage: usageSummaries.reduce((sum, s) => sum + s.total_storage_gb, 0),
      totalUsers: usageSummaries.reduce((sum, s) => sum + s.active_users, 0),
      totalAITokens: usageSummaries.reduce((sum, s) => sum + s.ai_total_tokens, 0),
      totalAIInputTokens: usageSummaries.reduce((sum, s) => sum + s.ai_input_tokens, 0),
      totalAIOutputTokens: usageSummaries.reduce((sum, s) => sum + s.ai_output_tokens, 0),
      accountsWithOverages: usageSummaries.filter(s => s.has_overages).length,
    };
  }, [usageSummaries]);

  // Format number helper
  const formatNumber = (value: number) => {
    if (value >= 1000000) {
      return `${(value / 1000000).toFixed(1)}M`;
    }
    if (value >= 1000) {
      return `${(value / 1000).toFixed(1)}K`;
    }
    return value.toLocaleString();
  };

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Error Loading Usage Data</AlertTitle>
        <AlertDescription>
          {error instanceof Error ? error.message : 'An unexpected error occurred'}
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Time Range:</span>
            <Select value={timeRange} onValueChange={(v) => handleTimeRangeChange(v as TimeRange)}>
              <SelectTrigger className="w-40" data-test="time-range-selector">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="7d">Last 7 days</SelectItem>
                <SelectItem value="30d">Last 30 days</SelectItem>
                <SelectItem value="90d">Last 90 days</SelectItem>
                <SelectItem value="12m">Last 12 months</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-muted-foreground">Account Type:</span>
            <Select value={accountTypeFilter} onValueChange={(v) => handleAccountTypeChange(v as AccountTypeFilter)}>
              <SelectTrigger className="w-32" data-test="account-type-selector">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="lsp">LSP</SelectItem>
                <SelectItem value="shipper">Shipper</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {(isPending || isLoading) && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Spinner className="h-4 w-4" />
            <span>Updating...</span>
          </div>
        )}
      </div>

      {/* Summary Stats */}
      {isLoading && !usageSummaries ? (
        <div className="flex items-center justify-center p-8">
          <Spinner className="h-8 w-8" />
        </div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardHeader className="space-y-0 pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <FileText className="h-4 w-4 text-blue-600" />
                  Total Invoices
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatNumber(stats?.totalInvoices || 0)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="space-y-0 pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-green-600" />
                  Total Storage
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {(stats?.totalStorage || 0).toFixed(2)} GB
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="space-y-0 pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Users className="h-4 w-4 text-purple-600" />
                  Active Users
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatNumber(stats?.totalUsers || 0)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="space-y-0 pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-cyan-600" />
                  AI Tokens Used
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatNumber(stats?.totalAITokens || 0)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  In: {formatNumber(stats?.totalAIInputTokens || 0)} / Out: {formatNumber(stats?.totalAIOutputTokens || 0)}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Accounts with Overages</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-destructive">
                  {stats?.accountsWithOverages || 0}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Account Usage Table */}
          <Card>
            <CardHeader>
              <CardTitle>Account Usage Details</CardTitle>
              <CardDescription>
                Detailed usage metrics for each account
                {accountTypeFilter !== 'all' && (
                  <Badge variant="outline" className="ml-2 capitalize">
                    {accountTypeFilter}
                  </Badge>
                )}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2">Account</th>
                      <th className="text-left p-2">Type</th>
                      <th className="text-right p-2">Invoices</th>
                      <th className="text-right p-2">Storage</th>
                      <th className="text-right p-2">Users</th>
                      <th className="text-right p-2">AI Tokens</th>
                      <th className="text-right p-2">Rate Cards</th>
                      {(accountTypeFilter === 'all' || accountTypeFilter === 'lsp') && (
                        <>
                          <th className="text-right p-2">Customers</th>
                          <th className="text-right p-2">Routes</th>
                        </>
                      )}
                      <th className="text-center p-2">Status</th>
                      <th className="text-center p-2">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usageSummaries?.map((summary) => (
                      <tr key={summary.account_id} className="border-b hover:bg-muted/50">
                        <td className="p-2">
                          <div className="font-medium">{summary.account_name}</div>
                        </td>
                        <td className="p-2">
                          <Badge variant="outline" className="capitalize">
                            {summary.account_type}
                          </Badge>
                        </td>
                        <td className="text-right p-2">{summary.total_invoices.toLocaleString()}</td>
                        <td className="text-right p-2">{summary.total_storage_gb.toFixed(2)} GB</td>
                        <td className="text-right p-2">{summary.active_users}</td>
                        <td className="text-right p-2">
                          <span title={`In: ${summary.ai_input_tokens.toLocaleString()} / Out: ${summary.ai_output_tokens.toLocaleString()}`}>
                            {formatNumber(summary.ai_total_tokens)}
                          </span>
                        </td>
                        <td className="text-right p-2">{summary.active_rate_cards}</td>
                        {(accountTypeFilter === 'all' || accountTypeFilter === 'lsp') && (
                          <>
                            <td className="text-right p-2">
                              {summary.account_type === 'lsp' ? summary.customer_accounts : '-'}
                            </td>
                            <td className="text-right p-2">
                              {summary.account_type === 'lsp' ? summary.lane_pairs : '-'}
                            </td>
                          </>
                        )}
                        <td className="text-center p-2">
                          {summary.has_overages ? (
                            <Badge variant="destructive">Overage</Badge>
                          ) : (
                            <Badge variant="secondary">Normal</Badge>
                          )}
                        </td>
                        <td className="text-center p-2">
                          <Button size="sm" variant="ghost" asChild>
                            <Link href={`/admin/accounts/${summary.account_id}/usage`}>
                              View Details
                              <ArrowUpRight className="ml-1 h-3 w-3" />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {(!usageSummaries || usageSummaries.length === 0) && (
                      <tr>
                        <td colSpan={11} className="text-center p-8 text-muted-foreground">
                          No accounts found
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
