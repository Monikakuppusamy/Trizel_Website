'use client';

import { useEffect, useState } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  Package, 
  DollarSign, 
  FileText,
  Clock,
  ArrowUpRight,
  ArrowDownRight
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Skeleton } from '@kit/ui/skeleton';
import { Separator } from '@kit/ui/separator';
import { getSupabaseClient } from '@kit/supabase/client';
import { formatCurrency } from '~/lib/utils/format';

interface PartnerMetricsProps {
  relationshipId: string;
  accountId: string;
}

interface Metrics {
  totalRateCards: number;
  activeRateCards: number;
  totalInvoices: number;
  totalRevenue: number;
  averageMarkup: number;
  lastMonthRevenue: number;
  /*
    AT-CRIT-014. These were hardcoded to 12.5 and 8.3 with the comment "Would
    calculate from historical data" and rendered as trend badges beside real
    revenue. null means "not computed" and the badge is not drawn; it does not
    mean zero growth.
  */
  revenueGrowth: number | null;
  invoiceGrowth: number | null;
}

export function PartnerMetrics({
  relationshipId,
  accountId
}: PartnerMetricsProps) {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [loading, setLoading] = useState(true);
  // A failed read is its own state. Before this, the catch only cleared the
  // spinner and the screen fell through to "No metrics available", which is
  // what an account with genuinely no partner activity also shows.
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    loadMetrics();
  }, [relationshipId]);

  const loadMetrics = async () => {
    setLoadError(null);
    try {
      const supabase = getSupabaseClient();
      
      // Get rate card metrics
      const { data: rateCards, error: rateCardsError } = await supabase
        .from('rate_cards')
        .select('id, approval_status')
        .eq('created_by_partner_id', relationshipId);

      if (rateCardsError) throw rateCardsError;

      const totalRateCards = rateCards?.length || 0;
      const activeRateCards = rateCards?.filter(rc => rc.approval_status === 'approved').length || 0;
      
      // Get invoice metrics
      const { data: invoices, error: invoicesError } = await supabase
        .from('invoices')
        .select('id, total_amount, created_at')
        .eq('partner_relationship_id', relationshipId);

      if (invoicesError) throw invoicesError;

      const totalInvoices = invoices?.length || 0;
      const totalRevenue = invoices?.reduce((sum, inv) => sum + (inv.total_amount || 0), 0) || 0;
      
      // Calculate last month's revenue
      const lastMonth = new Date();
      lastMonth.setMonth(lastMonth.getMonth() - 1);
      
      const lastMonthInvoices = invoices?.filter(inv => 
        new Date(inv.created_at) >= lastMonth
      ) || [];
      
      const lastMonthRevenue = lastMonthInvoices.reduce((sum, inv) => 
        sum + (inv.total_amount || 0), 0
      );
      
      // Not computed. There is no historical series to compute it from, and a
      // plausible-looking constant on a revenue card is a lie an operator
      // cannot detect.
      const revenueGrowth = null;
      const invoiceGrowth = null;
      
      // Get average markup from relationship
      const { data: relationship } = await supabase
        .from('partner_relationships')
        .select('markup_percentage')
        .eq('id', relationshipId)
        .single();
      
      setMetrics({
        totalRateCards,
        activeRateCards,
        totalInvoices,
        totalRevenue,
        averageMarkup: relationship?.markup_percentage || 0,
        lastMonthRevenue,
        revenueGrowth,
        invoiceGrowth
      });
    } catch (error) {
      console.error('Error loading metrics:', error);
      setMetrics(null);
      setLoadError('Could not load partner metrics.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-32" />
              <Skeleton className="h-3 w-20 mt-1" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (loadError) {
    return (
      <div
        data-test="partner-metrics-error"
        role="alert"
        className="rounded-md border border-destructive/40 p-4 text-sm text-destructive"
      >
        {loadError} No figures are shown, because showing the wrong ones is
        worse than showing none.
      </div>
    );
  }

  if (!metrics) {
    return <div data-test="partner-metrics-empty">No metrics available</div>;
  }

  const metricCards = [
    {
      title: 'Total Revenue',
      value: formatCurrency(metrics.totalRevenue),
      description: `${formatCurrency(metrics.lastMonthRevenue)} last month`,
      icon: DollarSign,
      trend: metrics.revenueGrowth,
      trendLabel:
        metrics.revenueGrowth === null
          ? null
          : `${metrics.revenueGrowth > 0 ? '+' : ''}${metrics.revenueGrowth}%`
    },
    {
      title: 'Active Rate Cards',
      value: metrics.activeRateCards,
      description: `${metrics.totalRateCards} total submitted`,
      icon: FileText,
      trend: null
    },
    {
      title: 'Total Invoices',
      value: metrics.totalInvoices,
      description: 'All time',
      icon: Package,
      trend: metrics.invoiceGrowth,
      trendLabel:
        metrics.invoiceGrowth === null
          ? null
          : `${metrics.invoiceGrowth > 0 ? '+' : ''}${metrics.invoiceGrowth}%`
    },
    {
      title: 'Average Markup',
      value: `${(metrics.averageMarkup * 100).toFixed(0)}%`,
      description: 'Current markup rate',
      icon: TrendingUp,
      trend: null
    }
  ];

  return (
    <div className="space-y-6">
      {/* Key Metrics */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {metricCards.map((metric, index) => (
          <Card key={index}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">
                {metric.title}
              </CardTitle>
              <metric.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{metric.value}</div>
              <div className="flex items-center gap-2">
                <p className="text-xs text-muted-foreground">
                  {metric.description}
                </p>
                {metric.trend !== null && (
                  <span className={`text-xs font-medium flex items-center ${
                    metric.trend > 0 ? 'text-green-600' : 'text-red-600'
                  }`}>
                    {metric.trend > 0 ? (
                      <ArrowUpRight className="h-3 w-3" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3" />
                    )}
                    {metric.trendLabel}
                  </span>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Performance Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Performance Summary</CardTitle>
          <CardDescription>
            Key performance indicators for this partner relationship
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">Rate Card Approval Rate</p>
                <p className="text-sm text-muted-foreground">
                  Percentage of rate cards approved
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">
                  {metrics.totalRateCards > 0 
                    ? `${((metrics.activeRateCards / metrics.totalRateCards) * 100).toFixed(0)}%`
                    : 'N/A'
                  }
                </p>
              </div>
            </div>
            
            <Separator />
            
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">Average Invoice Value</p>
                <p className="text-sm text-muted-foreground">
                  Average value per invoice
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">
                  {metrics.totalInvoices > 0
                    ? formatCurrency(metrics.totalRevenue / metrics.totalInvoices)
                    : 'N/A'
                  }
                </p>
              </div>
            </div>
            
            <Separator />
            
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">Monthly Run Rate</p>
                <p className="text-sm text-muted-foreground">
                  Based on last month&apos;s performance
                </p>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">
                  {formatCurrency(metrics.lastMonthRevenue * 12)}
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}