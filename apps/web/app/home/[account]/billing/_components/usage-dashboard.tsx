'use client';

import {
  FileText,
  HardDrive,
  Users,
  CreditCard,
  AlertTriangle,
  TrendingUp,
  Building2,
  Route,
  Zap,
  Sparkles,
  Brain,
  Link2,
  Activity,
} from 'lucide-react';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Progress } from '@kit/ui/progress';
import { Badge } from '@kit/ui/badge';
import { Skeleton } from '@kit/ui/skeleton';
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from '@kit/ui/alert';
import { useQuery } from '@tanstack/react-query';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

// This component uses the old API format from /api/billing/usage/[accountId]
// which returns a different structure than get_comprehensive_usage_dashboard
interface UsageMetric {
  metric_type: string;
  current_usage: number;
  usage_limit: number | null;
  percentage_used: number;
  overage_allowed: boolean;
  overage_rate: number | null;
  estimated_charge?: number;
}


interface UsageDashboardProps {
  accountId: string;
}

// Configuration for known metric types with icons and styling
// Metrics not in this config will still display using display_name from the API
const METRIC_CONFIG: Record<string, {
  label: string;
  icon: React.ElementType;
  unit: string;
  color: string;
}> = {
  // Core usage metrics
  invoices_processed: {
    label: 'Invoices Processed',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
  },
  invoices: {
    label: 'Invoices',
    icon: FileText,
    unit: 'invoices',
    color: 'text-blue-600',
  },
  storage_gb: {
    label: 'Storage Used',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
  },
  storage: {
    label: 'Storage',
    icon: HardDrive,
    unit: 'GB',
    color: 'text-green-600',
  },
  users_active: {
    label: 'Active Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
  },
  users: {
    label: 'Users',
    icon: Users,
    unit: 'users',
    color: 'text-purple-600',
  },
  rate_cards_active: {
    label: 'Active Rate Cards',
    icon: CreditCard,
    unit: 'cards',
    color: 'text-orange-600',
  },
  customer_accounts: {
    label: 'Customer Accounts',
    icon: Building2,
    unit: 'accounts',
    color: 'text-indigo-600',
  },
  lane_pairs: {
    label: 'Unique Routes',
    icon: Route,
    unit: 'routes',
    color: 'text-teal-600',
  },
  lsp_connections: {
    label: 'LSP Connections',
    icon: Link2,
    unit: 'connections',
    color: 'text-cyan-600',
  },
  // Shipper-specific metrics
  subcontractors: {
    label: 'Subcontractors',
    icon: Users,
    unit: 'subcontractors',
    color: 'text-rose-600',
  },
  shipments: {
    label: 'Monthly Shipments',
    icon: FileText,
    unit: 'shipments',
    color: 'text-sky-600',
  },
  rfqs_sent: {
    label: 'RFQs Sent',
    icon: FileText,
    unit: 'RFQs',
    color: 'text-amber-600',
  },
  custom_reports: {
    label: 'Custom Reports',
    icon: FileText,
    unit: 'reports',
    color: 'text-fuchsia-600',
  },
  api_calls: {
    label: 'API Calls',
    icon: Zap,
    unit: 'calls',
    color: 'text-lime-600',
  },
  // AI Token Metrics
  ai_input_tokens: {
    label: 'AI Input Tokens',
    icon: Zap,
    unit: 'tokens',
    color: 'text-blue-500',
  },
  ai_output_tokens: {
    label: 'AI Output Tokens',
    icon: Sparkles,
    unit: 'tokens',
    color: 'text-green-500',
  },
  ai_total_tokens: {
    label: 'Total AI Tokens',
    icon: Brain,
    unit: 'tokens',
    color: 'text-purple-500',
  },
};

// Default config for metrics not in METRIC_CONFIG
const DEFAULT_METRIC_CONFIG = {
  icon: Activity,
  unit: 'items',
  color: 'text-slate-600',
};

