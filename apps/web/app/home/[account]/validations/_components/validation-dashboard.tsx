'use client';

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@kit/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';
import { If } from '@kit/ui/if';
import { Spinner } from '@kit/ui/spinner';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { 
  FileCheck, 
  TrendingUp, 
  AlertCircle,
  CheckCircle2,
  XCircle,
  Lock,
  RefreshCw
} from 'lucide-react';

import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';
import { useValidationResults } from '~/lib/hooks/use-validation-results';
import { ValidationResultsDisplay } from './validation-results-display';
import { ValidationTrendsChart } from './validation-trends-chart';
import { ValidationSummaryCards } from './validation-summary-cards';

interface ValidationDashboardProps {
  accountSlug: string;
}

export function ValidationDashboard({ accountSlug }: ValidationDashboardProps) {
  const { account } = useTeamAccountWorkspace();
  const { 
    results, 
    summary, 
    trends, 
    loading, 
    error, 
    refreshData 
  } = useValidationResults(account.id);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          <Trans i18nKey="common:errorLoadingData" />
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <If condition={summary}>
        <ValidationSummaryCards summary={summary!} accountSlug={accountSlug} />
      </If>

      {/* Main Content Tabs */}
      <Tabs defaultValue="results" className="space-y-4">
        <div className="flex items-center justify-between">
          <TabsList>
            <TabsTrigger value="results" className="flex items-center gap-2">
              <FileCheck className="h-4 w-4" />
              <Trans i18nKey="validations:results" />
            </TabsTrigger>
            <TabsTrigger value="trends" className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4" />
              <Trans i18nKey="validations:trends" />
            </TabsTrigger>
          </TabsList>
          
          <Button
            variant="outline"
            size="sm"
            onClick={refreshData}
            className="flex items-center gap-2"
          >
            <RefreshCw className="h-4 w-4" />
            <Trans i18nKey="common:refresh" />
          </Button>
        </div>

        <TabsContent value="results" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <FileCheck className="h-5 w-5" />
                  <Trans i18nKey="validations:recentValidations" />
                </span>
                <If condition={summary && !summary.has_full_access}>
                  <Badge variant="secondary" className="flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    Limited Access
                  </Badge>
                </If>
              </CardTitle>
              <CardDescription>
                <Trans i18nKey="validations:recentValidationsDescription" />
              </CardDescription>
            </CardHeader>
            <CardContent>
              <If condition={results.length > 0} fallback={
                <div className="text-center py-8 text-muted-foreground">
                  <FileCheck className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p><Trans i18nKey="validations:noValidationsYet" /></p>
                </div>
              }>
                <ValidationResultsDisplay 
                  results={results} 
                  accountSlug={accountSlug}
                />
              </If>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="trends" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5" />
                  <Trans i18nKey="validations:validationTrends" />
                </span>
                <If condition={trends && !trends.has_full_access}>
                  <Badge variant="secondary" className="flex items-center gap-1">
                    <Lock className="h-3 w-3" />
                    Limited Access
                  </Badge>
                </If>
              </CardTitle>
              <CardDescription>
                <Trans i18nKey="validations:validationTrendsDescription" />
              </CardDescription>
            </CardHeader>
            <CardContent>
              <If condition={trends}>
                <ValidationTrendsChart 
                  trends={trends!} 
                  accountSlug={accountSlug}
                />
              </If>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}