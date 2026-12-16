import { notFound } from 'next/navigation';
import Link from 'next/link';

import { AdminGuard } from '@kit/admin/components/admin-guard';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { ArrowLeft, FileText, HardDrive, Users, CreditCard, TrendingUp, Building2, Route, Cpu, Zap, Activity, Link2 } from 'lucide-react';
import { Progress } from '@kit/ui/progress';

import { withI18n } from '~/lib/i18n/with-i18n';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

interface AdminAccountUsagePageProps {
  params: Promise<{ id: string }>;
}

interface UsageMetric {
  metric_type: string;
  display_name?: string;
  unit_name?: string;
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

// Configuration for known metric types with icons and styling
// Metrics not in this config will still display using display_name from the API
const METRIC_CONFIG: Record<string, {
  label: string;
  icon: React.ElementType;
  unit: string;
  color: string;
  bgColor: string;
}> = {
  // Core usage metrics
  invoices_processed: {
    label: 'Invoices Processed',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
  },
  invoices: {
    label: 'Invoices',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
    bgColor: 'bg-blue-50',
  },
  storage_gb: {
    label: 'Storage Used',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
    bgColor: 'bg-green-50',
  },
  storage: {
    label: 'Storage',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
    bgColor: 'bg-green-50',
  },
  users_active: {
    label: 'Active Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
  },
  users: {
    label: 'Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
    bgColor: 'bg-purple-50',
  },
  rate_cards_active: {
    label: 'Active Rate Cards',
    icon: CreditCard,
    unit: 'cards',
    color: 'text-orange-600',
    bgColor: 'bg-orange-50',
  },
  customer_accounts: {
    label: 'Customer Accounts',
    icon: Building2,
    unit: 'accounts',
    color: 'text-indigo-600',
    bgColor: 'bg-indigo-50',
  },
  lane_pairs: {
    label: 'Unique Routes',
    icon: Route,
    unit: 'routes',
    color: 'text-teal-600',
    bgColor: 'bg-teal-50',
  },
  lsp_connections: {
    label: 'LSP Connections',
    icon: Link2,
    unit: 'connections',
    color: 'text-cyan-600',
    bgColor: 'bg-cyan-50',
  },
  // Shipper-specific metrics
  subcontractors: {
    label: 'Subcontractors',
    icon: Users,
    unit: 'subcontractors',
    color: 'text-rose-600',
    bgColor: 'bg-rose-50',
  },
  shipments: {
    label: 'Monthly Shipments',
    icon: FileText,
    unit: 'shipments',
    color: 'text-sky-600',
    bgColor: 'bg-sky-50',
  },
  rfqs_sent: {
    label: 'RFQs Sent',
    icon: FileText,
    unit: 'RFQs',
    color: 'text-amber-600',
    bgColor: 'bg-amber-50',
  },
  custom_reports: {
    label: 'Custom Reports',
    icon: FileText,
    unit: 'reports',
    color: 'text-fuchsia-600',
    bgColor: 'bg-fuchsia-50',
  },
  api_calls: {
    label: 'API Calls',
    icon: Zap,
    unit: 'calls',
    color: 'text-lime-600',
    bgColor: 'bg-lime-50',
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

// Default config for metrics not in METRIC_CONFIG
const DEFAULT_METRIC_CONFIG = {
  icon: Activity,
  unit: 'items',
  color: 'text-slate-600',
  bgColor: 'bg-slate-50',
};

// Helper to format metric type as readable label
function formatMetricType(metricType: string): string {
  return metricType
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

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

async function AdminAccountUsagePage({ params }: AdminAccountUsagePageProps) {
  const { id: accountId } = await params;
  const adminClient = getSupabaseServerAdminClient();
  const client = getSupabaseServerClient();

  // Get account details
  const { data: account, error: accountError } = await adminClient
    .from('accounts')
    .select('id, name, account_type')
    .eq('id', accountId)
    .single();

  if (accountError || !account) {
    notFound();
  }

  // Get comprehensive usage dashboard - includes all dynamic pricing tier limits
  const { data: usageDashboard } = await client.rpc('get_comprehensive_usage_dashboard', {
    p_account_id: accountId
  }) as { data: UsageDashboardData | null };

  // Extract usage details from the comprehensive dashboard
  const usage = usageDashboard?.usage_details || [];

  // Get billing cycle
  const { data: billingCycle } = await adminClient
    .from('billing_cycles')
    .select('*, pricing_tiers!pricing_tier_id(display_name, monthly_price)')
    .eq('account_id', accountId)
    .eq('status', 'active')
    .single();

  // Get historical usage for the last 6 months
  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  const { data: historicalUsage } = await adminClient
    .from('usage_tracking')
    .select('*')
    .eq('account_id', accountId)
    .gte('period_start', sixMonthsAgo.toISOString().split('T')[0])
    .order('period_start', { ascending: false });

  // Get AI token usage breakdown by provider (if available)
  const { data: aiTokenBreakdown } = await adminClient
    .from('ai_token_usage')
    .select('provider, model_name, input_tokens, output_tokens, total_tokens, status')
    .eq('account_id', accountId)
    .gte('processing_timestamp', sixMonthsAgo.toISOString())
    .order('processing_timestamp', { ascending: false })
    .limit(100);

  // Calculate AI token stats by provider
  const aiProviderStats = aiTokenBreakdown?.reduce((acc, record) => {
    const provider = record.provider || 'unknown';
    if (!acc[provider]) {
      acc[provider] = { input: 0, output: 0, total: 0, count: 0 };
    }
    acc[provider].input += record.input_tokens || 0;
    acc[provider].output += record.output_tokens || 0;
    acc[provider].total += record.total_tokens || 0;
    acc[provider].count += 1;
    return acc;
  }, {} as Record<string, { input: number; output: number; total: number; count: number }>);

  // Calculate total overage cost from the comprehensive dashboard
  const totalOverage = usageDashboard?.overage_amount || 0;

  // Separate usage metrics by category - core metrics are non-AI metrics
  const coreMetrics = usage.filter((m: UsageMetric) =>
    !m.metric_type.startsWith('ai_')
  );

  const aiMetrics = usage.filter((m: UsageMetric) =>
    m.metric_type.startsWith('ai_')
  );

  return (
    <>
      <PageHeader
        title={
          <div className="flex items-center gap-4">
            <Button variant="ghost" size="icon" asChild>
              <Link href="/admin/usage">
                <ArrowLeft className="h-4 w-4" />
                <span className="sr-only">Back to usage monitoring</span>
              </Link>
            </Button>
            Usage Details: {account.name}
          </div>
        }
        description={`Detailed usage metrics and billing information for ${account.name}`}
      />

      <PageBody>
        <div className="space-y-6">
          {/* No Billing Cycle Alert */}
          {!billingCycle && (
            <Card className="col-span-full border-warning">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-warning" />
                  No Billing Cycle Active
                </CardTitle>
                <CardDescription>
                  This account doesn&apos;t have an active billing cycle. Usage tracking requires a billing cycle to determine pricing tier and limits.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">
                  To enable usage tracking, create a billing cycle for this account in the database or ensure the account completes the onboarding process.
                </p>
              </CardContent>
            </Card>
          )}

          {/* Core Usage Metrics */}
          <div>
            <h3 className="text-lg font-medium mb-4">Core Usage Metrics</h3>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {coreMetrics.length === 0 ? (
                <Card className="col-span-full">
                  <CardContent className="pt-6">
                    <p className="text-center text-muted-foreground">
                      No usage metrics available. Ensure the account has an active billing cycle with a pricing tier.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                coreMetrics.map((metric: UsageMetric) => {
                  // Use config if available, otherwise use defaults with API-provided display_name
                  const config = METRIC_CONFIG[metric.metric_type];
                  const Icon = config?.icon ?? DEFAULT_METRIC_CONFIG.icon;
                  const color = config?.color ?? DEFAULT_METRIC_CONFIG.color;
                  const bgColor = config?.bgColor ?? DEFAULT_METRIC_CONFIG.bgColor;
                  // Prefer display_name from API, then config label, then formatted metric_type
                  const label = metric.display_name || config?.label || formatMetricType(metric.metric_type);
                  // Prefer unit_name from API, then config unit, then default
                  const unit = metric.unit_name || config?.unit || DEFAULT_METRIC_CONFIG.unit;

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
                            Unlimited
                          </p>
                        )}
                      </CardContent>
                    </Card>
                  );
                })
              )}
            </div>
          </div>

          {/* AI Token Usage Section */}
          <div>
            <h3 className="text-lg font-medium mb-4 flex items-center gap-2">
              <Cpu className="h-5 w-5 text-violet-600" />
              AI Token Usage
            </h3>
            <div className="grid gap-4 md:grid-cols-3">
              {aiMetrics.length === 0 ? (
                <Card className="col-span-full opacity-60">
                  <CardContent className="pt-6">
                    <p className="text-center text-muted-foreground">
                      No AI token usage recorded for this account.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                aiMetrics.map((metric: UsageMetric) => {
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
                })
              )}
            </div>

            {/* AI Provider Breakdown */}
            {aiProviderStats && Object.keys(aiProviderStats).length > 0 && (
              <Card className="mt-4">
                <CardHeader>
                  <CardTitle className="text-sm">Token Usage by Provider</CardTitle>
                  <CardDescription>
                    Breakdown of AI token consumption by provider (last 6 months)
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left p-2">Provider</th>
                          <th className="text-right p-2">Input Tokens</th>
                          <th className="text-right p-2">Output Tokens</th>
                          <th className="text-right p-2">Total Tokens</th>
                          <th className="text-right p-2">Requests</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(aiProviderStats).map(([provider, stats]) => (
                          <tr key={provider} className="border-b">
                            <td className="p-2 capitalize font-medium">{provider}</td>
                            <td className="text-right p-2">{formatNumber(stats.input)}</td>
                            <td className="text-right p-2">{formatNumber(stats.output)}</td>
                            <td className="text-right p-2">{formatNumber(stats.total)}</td>
                            <td className="text-right p-2">{stats.count.toLocaleString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Billing Information */}
          <Card>
            <CardHeader>
              <CardTitle>Billing Information</CardTitle>
              <CardDescription>
                Current billing cycle and estimated charges
              </CardDescription>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Pricing Tier</dt>
                  <dd className="text-lg font-semibold">
                    {usageDashboard?.pricing_tier_name || billingCycle?.pricing_tiers?.display_name || 'N/A'}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Base Monthly Cost</dt>
                  <dd className="text-lg font-semibold">
                    ${usageDashboard?.base_amount || billingCycle?.base_amount || 0}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Current Overage</dt>
                  <dd className="text-lg font-semibold text-destructive">
                    ${totalOverage.toFixed(2)}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">Estimated Total</dt>
                  <dd className="text-lg font-semibold">
                    ${usageDashboard?.total_amount?.toFixed(2) || ((billingCycle?.base_amount || 0) + totalOverage).toFixed(2)}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          {/* Historical Usage */}
          <Card>
            <CardHeader>
              <CardTitle>Usage History</CardTitle>
              <CardDescription>
                Historical usage data for the past 6 months (including AI token usage)
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left p-2">Period</th>
                      <th className="text-left p-2">Metric</th>
                      <th className="text-right p-2">Usage</th>
                      <th className="text-left p-2">Unit</th>
                      <th className="text-right p-2">Last Updated</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historicalUsage?.map((record) => (
                      <tr key={record.id} className="border-b hover:bg-muted/50">
                        <td className="p-2">
                          {new Date(record.period_start).toLocaleDateString()} -
                          {new Date(record.period_end).toLocaleDateString()}
                        </td>
                        <td className="p-2">
                          <span className="flex items-center gap-2">
                            {METRIC_CONFIG[record.metric_type as keyof typeof METRIC_CONFIG]?.label || record.metric_type}
                            {record.metric_type.startsWith('ai_') && (
                              <Badge variant="outline" className="text-xs">AI</Badge>
                            )}
                          </span>
                        </td>
                        <td className="text-right p-2">{formatNumber(record.quantity)}</td>
                        <td className="p-2">{record.unit}</td>
                        <td className="text-right p-2">
                          {record.updated_at ? new Date(record.updated_at).toLocaleDateString() : '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      </PageBody>
    </>
  );
}

export default withI18n(AdminGuard(AdminAccountUsagePage));
