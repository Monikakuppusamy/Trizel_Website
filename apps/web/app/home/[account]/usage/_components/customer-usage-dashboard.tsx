'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle,
  FileText,
  HardDrive,
  Users,
  CreditCard,
  Building2,
  Route,
  Link2,
  Cpu,
  Zap,
  Activity,
  Download
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Progress } from '@kit/ui/progress';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from 'recharts';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';

type TimeRange = '7d' | '30d' | 'current_billing' | 'last_billing';

// Configuration for known metric types with icons and styling
// Metrics not in this config will still display using display_name from the API
const METRIC_CONFIG: Record<string, {
  label: string;
  icon: React.ElementType;
  unit: string;
  color: string;
  bgColor: string;
  description?: string;
}> = {
  // Core usage metrics
  invoices_processed: {
    label: 'Invoices Processed',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
    description: 'Total invoices processed this billing period',
  },
  invoices: {
    label: 'Invoices',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
    description: 'Total invoices processed this billing period',
  },
  storage_gb: {
    label: 'Storage Used',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
    bgColor: 'bg-green-50',
    description: 'Document storage consumption',
  },
  storage: {
    label: 'Storage',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
    bgColor: 'bg-green-50',
    description: 'Document storage consumption',
  },
  users_active: {
    label: 'Active Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
    description: 'Team members with access',
  },
  users: {
    label: 'Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
    description: 'Team members with access',
  },
  rate_cards_active: {
    label: 'Active Rate Cards',
    icon: CreditCard,
    unit: 'cards',
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
    description: 'Approved and active rate cards',
  },
  customer_accounts: {
    label: 'Customer Accounts',
    icon: Building2,
    unit: 'accounts',
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50',
    description: 'Connected customer organizations',
  },
  lane_pairs: {
    label: 'Unique Routes',
    icon: Route,
    unit: 'routes',
    color: 'text-teal-600',
    bgColor: 'bg-teal-50',
    description: 'Unique origin-destination lane pairs',
  },
  lsp_connections: {
    label: 'LSP Connections',
    icon: Link2,
    unit: 'connections',
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50',
    description: 'Connected logistics service providers',
  },
  // Shipper-specific metrics
  subcontractors: {
    label: 'Subcontractors',
    icon: Users,
    unit: 'subcontractors',
    color: 'text-rose-600',
    bgColor: 'bg-rose-50',
    description: 'Connected subcontractor accounts',
  },
  monthly_shipments: {
    label: 'Monthly Shipments',
    icon: FileText,
    unit: 'shipments',
    color: 'text-sky-600',
    bgColor: 'bg-sky-50',
    description: 'Shipments processed this month',
  },
  rfqs_sent: {
    label: 'RFQs Sent',
    icon: FileText,
    unit: 'RFQs',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
    description: 'Request for quotes sent',
  },
  custom_reports: {
    label: 'Custom Reports',
    icon: FileText,
    unit: 'reports',
    color: 'text-fuchsia-600',
    bgColor: 'bg-fuchsia-50',
    description: 'Custom report generation',
  },
  api_calls: {
    label: 'API Calls',
    icon: Zap,
    unit: 'calls',
    color: 'text-lime-600',
    bgColor: 'bg-lime-50',
    description: 'API call usage',
  },
  // AI Token Metrics
  ai_input_tokens: {
    label: 'AI Input Tokens',
    icon: Zap,
    unit: 'tokens',
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50',
  },
  ai_output_tokens: {
    label: 'AI Output Tokens',
    icon: Activity,
    unit: 'tokens',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
  },
  ai_total_tokens: {
    label: 'AI Total Tokens',
    icon: Cpu,
    unit: 'tokens',
    color: 'text-violet-600',
    bgColor: 'bg-violet-50',
  },
};

// Default config for metrics not in METRIC_CONFIG - uses display_name from API
const DEFAULT_METRIC_CONFIG = {
  icon: Activity,
  unit: 'items',
  color: 'text-slate-600',
  bgColor: 'bg-slate-50',
};

