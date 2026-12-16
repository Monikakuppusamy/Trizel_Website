'use client';

import { useRouter } from 'next/navigation';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import { cn } from '@kit/ui/cn';
import { 
  TrendingUp, 
  TrendingDown, 
  Lock,
  BarChart3
} from 'lucide-react';

interface ValidationTrendsChartProps {
  trends: {
    daily_trends: any[];
    summary: any;
    has_full_access: boolean;
    upgrade_url?: string;
  };
  accountSlug: string;
}

export function ValidationTrendsChart({ trends, accountSlug }: ValidationTrendsChartProps) {
  const router = useRouter();

  const handleUpgrade = () => {
    router.push(`/home/${accountSlug}/billing`);
  };

  // For free users, show blurred/locked content
  if (!trends.has_full_access) {
    return (
      <div className="space-y-4">
        <Alert>
          <Lock className="h-4 w-4" />
          <AlertDescription>
            <Trans i18nKey="validations:trendsLockedDescription" />
          </AlertDescription>
        </Alert>

        <div className="relative">
          {/* Blurred Chart Preview */}
          <div className="filter blur-sm select-none pointer-events-none">
            <div className="h-64 bg-muted/30 rounded-lg p-4">
              <div className="h-full flex items-end justify-between gap-2">
                {[65, 72, 68, 85, 90, 78, 82, 88, 92, 87].map((height, i) => (
                  <div
                    key={i}
                    className="flex-1 bg-primary/20 rounded-t"
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Overlay */}
          <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm rounded-lg">
            <div className="text-center space-y-3">
              <BarChart3 className="h-12 w-12 mx-auto text-muted-foreground" />
              <div>
                <p className="font-semibold text-lg">
                  <Trans i18nKey="validations:unlockTrendsTitle" />
                </p>
                <p className="text-sm text-muted-foreground">
                  <Trans i18nKey="validations:unlockTrendsDescription" />
                </p>
              </div>
              <Button onClick={handleUpgrade}>
                <Trans i18nKey="common:upgradePlan" />
              </Button>
            </div>
          </div>
        </div>

        {/* Show basic summary */}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                <Trans i18nKey="validations:totalValidations30Days" />
              </span>
              <Badge variant="outline">
                {trends.summary?.total_validations || 0}
              </Badge>
            </div>
          </div>
          <div className="rounded-lg border p-4">
            <div className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">
                <Trans i18nKey="validations:moreMetrics" />
              </span>
              <Badge variant="secondary" className="flex items-center gap-1">
                <Lock className="h-3 w-3" />
                <Trans i18nKey="validations:premiumOnly" />
              </Badge>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // For paid users, show full trends
  const trendDirection = trends.summary?.trend_direction;
  const TrendIcon = trendDirection === 'improving' ? TrendingUp : TrendingDown;
  const trendColor = trendDirection === 'improving' ? 'text-green-600' : 'text-red-600';

  return (
    <div className="space-y-4">
      {/* Summary Stats */}
      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-lg border p-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              <Trans i18nKey="validations:totalValidations30Days" />
            </p>
            <p className="text-2xl font-bold">
              {trends.summary?.total_validations || 0}
            </p>
          </div>
        </div>
        
        <div className="rounded-lg border p-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              <Trans i18nKey="validations:averageDaily" />
            </p>
            <p className="text-2xl font-bold">
              {trends.summary?.average_daily?.toFixed(1) || 0}
            </p>
          </div>
        </div>
        
        <div className="rounded-lg border p-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              <Trans i18nKey="validations:averagePassRate" />
            </p>
            <p className="text-2xl font-bold">
              {trends.summary?.average_pass_rate?.toFixed(1) || 0}%
            </p>
          </div>
        </div>
        
        <div className="rounded-lg border p-4">
          <div className="space-y-1">
            <p className="text-sm text-muted-foreground">
              <Trans i18nKey="validations:trend" />
            </p>
            <div className="flex items-center gap-2">
              <TrendIcon className={cn("h-5 w-5", trendColor)} />
              <span className={cn("font-semibold capitalize", trendColor)}>
                {trendDirection}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Chart */}
      <div className="rounded-lg border p-4">
        <h4 className="font-medium mb-4">
          <Trans i18nKey="validations:dailyValidationTrends" />
        </h4>
        
        {/* Simple bar chart representation */}
        <div className="h-64 flex items-end justify-between gap-2">
          {trends.daily_trends.map((day, index) => {
            const maxTotal = Math.max(...trends.daily_trends.map(d => d.total || 0));
            const height = maxTotal > 0 ? (day.total / maxTotal) * 100 : 0;
            
            return (
              <div key={index} className="flex-1 flex flex-col items-center gap-2">
                <div className="relative w-full flex flex-col items-center">
                  <div
                    className="w-full bg-primary/80 rounded-t transition-all hover:bg-primary"
                    style={{ height: `${height * 2}px` }}
                    title={`${new Date(day.date).toLocaleDateString()}: ${day.total} validations`}
                  />
                  <div className="text-xs text-muted-foreground mt-1">
                    {day.total}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        
        <div className="mt-4 text-center text-sm text-muted-foreground">
          <Trans i18nKey="validations:last30Days" />
        </div>
      </div>
    </div>
  );
}