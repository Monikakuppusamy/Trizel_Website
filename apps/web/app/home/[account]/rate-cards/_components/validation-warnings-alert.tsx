'use client';

import { AlertTriangle, ChevronDown, ChevronUp, X, Info, CheckCircle2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { clearNeedsReviewFlag } from '../_lib/server/rate-card-actions';

interface ValidationWarning {
  rowIndex: number;
  field: string;
  value: string;
  message: string;
}

interface ApprovalMetadata {
  needs_review?: boolean;
  needs_review_reason?: string;
  flagged_at?: string;
  validation_warnings?: ValidationWarning[];
}

interface ValidationWarningsAlertProps {
  approvalMetadata?: ApprovalMetadata | null;
  rateCardId?: string;
  onDismiss?: () => void;
}

// Map field names to more readable labels
const fieldLabels: Record<string, string> = {
  port_of_loading_code: 'Port of Loading',
  port_of_discharge_code: 'Port of Discharge',
  origin_location_code: 'Origin Location',
  delivery_location_code: 'Delivery Location',
  carrier_code: 'Carrier',
  currency_code: 'Currency',
  incoterms: 'Incoterms',
  container_type: 'Container Type',
  container_size: 'Container Size',
  service_type: 'Service Type',
  charge_code: 'Charge Code',
  unit: 'Unit',
  charge_segment: 'Charge Segment',
  segment: 'Charge Segment',
};

function getFieldLabel(field: string): string {
  return fieldLabels[field] || field.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

// Humanize common validation error messages
function humanizeMessage(message: string, field: string): string {
  // Handle raw Zod enum errors
  if (message.includes('Invalid enum value')) {
    if (field === 'charge_segment' || field === 'segment') {
      return 'Invalid value. Must be Origin (ORG), Port-to-Port (PTP), Destination (DEST), or Management (MGMT).';
    }
    // Generic enum error cleanup — strip the raw values list
    return message.replace(/Invalid enum value\. Expected.*?, received/, 'Invalid value. Received');
  }
  return message;
}

// Group warnings by row index for better display
function groupWarningsByRow(warnings: ValidationWarning[]): Map<number, ValidationWarning[]> {
  const grouped = new Map<number, ValidationWarning[]>();
  warnings.forEach(warning => {
    const existing = grouped.get(warning.rowIndex) || [];
    grouped.set(warning.rowIndex, [...existing, warning]);
  });
  return grouped;
}

export function ValidationWarningsAlert({ approvalMetadata, rateCardId, onDismiss }: ValidationWarningsAlertProps) {
  const [isExpanded, setIsExpanded] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [isCleared, setIsCleared] = useState(false);

  if (!approvalMetadata?.needs_review || isCleared) {
    return null;
  }

  const warnings = approvalMetadata.validation_warnings || [];
  const hasWarnings = warnings.length > 0;
  const groupedWarnings = hasWarnings ? groupWarningsByRow(warnings) : new Map();

  const handleMarkAsReviewed = () => {
    if (!rateCardId) return;
    startTransition(async () => {
      const result = await clearNeedsReviewFlag(rateCardId);
      if (result.success) {
        setIsCleared(true);
        toast.success('Rate card marked as reviewed');
      } else {
        toast.error(result.error || 'Failed to clear review flag');
      }
    });
  };

  return (
    <Alert className="border-yellow-300 bg-yellow-50 dark:bg-yellow-950/30 dark:border-yellow-700">
      <AlertTriangle className="h-5 w-5 text-yellow-600 dark:text-yellow-400" />
      <AlertTitle className="flex items-center justify-between text-yellow-800 dark:text-yellow-200">
        <span className="flex items-center gap-2">
          Needs Review
          {hasWarnings && (
            <Badge variant="outline" className="text-yellow-700 border-yellow-400 dark:text-yellow-300 dark:border-yellow-600">
              {warnings.length} warning{warnings.length !== 1 ? 's' : ''}
            </Badge>
          )}
        </span>
        <div className="flex items-center gap-2">
          {rateCardId && (
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 border-yellow-400 bg-yellow-100 hover:bg-green-100 hover:border-green-400 dark:bg-yellow-900/50 dark:hover:bg-green-900/50 dark:border-yellow-600 dark:hover:border-green-600"
              onClick={handleMarkAsReviewed}
              disabled={isPending}
              data-test="mark-as-reviewed-button"
            >
              {isPending ? (
                <Spinner className="h-3 w-3" />
              ) : (
                <CheckCircle2 className="h-3 w-3" />
              )}
              Mark as Reviewed
            </Button>
          )}
          {onDismiss && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 hover:bg-yellow-200 dark:hover:bg-yellow-800"
              onClick={onDismiss}
            >
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      </AlertTitle>
      <AlertDescription className="text-yellow-700 dark:text-yellow-300 mt-2">
        <p className="mb-2">
          {approvalMetadata.needs_review_reason || 'This rate card was flagged for review during upload.'}
        </p>

        {approvalMetadata.flagged_at && (
          <p className="text-xs text-yellow-600 dark:text-yellow-400 mb-3">
            Flagged on: {new Date(approvalMetadata.flagged_at).toLocaleDateString('en-US', { timeZone: 'UTC' })}
          </p>
        )}

        {hasWarnings && (
          <Collapsible open={isExpanded} onOpenChange={setIsExpanded} className="mt-3">
            <CollapsibleTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="w-full justify-between border-yellow-400 bg-yellow-100 hover:bg-yellow-200 dark:bg-yellow-900/50 dark:hover:bg-yellow-900 dark:border-yellow-600"
              >
                <span className="flex items-center gap-2">
                  <Info className="h-4 w-4" />
                  View validation details
                </span>
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-3">
              <Card className="border-yellow-300 bg-white/50 dark:bg-yellow-950/20 dark:border-yellow-700">
                <CardHeader className="py-3">
                  <CardTitle className="text-sm font-medium text-yellow-800 dark:text-yellow-200">
                    Items to Review
                  </CardTitle>
                </CardHeader>
                <CardContent className="pt-0">
                  <div className="space-y-3 max-h-64 overflow-y-auto">
                    {Array.from(groupedWarnings.entries()).map(([rowIndex, rowWarnings]) => (
                      <div
                        key={rowIndex}
                        className="border-l-2 border-yellow-400 pl-3 py-1"
                      >
                        <div className="text-xs font-medium text-yellow-700 dark:text-yellow-300 mb-1">
                          Row {rowIndex + 1}
                        </div>
                        <ul className="space-y-1">
                          {rowWarnings.map((warning: ValidationWarning, idx: number) => (
                            <li key={idx} className="text-sm text-yellow-700 dark:text-yellow-400">
                              <span className="font-medium">{getFieldLabel(warning.field)}</span>
                              {warning.value && (
                                <span className="mx-1">
                                  &quot;<code className="bg-yellow-200/50 dark:bg-yellow-800/50 px-1 rounded text-xs">{warning.value}</code>&quot;
                                </span>
                              )}
                              <span className="text-yellow-600 dark:text-yellow-500">
                                — {humanizeMessage(warning.message, warning.field)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </CollapsibleContent>
          </Collapsible>
        )}

        {!hasWarnings && (
          <p className="text-sm mt-2 italic">
            No specific validation details available. Please review the rate card data manually.
          </p>
        )}

        <p className="text-xs mt-3 text-yellow-600 dark:text-yellow-500">
          You can edit the rate card to fix issues, or click &quot;Mark as Reviewed&quot; to acknowledge and clear this flag.
        </p>
      </AlertDescription>
    </Alert>
  );
}
