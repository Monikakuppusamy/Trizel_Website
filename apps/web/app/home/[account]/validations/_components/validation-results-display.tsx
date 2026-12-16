'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import { cn } from '@kit/ui/cn';
import { 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  Lock,
  TrendingUp,
  Eye,
  EyeOff
} from 'lucide-react';

interface ValidationResult {
  id: string;
  invoice_id: string;
  status: 'passed' | 'failed' | 'pending';
  total_checks?: number;
  passed_checks?: number;
  failed_checks?: number;
  warning_checks?: number;
  validation_details?: any;
  error_details?: any;
  suggestions?: string[];
  has_paid_access: boolean;
  preview_data?: {
    preview_errors: number;
    total_errors: string;
    first_error_type?: string;
  };
  created_at: string;
}

interface ValidationResultsDisplayProps {
  results: ValidationResult[];
  accountSlug: string;
}

export function ValidationResultsDisplay({ 
  results, 
  accountSlug 
}: ValidationResultsDisplayProps) {
  const router = useRouter();
  const [showBlurredHint, setShowBlurredHint] = useState(false);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'passed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'failed':
        return <XCircle className="h-5 w-5 text-red-500" />;
      default:
        return <AlertCircle className="h-5 w-5 text-yellow-500" />;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      passed: 'default',
      failed: 'destructive',
      pending: 'secondary'
    };
    
    return (
      <Badge variant={variants[status] || 'outline'}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  const handleUpgradeClick = () => {
    router.push(`/home/${accountSlug}/billing`);
  };

  const hasAnyBlurredResults = results.some(r => !r.has_paid_access);

  return (
    <div className="space-y-6">
      <If condition={hasAnyBlurredResults}>
        <Alert className="border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950">
          <Lock className="h-4 w-4" />
          <AlertDescription className="flex items-center justify-between">
            <span>
              <Trans i18nKey="validations:upgradeForFullAccess" />
            </span>
            <Button 
              size="sm" 
              variant="default"
              onClick={handleUpgradeClick}
            >
              <Trans i18nKey="common:upgradePlan" />
            </Button>
          </AlertDescription>
        </Alert>
      </If>

      <div className="grid gap-4">
        {results.map((result) => (
          <Card 
            key={result.id}
            className={cn(
              "transition-all",
              !result.has_paid_access && "relative overflow-hidden"
            )}
          >
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {getStatusIcon(result.status)}
                  <CardTitle className="text-lg">
                    Invoice #{result.invoice_id.slice(-8)}
                  </CardTitle>
                  {getStatusBadge(result.status)}
                </div>
                <div className="text-sm text-muted-foreground">
                  {new Date(result.created_at).toLocaleString()}
                </div>
              </div>
            </CardHeader>
            
            <CardContent className="space-y-4">
              {/* Summary Section - Always visible */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Total Checks</p>
                  <p className="text-2xl font-semibold">
                    {result.total_checks ?? (
                      <span className="flex items-center gap-1 text-base">
                        <Lock className="h-4 w-4" />
                        <span className="text-muted-foreground">?</span>
                      </span>
                    )}
                  </p>
                </div>
                
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Passed</p>
                  <p className="text-2xl font-semibold text-green-600">
                    {result.passed_checks ?? (
                      <span className="flex items-center gap-1 text-base">
                        <Lock className="h-4 w-4" />
                        <span className="text-muted-foreground">?</span>
                      </span>
                    )}
                  </p>
                </div>
                
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Failed</p>
                  <p className="text-2xl font-semibold text-red-600">
                    {result.failed_checks ?? (
                      <span className="flex items-center gap-1 text-base">
                        <Lock className="h-4 w-4" />
                        <span className="text-muted-foreground">?</span>
                      </span>
                    )}
                  </p>
                </div>
                
                <div className="space-y-1">
                  <p className="text-sm text-muted-foreground">Warnings</p>
                  <p className="text-2xl font-semibold text-yellow-600">
                    {result.warning_checks ?? (
                      <span className="flex items-center gap-1 text-base">
                        <Lock className="h-4 w-4" />
                        <span className="text-muted-foreground">?</span>
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Blurred/Locked Content for Free Users */}
              <If condition={!result.has_paid_access && result.status !== 'passed'}>
                <div className="relative">
                  {/* Blurred Preview */}
                  <div className={cn(
                    "space-y-3 p-4 rounded-lg bg-muted/30",
                    "filter blur-sm select-none pointer-events-none"
                  )}>
                    <div className="h-4 bg-muted rounded w-3/4"></div>
                    <div className="h-4 bg-muted rounded w-1/2"></div>
                    <div className="h-4 bg-muted rounded w-2/3"></div>
                  </div>
                  
                  {/* Overlay */}
                  <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-sm rounded-lg">
                    <div className="text-center space-y-3">
                      <Lock className="h-8 w-8 mx-auto text-muted-foreground" />
                      <div>
                        <p className="font-semibold">
                          {result.preview_data?.preview_errors} validation issues detected
                        </p>
                        <p className="text-sm text-muted-foreground">
                          Upgrade to see detailed error messages and fixes
                        </p>
                      </div>
                      <Button 
                        size="sm"
                        onClick={handleUpgradeClick}
                        onMouseEnter={() => setShowBlurredHint(true)}
                        onMouseLeave={() => setShowBlurredHint(false)}
                      >
                        {showBlurredHint ? <Eye className="h-4 w-4 mr-2" /> : <EyeOff className="h-4 w-4 mr-2" />}
                        Unlock Details
                      </Button>
                    </div>
                  </div>
                </div>
              </If>

              {/* Full Details for Paid Users */}
              <If condition={result.has_paid_access && result.validation_details}>
                <div className="space-y-3">
                  <h4 className="font-medium flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4" />
                    Validation Details
                  </h4>
                  <div className="rounded-lg bg-muted/30 p-4">
                    <pre className="text-sm whitespace-pre-wrap">
                      {JSON.stringify(result.validation_details, null, 2)}
                    </pre>
                  </div>
                </div>
              </If>

              {/* Error Details for Paid Users */}
              <If condition={result.has_paid_access && result.error_details}>
                <div className="space-y-3">
                  <h4 className="font-medium flex items-center gap-2 text-red-600">
                    <XCircle className="h-4 w-4" />
                    Error Details
                  </h4>
                  <div className="space-y-2">
                    {result.error_details.map((error: any, index: number) => (
                      <div key={index} className="rounded-lg border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950">
                        <p className="font-medium text-red-900 dark:text-red-100">
                          {error.type}
                        </p>
                        <p className="text-sm text-red-700 dark:text-red-300">
                          {error.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </If>

              {/* Suggestions */}
              <If condition={result.suggestions && result.suggestions.length > 0}>
                <div className="space-y-3">
                  <h4 className="font-medium flex items-center gap-2">
                    <TrendingUp className="h-4 w-4" />
                    Suggestions
                  </h4>
                  <ul className="space-y-1">
                    {(result.suggestions ?? []).map((suggestion, index) => (
                      <li key={index} className="flex items-start gap-2 text-sm">
                        <span className="text-muted-foreground">•</span>
                        <span>{suggestion}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </If>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}