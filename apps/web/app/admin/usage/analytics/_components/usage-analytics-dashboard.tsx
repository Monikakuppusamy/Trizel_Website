'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  TrendingUp,
  TrendingDown,
  Users,
  DollarSign,
  Database,
  FileText,
  Activity,
  Calendar,
  AlertCircle,
  Cpu
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Spinner } from '@kit/ui/spinner';
import { getSupabaseClient } from '@kit/supabase/client';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';

const COLORS = ['#0088FE', '#00C49F', '#FFBB28', '#FF8042', '#8884D8', '#82ca9d', '#a855f7'];

type TimeRange = '7d' | '30d' | '90d' | '12m';

// Helper to format large numbers
function formatNumber(value: number): string {
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(1)}M`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}K`;
  }
  return value.toLocaleString();
}

export function UsageAnalyticsDashboard() {
  const [timeRange, setTimeRange] = useState<TimeRange>('30d');
  const supabase = getSupabaseClient();

  // Calculate date range
  const getDateRange = () => {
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
        start = subDays(end, 365);
        break;
    }

    return { start, end };
  };

  const { start, end } = getDateRange();

  // Fetch analytics data
  const analyticsQuery = useQuery({
    queryKey: ['usage-analytics', timeRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_usage_analytics', {
        p_start_date: format(start, 'yyyy-MM-dd'),
        p_end_date: format(end, 'yyyy-MM-dd'),
      });

      if (error) throw error;
      return data;
    },
  });

  // Fetch comparison data
  const comparisonQuery = useQuery({
    queryKey: ['usage-comparison', timeRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_usage_comparison', {
        p_current_start: format(start, 'yyyy-MM-dd'),
        p_current_end: format(end, 'yyyy-MM-dd'),
      });

      if (error) throw error;
      return data;
    },
  });

  // Fetch revenue data
  const revenueQuery = useQuery({
    queryKey: ['revenue-analytics'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_revenue_analytics');

      if (error) throw error;
      return data;
    },
  });

  // Handle error states - check if any query has an error
  if (analyticsQuery.isError || comparisonQuery.isError || revenueQuery.isError) {
    return (
      <Alert variant="destructive" data-test="analytics-access-denied-alert">
        <AlertCircle className="h-4 w-4" />
        <AlertTitle>Access Denied</AlertTitle>
        <AlertDescription>
          You do not have permission to view system-wide analytics. Super admin privileges are required.
        </AlertDescription>
      </Alert>
    );
  }

  if (analyticsQuery.isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  // Functions return arrays, extract the first element for analytics
  const analytics = Array.isArray(analyticsQuery.data) ? analyticsQuery.data[0] : analyticsQuery.data;
  const comparison = comparisonQuery.data;
  const revenue = revenueQuery.data;

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

  const getChangeIcon = (change: number) => {
    if (change > 0) return <TrendingUp className="h-4 w-4 text-green-600" />;
    if (change < 0) return <TrendingDown className="h-4 w-4 text-red-600" />;
    return null;
  };

  // Calculate AI token totals from metric breakdown if available
  const aiTokenMetrics = (analytics?.metric_breakdown as any[])?.filter((m: { metric: string }) =>
    m.metric.startsWith('ai_')
  ) || [];

  const totalAITokens = aiTokenMetrics.reduce(
    (sum: number, m: { metric: string; total_usage: number }) =>
      m.metric === 'ai_total_tokens' ? sum + m.total_usage : sum,
    0
  );

  return (
    <div className="space-y-6">
      {/* Header with time range selector */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Usage Analytics</h2>
          <p className="text-muted-foreground">
            Comprehensive platform usage and revenue analytics
          </p>
        </div>
        <Select value={timeRange} onValueChange={(v) => setTimeRange(v as TimeRange)}>
          <SelectTrigger className="w-40">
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

      {/* Key Metrics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
        <MetricCard
          title="Total Accounts"
          value={analytics?.total_accounts || 0}
          icon={Users}
          change={analytics?.growth_rate || 0}
          format={formatNumber}
        />
        <MetricCard
          title="Active Accounts"
          value={analytics?.active_accounts || 0}
          icon={Activity}
          subtitle={`${Math.round((analytics?.active_accounts || 0) / (analytics?.total_accounts || 1) * 100)}% activity rate`}
          format={formatNumber}
        />
        <MetricCard
          title="Total Revenue"
          value={analytics?.total_revenue || 0}
          icon={DollarSign}
          change={revenue?.[0]?.mrr ? ((analytics?.total_revenue || 0) / revenue[0].mrr - 1) * 100 : 0}
          format={formatCurrency}
        />
        <MetricCard
          title="Total Invoices"
          value={analytics?.total_invoices || 0}
          icon={FileText}
          change={comparison?.find((c: { metric_type: string }) => c.metric_type === 'invoices_processed')?.change_percentage || 0}
          format={formatNumber}
        />
        <MetricCard
          title="AI Tokens Used"
          value={totalAITokens}
          icon={Cpu}
          subtitle="Total across all providers"
          format={formatNumber}
        />
      </div>

      {/* Account Type Breakdown */}
      <Card>
        <CardHeader>
          <CardTitle>Account Distribution</CardTitle>
          <CardDescription>Breakdown by account type</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center">
              <div className="text-2xl font-bold">{analytics?.shipper_accounts || 0}</div>
              <div className="text-sm text-muted-foreground">Shippers</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold">{analytics?.lsp_accounts || 0}</div>
              <div className="text-sm text-muted-foreground">LSPs</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold">{analytics?.vendor_accounts || 0}</div>
              <div className="text-sm text-muted-foreground">Vendors</div>
            </div>
          </div>

          {/* Pie Chart */}
          <div className="mt-6">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={[
                    { name: 'Shippers', value: analytics?.shipper_accounts || 0 },
                    { name: 'LSPs', value: analytics?.lsp_accounts || 0 },
                    { name: 'Vendors', value: analytics?.vendor_accounts || 0 },
                  ]}
                  cx="50%"
                  cy="50%"
                  labelLine={false}
                  label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  outerRadius={80}
                  fill="#8884d8"
                  dataKey="value"
                >
                  {COLORS.map((color, index) => (
                    <Cell key={`cell-${index}`} fill={color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Tabs for different views */}
      <Tabs defaultValue="usage" className="space-y-4">
        <TabsList>
          <TabsTrigger value="usage">Usage Trends</TabsTrigger>
          <TabsTrigger value="ai">AI Token Usage</TabsTrigger>
          <TabsTrigger value="revenue">Revenue Analytics</TabsTrigger>
          <TabsTrigger value="metrics">Metric Breakdown</TabsTrigger>
          <TabsTrigger value="accounts">Top Accounts</TabsTrigger>
        </TabsList>

        <TabsContent value="usage" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Usage Over Time</CardTitle>
              <CardDescription>Daily usage trends for key metrics</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={400}>
                <LineChart data={(analytics?.daily_usage_trend as any[]) || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(value) => format(new Date(value), 'MMM d')}
                  />
                  <YAxis />
                  <Tooltip
                    labelFormatter={(value) => format(new Date(value), 'MMM d, yyyy')}
                  />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="invoices"
                    stroke="#8884d8"
                    name="Invoices"
                  />
                  <Line
                    type="monotone"
                    dataKey="api_calls"
                    stroke="#82ca9d"
                    name="API Calls"
                  />
                  <Line
                    type="monotone"
                    dataKey="active_users"
                    stroke="#ffc658"
                    name="Active Users"
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        {/* New AI Token Usage Tab */}
        <TabsContent value="ai" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {aiTokenMetrics.length > 0 ? (
              aiTokenMetrics.map((metric: { metric: string; total_usage: number; accounts_using: number; average_per_account: number }) => (
                <Card key={metric.metric}>
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm font-medium capitalize">
                      {metric.metric.replace('ai_', '').replace('_', ' ')}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">{formatNumber(metric.total_usage)}</div>
                    <p className="text-xs text-muted-foreground">
                      {metric.accounts_using} accounts | Avg: {formatNumber(metric.average_per_account)}/account
                    </p>
                  </CardContent>
                </Card>
              ))
            ) : (
              <Card className="col-span-3">
                <CardContent className="pt-6">
                  <div className="text-center text-muted-foreground">
                    <Cpu className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>No AI token usage data available for this period</p>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {aiTokenMetrics.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>AI Token Usage Distribution</CardTitle>
                <CardDescription>Comparison of input vs output tokens</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={aiTokenMetrics.filter((m: { metric: string }) => m.metric !== 'ai_total_tokens')}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis
                      dataKey="metric"
                      tickFormatter={(value) => value.replace('ai_', '').replace('_', ' ')}
                    />
                    <YAxis tickFormatter={(value) => formatNumber(value)} />
                    <Tooltip formatter={(value: number) => formatNumber(value)} />
                    <Bar dataKey="total_usage" fill="#8884d8" name="Total Tokens" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="revenue" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Revenue Trends</CardTitle>
              <CardDescription>Monthly recurring revenue and growth</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={400}>
                <AreaChart data={revenue || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis
                    dataKey="month"
                    tickFormatter={(value) => format(new Date(value), 'MMM yyyy')}
                  />
                  <YAxis tickFormatter={(value) => `$${value}`} />
                  <Tooltip
                    formatter={(value: number) => formatCurrency(value)}
                    labelFormatter={(value) => format(new Date(value), 'MMMM yyyy')}
                  />
                  <Area
                    type="monotone"
                    dataKey="mrr"
                    stackId="1"
                    stroke="#8884d8"
                    fill="#8884d8"
                    name="MRR"
                  />
                  <Area
                    type="monotone"
                    dataKey="expansion_mrr"
                    stackId="1"
                    stroke="#82ca9d"
                    fill="#82ca9d"
                    name="Expansion MRR"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          {/* Revenue Metrics */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Current MRR
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatCurrency(revenue?.[revenue.length - 1]?.mrr || 0)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatCurrency(revenue?.[revenue.length - 1]?.arr || 0)} ARR
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Avg Revenue per Account
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {formatCurrency(revenue?.[revenue.length - 1]?.average_revenue_per_account || 0)}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Revenue Split
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1">
                  <div className="flex justify-between text-sm">
                    <span>Subscription</span>
                    <span>{formatCurrency(analytics?.subscription_revenue || 0)}</span>
                  </div>
                  <div className="flex justify-between text-sm">
                    <span>Overage</span>
                    <span>{formatCurrency(analytics?.overage_revenue || 0)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="metrics" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Usage by Metric Type</CardTitle>
              <CardDescription>Breakdown of usage across different metrics (including AI tokens)</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={(analytics?.metric_breakdown as any[]) || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="metric" />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="total_usage" fill="#8884d8" name="Total Usage" />
                </BarChart>
              </ResponsiveContainer>

              {/* Metric Details Table */}
              <div className="mt-6 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2">Metric</th>
                      <th className="text-right p-2">Total Usage</th>
                      <th className="text-right p-2">Accounts Using</th>
                      <th className="text-right p-2">Avg per Account</th>
                      <th className="text-right p-2">Change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics?.metric_breakdown as any[])?.map((metric: { metric: string; total_usage: number; accounts_using: number; average_per_account: number }) => {
                      const comp = comparison?.find((c: { metric_type: string }) => c.metric_type === metric.metric);
                      const isAIMetric = metric.metric.startsWith('ai_');
                      return (
                        <tr key={metric.metric} className="border-b">
                          <td className="p-2 font-medium">
                            <span className="flex items-center gap-2">
                              {metric.metric}
                              {isAIMetric && (
                                <Badge variant="outline" className="text-xs">AI</Badge>
                              )}
                            </span>
                          </td>
                          <td className="text-right p-2">{formatNumber(metric.total_usage)}</td>
                          <td className="text-right p-2">{metric.accounts_using}</td>
                          <td className="text-right p-2">{formatNumber(metric.average_per_account)}</td>
                          <td className="text-right p-2">
                            <div className="flex items-center justify-end gap-1">
                              {getChangeIcon(comp?.change_percentage || 0)}
                              <span className={(comp?.change_percentage ?? 0) > 0 ? 'text-green-600' : 'text-red-600'}>
                                {(comp?.change_percentage || 0).toFixed(1)}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="accounts" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Top Accounts by Usage</CardTitle>
              <CardDescription>Accounts with highest usage and charges</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2">Account</th>
                      <th className="text-left p-2">Type</th>
                      <th className="text-right p-2">Invoices</th>
                      <th className="text-right p-2">AI Tokens</th>
                      <th className="text-right p-2">Charges</th>
                      <th className="text-center p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(analytics?.top_accounts as any[])?.map((account: { account_id: string; account_name: string; account_type: string; total_invoices: number; total_ai_tokens?: number; total_charges: number; is_overage: boolean }) => (
                      <tr key={account.account_id} className="border-b hover:bg-muted/50">
                        <td className="p-2">
                          <div className="font-medium">{account.account_name}</div>
                          <div className="text-xs text-muted-foreground">{account.account_id}</div>
                        </td>
                        <td className="p-2">
                          <Badge variant="outline" className="capitalize">
                            {account.account_type}
                          </Badge>
                        </td>
                        <td className="text-right p-2">{formatNumber(account.total_invoices)}</td>
                        <td className="text-right p-2">{formatNumber(account.total_ai_tokens || 0)}</td>
                        <td className="text-right p-2">{formatCurrency(account.total_charges)}</td>
                        <td className="text-center p-2">
                          {account.is_overage ? (
                            <Badge variant="destructive">Overage</Badge>
                          ) : (
                            <Badge variant="secondary">Normal</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

interface MetricCardProps {
  title: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  change?: number;
  subtitle?: string;
  format: (value: number) => string;
}

function MetricCard({ title, value, icon: Icon, change, subtitle, format }: MetricCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{format(value)}</div>
        {subtitle && (
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        )}
        {change !== undefined && (
          <div className="flex items-center gap-1 mt-1">
            {change > 0 ? (
              <TrendingUp className="h-4 w-4 text-green-600" />
            ) : change < 0 ? (
              <TrendingDown className="h-4 w-4 text-red-600" />
            ) : null}
            <span className={`text-xs ${change > 0 ? 'text-green-600' : change < 0 ? 'text-red-600' : 'text-muted-foreground'}`}>
              {change > 0 ? '+' : ''}{change.toFixed(1)}%
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
