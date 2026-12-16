'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  TrendingUp, 
  TrendingDown, 
  AlertCircle,
  CheckCircle,
  Activity,
  Download
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Progress } from '@kit/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { useUserWorkspace } from '@kit/accounts/hooks/use-user-workspace';
import { format, subDays, startOfMonth, endOfMonth } from 'date-fns';

type TimeRange = '7d' | '30d' | 'current_billing' | 'last_billing';

export function PersonalUsageDashboard() {
  const [timeRange, setTimeRange] = useState<TimeRange>('current_billing');
  const supabase = useSupabase();
  const workspace = useUserWorkspace();
  const account = (workspace as any).account ?? { id: '' };

  // Fetch usage summary
  const { data: usageSummary, isLoading } = useQuery({
    queryKey: ['personal-usage-summary', account.id, timeRange],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_usage_summary' as any, {
        p_account_id: account.id,
      } as any);

      if (error) throw error;
      return data as any;
    },
  });

  if (isLoading) {
    return <div>Loading usage data...</div>;
  }

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

  const formatNumber = (value: number) => 
    new Intl.NumberFormat('en-US').format(value);

  const getUsagePercentage = (current: number, limit: number | null) => {
    if (!limit || limit === 0) return 0;
    return Math.min((current / limit) * 100, 100);
  };

  const getUsageStatus = (percentage: number) => {
    if (percentage >= 100) return { color: 'destructive', icon: AlertCircle, text: 'Limit Exceeded' };
    if (percentage >= 80) return { color: 'warning', icon: AlertCircle, text: 'Near Limit' };
    return { color: 'success', icon: CheckCircle, text: 'Within Limit' };
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Usage Dashboard</h2>
          <p className="text-muted-foreground">
            Monitor your account usage and limits
          </p>
        </div>
        <Button variant="outline" size="icon">
          <Download className="h-4 w-4" />
        </Button>
      </div>

      {/* Current Period Info */}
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
                <div className="text-sm text-muted-foreground">Plan</div>
                <div className="text-lg font-semibold">{usageSummary.pricing_tier_name || 'Free Plan'}</div>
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

      {/* Usage Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {usageSummary?.usage_details?.map((metric: any) => {
          const percentage = getUsagePercentage(metric.current_usage, metric.limit_value);
          const status = getUsageStatus(percentage);
          const StatusIcon = status.icon;

          return (
            <Card key={metric.metric_type}>
              <CardHeader className="pb-2">
                <div className="flex justify-between items-start">
                  <CardTitle className="text-sm font-medium">
                    {metric.metric_type.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase())}
                  </CardTitle>
                  <Badge variant={status.color as any}>
                    <StatusIcon className="h-3 w-3 mr-1" />
                    {status.text}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  <div className="flex justify-between items-baseline">
                    <span className="text-2xl font-bold">{formatNumber(metric.current_usage)}</span>
                    {metric.limit_value && (
                      <span className="text-sm text-muted-foreground">
                        / {formatNumber(metric.limit_value)}
                      </span>
                    )}
                  </div>
                  
                  {metric.limit_value && (
                    <Progress value={percentage} className="h-2" />
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Usage Alert */}
      {usageSummary?.usage_details?.some((m: any) => 
        getUsagePercentage(m.current_usage, m.limit_value) >= 80
      ) && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Usage Alert</AlertTitle>
          <AlertDescription>
            You are approaching your usage limits. Consider upgrading your plan to avoid service interruptions.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}