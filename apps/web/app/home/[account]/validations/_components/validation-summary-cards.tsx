'use client';

import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import { cn } from '@kit/ui/cn';
import { 
  FileCheck, 
  CheckCircle2, 
  XCircle, 
  Clock,
  TrendingUp,
  Lock,
  Unlock
} from 'lucide-react';

interface ValidationSummaryCardsProps {
  summary: {
    total_validations: number;
    passed: number | string;
    failed: number | string;
    pending: number;
    average_checks: number | string;
    average_pass_rate: number | string;
    common_errors: any;
    has_full_access: boolean;
    upgrade_benefits?: string[];
  };
  accountSlug: string;
}

export function ValidationSummaryCards({ summary, accountSlug }: ValidationSummaryCardsProps) {
  const router = useRouter();

  const handleUpgrade = () => {
    router.push(`/home/${accountSlug}/billing`);
  };

  const formatValue = (value: number | string) => {
    if (typeof value === 'number') {
      return value.toLocaleString();
    }
    return value;
  };

  const formatPercentage = (value: number | string) => {
    if (typeof value === 'number') {
      return `${value.toFixed(1)}%`;
    }
    return value;
  };

  return (
    <div className="space-y-4">
      {/* Upgrade Banner for Free Users */}
      <If condition={!summary.has_full_access}>
        <Card className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950">
          <CardContent className="pt-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <Lock className="h-5 w-5 text-amber-600" />
                  <h3 className="font-semibold text-amber-900 dark:text-amber-100">
                    <Trans i18nKey="validations:limitedAccessTitle" />
                  </h3>
                </div>
                <p className="text-sm text-amber-700 dark:text-amber-300">
                  <Trans i18nKey="validations:limitedAccessDescription" />
                </p>
                <If condition={summary.upgrade_benefits}>
                  <ul className="text-sm space-y-1 mt-3">
                    {summary.upgrade_benefits?.map((benefit, index) => (
                      <li key={index} className="flex items-center gap-2">
                        <Unlock className="h-3 w-3 text-amber-600" />
                        <span className="text-amber-700 dark:text-amber-300">{benefit}</span>
                      </li>
                    ))}
                  </ul>
                </If>
              </div>
              <Button onClick={handleUpgrade} size="sm">
                <Trans i18nKey="common:upgradePlan" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </If>

      {/* Summary Cards Grid */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="validations:totalValidations" />
            </CardTitle>
            <FileCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatValue(summary.total_validations)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="validations:passed" />
            </CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {formatValue(summary.passed)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="validations:failed" />
            </CardTitle>
            <XCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className={cn(
              "text-2xl font-bold",
              summary.has_full_access ? "text-red-600" : "text-muted-foreground"
            )}>
              {formatValue(summary.failed)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="validations:pending" />
            </CardTitle>
            <Clock className="h-4 w-4 text-yellow-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">
              {formatValue(summary.pending)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Additional Metrics */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className={cn(
          !summary.has_full_access && "relative overflow-hidden"
        )}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="validations:averagePassRate" />
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <If condition={summary.has_full_access} fallback={
              <div className="relative">
                <div className="text-2xl font-bold blur-sm select-none">
                  85.2%
                </div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Badge variant="secondary" className="flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    <Trans i18nKey="validations:upgradeToView" />
                  </Badge>
                </div>
              </div>
            }>
              <div className="text-2xl font-bold">
                {formatPercentage(summary.average_pass_rate)}
              </div>
            </If>
          </CardContent>
        </Card>

        <Card className={cn(
          !summary.has_full_access && "relative overflow-hidden"
        )}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="validations:averageChecks" />
            </CardTitle>
            <FileCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <If condition={summary.has_full_access} fallback={
              <div className="relative">
                <div className="text-2xl font-bold blur-sm select-none">
                  42
                </div>
                <div className="absolute inset-0 flex items-center justify-center">
                  <Badge variant="secondary" className="flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    <Trans i18nKey="validations:upgradeToView" />
                  </Badge>
                </div>
              </div>
            }>
              <div className="text-2xl font-bold">
                {formatValue(summary.average_checks)}
              </div>
            </If>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}