// Helper to format metric type as readable label
function formatMetricType(metricType: string): string {
  return metricType
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

async function fetchUsageSummary(accountId: string): Promise<UsageMetric[]> {
  const response = await fetch(`/api/billing/usage/${accountId}`);
  if (!response.ok) throw new Error('Failed to fetch usage data');
  return response.json();
}

export function UsageDashboard({ accountId }: UsageDashboardProps) {
  const { data: usage, isLoading, error } = useQuery({
    queryKey: ['usage-summary', accountId],
    queryFn: () => fetchUsageSummary(accountId),
    refetchInterval: 60000, // Refresh every minute
  });

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="space-y-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-32" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-2 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Error</AlertTitle>
        <AlertDescription>
          Failed to load usage data. Please try again later.
        </AlertDescription>
      </Alert>
    );
  }

  console.log('usage', usage);

  const hasOverages = usage?.some(
    (metric) => (metric.usage_limit ?? 0) > 0 && metric.current_usage > (metric.usage_limit ?? 0)
  );
  console.log('hasOverages', hasOverages);  
  const totalEstimatedCharges = usage?.reduce(
    (total, metric) => total + (metric.estimated_charge || 0),
    0
  ) || 0;

  // Handle no usage data
  if (!usage || usage.length === 0) {
    return (
      <div className="space-y-6">
        <Alert>
          <TrendingUp className="h-4 w-4" />
          <AlertTitle>Usage Tracking Not Available</AlertTitle>
          <AlertDescription>
            Usage tracking is not yet configured for this account. This typically happens for accounts created before the billing system was implemented.
          </AlertDescription>
        </Alert>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {Object.entries(METRIC_CONFIG).map(([key, config]) => {
            const Icon = config.icon;
            return (
              <Card key={key} className="opacity-60">
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">
                    {config.label}
                  </CardTitle>
                  <Icon className={`h-4 w-4 ${config.color}`} />
                </CardHeader>
                <CardContent>
                  <div className="text-2xl font-bold">--</div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    No data available
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {hasOverages && (
        <div className="space-y-4">
          <Alert variant="warning">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Usage Limit Exceeded</AlertTitle>
            <AlertDescription>
              You have exceeded your usage limits for some metrics. Additional charges may apply.
            </AlertDescription>
          </Alert>
          
          {totalEstimatedCharges > 0 && (
            <Card className="border-warning">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">Estimated Usage Charges</CardTitle>
                <CardDescription>
                  Additional charges for current billing period
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-warning">
                  +${totalEstimatedCharges.toFixed(2)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  This will be added to your base plan fee
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {usage.map((metric) => {
          const config = METRIC_CONFIG[metric.metric_type as keyof typeof METRIC_CONFIG];
          if (!config) return null;

          const Icon = config.icon;
          const isOverLimit = metric.usage_limit && metric.current_usage > metric.usage_limit;
          const progressValue = Math.min(metric.percentage_used, 100);

          return (
            <Card key={metric.metric_type} className={isOverLimit ? 'border-destructive' : ''}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {config.label}
                </CardTitle>
                <Icon className={`h-4 w-4 ${config.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {metric.current_usage.toLocaleString()}
                  {metric.usage_limit && metric.usage_limit > 0 && (
                    <span className="text-sm font-normal text-muted-foreground">
                      {' '}/ {metric.usage_limit.toLocaleString()} {config.unit}
                    </span>
                  )}
                </div>
                
                {metric.usage_limit !== null && metric.usage_limit !== undefined && metric.usage_limit > 0 ? (
                  <div className="mt-3 space-y-2">
                    <Progress 
                      value={progressValue} 
                      className={`h-2 ${isOverLimit ? '[&>div]:bg-destructive' : ''}`}
                    />
                    <div className="flex items-center justify-between text-xs">
                      <span className={isOverLimit ? 'text-destructive' : 'text-muted-foreground'}>
                        {metric.percentage_used}% used
                      </span>
                      {isOverLimit && metric.overage_allowed && (
                        <div className="flex items-center gap-2">
                          {metric.estimated_charge && metric.estimated_charge > 0 && (
                            <Badge variant="warning" className="text-xs">
                              +${metric.estimated_charge.toFixed(2)}
                            </Badge>
                          )}
                          <Badge variant="outline" className="text-xs">
                            ${metric.overage_rate}/unit
                          </Badge>
                        </div>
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
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Usage Trends</CardTitle>
          <CardDescription>
            Monitor your usage patterns over time
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center h-64 text-muted-foreground">
            <div className="text-center">
              <TrendingUp className="h-12 w-12 mx-auto mb-4" />
              <p>Usage trends visualization coming soon</p>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}