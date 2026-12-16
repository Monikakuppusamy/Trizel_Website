'use client';

import { useState, useTransition } from 'react';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import { Checkbox } from '@kit/ui/checkbox';
import {
  CheckCircle2,
  X,
  AlertCircle,
  Loader2,
  FileCheck
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Progress } from '@kit/ui/progress';

import { bulkValidateInvoicesAction } from '../_lib/server/bulk-validation-actions';

interface BulkOperationsToolbarProps {
  selectedCount: number;
  totalCount: number;
  onSelectAll: () => void;
  onDeselectAll: () => void;
  allSelected: boolean;
  someSelected: boolean;
  selectedInvoiceIds: string[];
  accountId: string;
  onValidationComplete?: () => void;
}

export function BulkOperationsToolbar({
  selectedCount,
  totalCount,
  onSelectAll,
  onDeselectAll,
  allSelected,
  someSelected,
  selectedInvoiceIds,
  accountId,
  onValidationComplete,
}: BulkOperationsToolbarProps) {
  const [isPending, startTransition] = useTransition();
  const [validationProgress, setValidationProgress] = useState<{
    total: number;
    completed: number;
    failed: number;
  } | null>(null);

  const handleBulkValidate = () => {
    if (selectedInvoiceIds.length === 0) {
      toast.error('No invoices selected', {
        description: 'Please select at least one invoice to validate',
      });
      return;
    }

    // Confirm action for large batches
    if (selectedInvoiceIds.length > 10) {
      const confirmed = window.confirm(
        `You are about to validate ${selectedInvoiceIds.length} invoices. This may take several minutes. Continue?`
      );
      if (!confirmed) return;
    }

    startTransition(async () => {
      setValidationProgress({
        total: selectedInvoiceIds.length,
        completed: 0,
        failed: 0,
      });

      try {
        const result = await bulkValidateInvoicesAction({
          invoiceIds: selectedInvoiceIds,
          accountId,
        });

        if (result.success && result.data) {
          const { summary } = result.data;

          setValidationProgress({
            total: summary.total,
            completed: summary.completed,
            failed: summary.failed,
          });

          if (summary.failed === 0) {
            toast.success('Bulk validation completed', {
              description: `Successfully validated ${summary.completed} invoice(s)`,
            });
          } else {
            toast.warning('Bulk validation completed with errors', {
              description: `Validated ${summary.completed} invoice(s), ${summary.failed} failed`,
            });
          }

          // Call completion callback to refresh invoice list
          onValidationComplete?.();
        } else {
          toast.error('Bulk validation failed', {
            description: result.error || 'Failed to validate invoices',
          });
          setValidationProgress(null);
        }
      } catch (error) {
        console.error('Bulk validation error:', error);
        toast.error('Bulk validation failed', {
          description: 'An unexpected error occurred',
        });
        setValidationProgress(null);
      }
    });
  };

  const handleDismissProgress = () => {
    setValidationProgress(null);
    onDeselectAll();
  };

  // Calculate progress percentage
  const progressPercentage = validationProgress
    ? ((validationProgress.completed + validationProgress.failed) / validationProgress.total) * 100
    : 0;

  const isProcessing = isPending && validationProgress !== null;

  return (
    <div className="space-y-4">
      {/* Selection toolbar */}
      <div className="flex items-center justify-between gap-4 p-4 bg-muted/50 rounded-lg border">
        <div className="flex items-center gap-4">
          <Checkbox
            checked={allSelected}
            onCheckedChange={(checked) => {
              if (checked) {
                onSelectAll();
              } else {
                onDeselectAll();
              }
            }}
            aria-label="Select all invoices"
            disabled={isPending}
            className="h-5 w-5"
            data-indeterminate={someSelected && !allSelected}
          />

          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">
              {selectedCount > 0 ? (
                <>
                  <Badge variant="secondary" className="mr-2">
                    {selectedCount}
                  </Badge>
                  selected
                </>
              ) : (
                'Select invoices'
              )}
            </span>

            {selectedCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onDeselectAll}
                disabled={isPending}
                className="h-7"
              >
                <X className="h-3 w-3 mr-1" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {selectedCount > 0 && (
            <>
              <span className="text-xs text-muted-foreground">
                {selectedCount} of {totalCount} invoice(s)
              </span>

              <Button
                onClick={handleBulkValidate}
                disabled={isPending || selectedCount === 0}
                size="sm"
                className="gap-2"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Validating...
                  </>
                ) : (
                  <>
                    <FileCheck className="h-4 w-4" />
                    Validate Selected
                  </>
                )}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Progress indicator */}
      {validationProgress && (
        <Alert className={isProcessing ? 'border-blue-500' : 'border-green-500'}>
          <div className="flex items-start justify-between">
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                {isProcessing ? (
                  <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                ) : validationProgress.failed === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                ) : (
                  <AlertCircle className="h-4 w-4 text-orange-500" />
                )}
                <AlertTitle className="mb-0">
                  {isProcessing
                    ? 'Validating invoices...'
                    : validationProgress.failed === 0
                    ? 'Validation completed'
                    : 'Validation completed with errors'}
                </AlertTitle>
              </div>

              <AlertDescription>
                <div className="space-y-2">
                  <Progress value={progressPercentage} className="h-2" />

                  <div className="flex items-center gap-4 text-xs">
                    <span>
                      <strong>{validationProgress.completed}</strong> completed
                    </span>
                    {validationProgress.failed > 0 && (
                      <span className="text-destructive">
                        <strong>{validationProgress.failed}</strong> failed
                      </span>
                    )}
                    <span className="text-muted-foreground">
                      of {validationProgress.total} total
                    </span>
                  </div>
                </div>
              </AlertDescription>
            </div>

            {!isProcessing && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDismissProgress}
                className="h-6 w-6 p-0"
              >
                <X className="h-4 w-4" />
                <span className="sr-only">Dismiss</span>
              </Button>
            )}
          </div>
        </Alert>
      )}
    </div>
  );
}