// Helper to format large numbers
function formatNumber(value: number): string {
  if (value >= 1000000) {
    return `${(value / 1000000).toFixed(2)}M`;
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(1)}K`;
  }
  return value.toLocaleString();
}

// Helper to format metric type as readable label (fallback when display_name not available)
function formatMetricType(metricType: string): string {
  return metricType
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

// Type definitions for the usage dashboard response
interface UsageMetric {
  metric_type: string;
  display_name?: string;  // From pricing_limit_definitions
  unit_name?: string;     // From pricing_limit_definitions
  current_usage: number;
  limit_value: number | null;
  percentage_used: number;
  overage_allowed: boolean;
  overage_rate: number;
  overage_charges: number;
  limit_display?: string;
}

interface UsageDashboardData {
  account_id: string;
  account_type: string;
  period_start: string;
  period_end: string;
  billing_period_start: string;
  billing_period_end: string;
  pricing_tier_id: string | null;
  pricing_tier_name: string;
  base_amount: number;
  overage_amount: number;
  total_amount: number;
  usage_details: UsageMetric[];
  lane_pair_details?: {
    total_allowance: number;
    current_usage: number;
    overage_count: number;
    overage_charge: number;
    rate_cards_count: number;
    limit_display: string;
  };
}

export function CustomerUsageDashboard({ accountSlug }: { accountSlug: string }) {
  const [timeRange, setTimeRange] = useState<TimeRange>('current_billing');
  const supabase = useSupabase();
  const { account } = useTeamAccountWorkspace();

  // Fetch usage summary
  const { data: usageSummary, isLoading } = useQuery({
    queryKey: ['customer-usage-summary', account.id, timeRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_comprehensive_usage_dashboard', {
        p_account_id: account.id,
      });

      if (error) throw error;
      return data as unknown as UsageDashboardData;
    },
  });

  // Fetch usage trend data
  const { data: usageTrend } = useQuery({
    queryKey: ['customer-usage-trend', account.id, timeRange],
    queryFn: async () => {
      let startDate: Date;
      let endDate = new Date();

      switch (timeRange) {
        case '7d':
          startDate = subDays(endDate, 7);
          break;
        case '30d':
          startDate = subDays(endDate, 30);
          break;
        case 'current_billing': {
          const periodStart = usageSummary?.period_start || usageSummary?.billing_period_start;
          const periodEnd = usageSummary?.period_end || usageSummary?.billing_period_end;

          if (periodStart && periodEnd) {
            try {
              startDate = new Date(periodStart);
              endDate = new Date(periodEnd);
              // Validate dates
              if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
                startDate = startOfMonth(new Date());
                endDate = endOfMonth(new Date());
              }
            } catch {
              startDate = startOfMonth(new Date());
              endDate = endOfMonth(new Date());
            }
          } else {
            startDate = startOfMonth(new Date());
            endDate = endOfMonth(new Date());
          }
          break;
        }
        case 'last_billing': {
          const currentPeriodStart = usageSummary?.period_start || usageSummary?.billing_period_start;
          
          if (currentPeriodStart) {
            try {
              const currentStart = new Date(currentPeriodStart);
              if (!isNaN(currentStart.getTime())) {
                endDate = subDays(currentStart, 1);
                startDate = startOfMonth(endDate);
              } else {
                endDate = subDays(startOfMonth(new Date()), 1);
                startDate = startOfMonth(endDate);
              }
            } catch {
              endDate = subDays(startOfMonth(new Date()), 1);
              startDate = startOfMonth(endDate);
            }
          } else {
            endDate = subDays(startOfMonth(new Date()), 1);
            startDate = startOfMonth(endDate);
          }
          break;
        }
      }

      const { data, error } = await supabase
        .from('usage_tracking')
        .select('*')
        .eq('account_id', account.id)
        .gte('period_start', startDate.toISOString())
        .lte('period_start', endDate.toISOString())
        .order('period_start', { ascending: true });

      if (error) throw error;

      // Group by date and metric type
      const groupedData = data.reduce((acc: any, item) => {
        const date = format(new Date(item.period_start), 'dd/MM');
        if (!acc[date]) {
          acc[date] = { date };
        }
        acc[date][item.metric_type] = item.quantity;
        return acc;
      }, {});

      return Object.values(groupedData);
    },
    enabled: !!usageSummary,
  });

  // Fetch billing history
  const { data: billingHistory } = useQuery({
    queryKey: ['customer-billing-history', account.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('billing_cycles')
        .select('*')
        .eq('account_id', account.id)
        .order('period_start', { ascending: false })
        .limit(6);

      if (error) throw error;
      return data;
    },
  });

  if (isLoading) {
    return <div>Loading usage data...</div>;
  }

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

  const getUsagePercentage = (current: number, limit: number | null) => {
    if (!limit || limit === 0) return 0;
    return Math.min((current / limit) * 100, 100);
  };

  // Filter metrics that have limits configured for this account
  const usageMetrics = usageSummary?.usage_details?.filter((m: {
    metric_type: string;
    limit_value: number | null;
    current_usage: number;
  }) => {
    // Show metrics that have a limit set (not null and not -1 for unlimited display)
    // Also show if current_usage > 0 even without limit
    return m.limit_value !== null || m.current_usage > 0;
  }) || [];

  // Separate core metrics from AI metrics
  const coreMetrics = usageMetrics.filter((m: { metric_type: string }) =>
    !m.metric_type.startsWith('ai_')
  );

  const aiMetrics = usageMetrics.filter((m: { metric_type: string }) =>
    m.metric_type.startsWith('ai_')
  );

  return (
    <div className="space-y-6">
      {/* Header with time range selector */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Usage Analytics</h2>
          <p className="text-muted-foreground">
            Analyze trends and historical usage data
          </p>
        </div>
        <div className="flex gap-2">
          <Select value={timeRange} onValueChange={(v) => setTimeRange(v as TimeRange)}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="current_billing">Current Billing Period</SelectItem>
              <SelectItem value="last_billing">Last Billing Period</SelectItem>
              <SelectItem value="30d">Last 30 days</SelectItem>
              <SelectItem value="7d">Last 7 days</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="icon">
            <Download className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Current Billing Period Info */}
      {usageSummary && (
        <Card>
          <CardHeader>
            <CardTitle>Current Billing Period</CardTitle>
            <CardDescription>
              {(usageSummary.period_start || usageSummary.billing_period_start) &&
               (usageSummary.period_end || usageSummary.billing_period_end) ? (
                <>
                  {format(new Date(usageSummary.period_start || usageSummary.billing_period_start), 'dd/MM/yyyy')} - {format(new Date(usageSummary.period_end || usageSummary.billing_period_end), 'dd/MM/yyyy')}
                </>
              ) : (
                'No active billing period'
              )}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <div className="text-sm text-muted-foreground">Pricing Tier</div>
                <div className="text-lg font-semibold">{usageSummary.pricing_tier_name || 'Free Tier'}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Base Cost</div>
                <div className="text-lg font-semibold">{formatCurrency(usageSummary.base_amount || 0)}</div>
              </div>
              <div>
                <div className="text-sm text-muted-foreground">Current Charges</div>
                <div className="text-lg font-semibold">{formatCurrency(usageSummary.total_amount || 0)}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Usage Metrics Cards */}
      {coreMetrics.length > 0 && (
        <div>
          <h3 className="text-lg font-medium mb-4">Usage Summary</h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {coreMetrics.map((metric: UsageMetric) => {
              // Use config if available, otherwise use defaults with API-provided display_name
              const config = METRIC_CONFIG[metric.metric_type];
              const Icon = config?.icon ?? DEFAULT_METRIC_CONFIG.icon;
              const color = config?.color ?? DEFAULT_METRIC_CONFIG.color;
              const bgColor = config?.bgColor ?? DEFAULT_METRIC_CONFIG.bgColor;
              // Prefer display_name from API, then config label, then formatted metric_type
              const label = metric.display_name || config?.label || formatMetricType(metric.metric_type);
              // Prefer unit_name from API, then config unit, then default
              const unit = metric.unit_name || config?.unit || DEFAULT_METRIC_CONFIG.unit;
              const description = config?.description;

              const isOverLimit = metric.limit_value && metric.current_usage > metric.limit_value;
              const progressValue = Math.min(metric.percentage_used || 0, 100);
              const isUnlimited = metric.limit_value === null || metric.limit_value === -1;

              return (
                <Card key={metric.metric_type} className={isOverLimit ? 'border-destructive' : ''}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">
                      {label}
                    </CardTitle>
                    <div className={`p-2 rounded-full ${bgColor}`}>
                      <Icon className={`h-4 w-4 ${color}`} />
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">
                      {formatNumber(metric.current_usage)}
                      {!isUnlimited && metric.limit_value && (
                        <span className="text-sm font-normal text-muted-foreground">
                          {' '}/ {formatNumber(metric.limit_value)} {unit}
                        </span>
                      )}
                    </div>

                    {metric.limit_display && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {metric.limit_display}
                      </p>
                    )}

                    {!isUnlimited && metric.limit_value ? (
                      <div className="mt-3 space-y-2">
                        <Progress
                          value={progressValue}
                          className={`h-2 ${isOverLimit ? '[&>div]:bg-destructive' : ''}`}
                        />
                        <div className="flex items-center justify-between text-xs">
                          <span className={isOverLimit ? 'text-destructive' : 'text-muted-foreground'}>
                            {metric.percentage_used?.toFixed(1)}% used
                          </span>
                          {isOverLimit && metric.overage_allowed && (
                            <Badge variant="destructive" className="text-xs">
                              +${metric.overage_rate}/{unit.endsWith('s') ? unit.slice(0, -1) : unit}
                            </Badge>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        {description || 'Unlimited'}
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* AI Token Usage Section */}
      {aiMetrics.length > 0 && (
        <div>
          <h3 className="text-lg font-medium mb-4 flex items-center gap-2">
            <Cpu className="h-5 w-5 text-violet-600" />
            AI Token Usage
          </h3>
          <div className="grid gap-4 md:grid-cols-3">
            {aiMetrics.map((metric: UsageMetric) => {
              const config = METRIC_CONFIG[metric.metric_type];
              const Icon = config?.icon ?? DEFAULT_METRIC_CONFIG.icon;
              const color = config?.color ?? DEFAULT_METRIC_CONFIG.color;
              const label = metric.display_name || config?.label || formatMetricType(metric.metric_type);

              return (
                <Card key={metric.metric_type}>
                  <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                    <CardTitle className="text-sm font-medium">
                      {label}
                    </CardTitle>
                    <Icon className={`h-4 w-4 ${color}`} />
                  </CardHeader>
                  <CardContent>
                    <div className="text-2xl font-bold">
                      {formatNumber(metric.current_usage)}
                    </div>
                    {metric.limit_value ? (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Limit: {formatNumber(metric.limit_value)} tokens
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        No limit set
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Tabs for different views */}
      <Tabs defaultValue="trend" className="space-y-4">
        <TabsList>
          <TabsTrigger value="trend">Usage Trend</TabsTrigger>
          <TabsTrigger value="breakdown">Usage Breakdown</TabsTrigger>
          <TabsTrigger value="history">Billing History</TabsTrigger>
        </TabsList>

        <TabsContent value="trend" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Usage Over Time</CardTitle>
              <CardDescription>Track your usage patterns</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={usageTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis 
                    dataKey="date"
                    tickFormatter={(value) => {
                      try {
                        const date = new Date(value);
                        if (isNaN(date.getTime())) {
                          return '';
                        }
                        return format(date, 'dd/MM');
                      } catch {
                        return '';
                      }
                    }}
                  />
                  <YAxis />
                  <Tooltip 
                    labelFormatter={(value) => {
                      try {
                        const date = new Date(value);
                        if (isNaN(date.getTime())) {
                          return '';
                        }
                        return format(date, 'dd/MM/yyyy');
                      } catch {
                        return '';
                      }
                    }}
                  />
                  <Legend />
                  <Line 
                    type="monotone" 
                    dataKey="invoices_processed" 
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
                    dataKey="storage_gb" 
                    stroke="#ffc658" 
                    name="Storage (GB)"
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="breakdown" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Current Period Usage Breakdown</CardTitle>
              <CardDescription>Detailed view of your usage by category</CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={Math.max(300, coreMetrics.length * 50)}>
                <BarChart
                  data={coreMetrics.map((m: UsageMetric) => ({
                    ...m,
                    // Use display_name from API, then config label, then formatted metric_type
                    chart_label: m.display_name || METRIC_CONFIG[m.metric_type]?.label || formatMetricType(m.metric_type),
                  }))}
                  layout="horizontal"
                >
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis type="number" />
                  <YAxis
                    dataKey="chart_label"
                    type="category"
                    tick={{ fontSize: 12 }}
                    width={160}
                  />
                  <Tooltip
                    formatter={(value: number, name: string) => [
                      formatNumber(value),
                      name === 'current_usage' ? 'Current Usage' : 'Limit'
                    ]}
                  />
                  <Bar dataKey="current_usage" fill="#8884d8" name="Current Usage" />
                  <Bar dataKey="limit_value" fill="#82ca9d" name="Limit" />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Billing History</CardTitle>
              <CardDescription>Past billing periods and charges</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2">Period</th>
                      <th className="text-left p-2">Tier</th>
                      <th className="text-right p-2">Base Amount</th>
                      <th className="text-right p-2">Overage</th>
                      <th className="text-right p-2">Total</th>
                      <th className="text-center p-2">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {billingHistory?.map((cycle) => (
                      <tr key={cycle.id} className="border-b hover:bg-muted/50">
                        <td className="p-2">
                          <div className="text-sm">
                            {format(new Date(cycle.period_start), 'dd/MM/yyyy')} - {format(new Date(cycle.period_end), 'dd/MM/yyyy')}
                          </div>
                        </td>
                        <td className="p-2">
                          <Badge variant="outline">{cycle.pricing_tier_name || 'Free'}</Badge>
                        </td>
                        <td className="text-right p-2">{formatCurrency(cycle.base_amount || 0)}</td>
                        <td className="text-right p-2">{formatCurrency(cycle.overage_amount || 0)}</td>
                        <td className="text-right p-2 font-semibold">
                          {formatCurrency(cycle.total_amount || 0)}
                        </td>
                        <td className="text-center p-2">
                          <Badge 
                            variant={
                              cycle.status === 'paid' ? 'success' : 
                              cycle.status === 'active' ? 'default' : 
                              'secondary'
                            }
                          >
                            {cycle.status}
                          </Badge>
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

      {/* Usage Alerts */}
      {coreMetrics.some((m: { current_usage: number; limit_value: number | null }) =>
        getUsagePercentage(m.current_usage, m.limit_value) >= 80
      ) && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Usage Alert</AlertTitle>
          <AlertDescription>
            You are approaching or have exceeded your usage limits for one or more metrics.
            Consider upgrading your plan to avoid service interruptions.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}