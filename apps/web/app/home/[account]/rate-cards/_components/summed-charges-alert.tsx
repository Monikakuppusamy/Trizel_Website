'use client';

import { Info, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';

import { formatUomCode } from '../_lib/uom-display';

// Mirrors SummedDuplicateCharge in rate-card-upload.ts. Persisted as
// approval_metadata.summed_charges when the CSV contained multiple lines for
// the same (chargeCode, uom, currency) on one lane, which the parser summed
// into a single ParsedCharge per RC-24 rule 1.
export interface SummedCharge {
  laneOrigin: string;
  laneDestination: string;
  chargeCode: string;
  chargeName?: string;
  uom: string;
  currency: string;
  occurrences: number[]; // individual amounts in order of appearance
  total: number;         // sum of all occurrences
}

interface SummedChargesAlertProps {
  // Pass approval_metadata directly off the rate card row.
  approvalMetadata?:
    | {
        summed_charges?: SummedCharge[] | null;
        summed_charges_at?: string | null;
      }
    | null;
}

export function SummedChargesAlert({ approvalMetadata }: SummedChargesAlertProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  const entries = approvalMetadata?.summed_charges ?? [];
  if (!Array.isArray(entries) || entries.length === 0) {
    return null;
  }

  return (
    <Alert className="border-blue-300 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-700">
      <Info className="h-5 w-5 text-blue-600 dark:text-blue-400" />
      <AlertTitle className="flex items-center justify-between text-blue-800 dark:text-blue-200">
        <span className="flex items-center gap-2">
          Duplicate charge lines summed during upload
          <Badge
            variant="outline"
            className="border-blue-400 text-blue-700 dark:text-blue-300 dark:border-blue-600"
          >
            {entries.length} merged
          </Badge>
        </span>
      </AlertTitle>
      <AlertDescription className="mt-2 text-blue-700 dark:text-blue-300">
        <p className="mb-2">
          The uploaded CSV had {entries.length} case{entries.length !== 1 ? 's' : ''} where the same
          charge code appeared more than once on the same lane with the same Unit of Measure and
          currency. These lines were summed into a single charge entry. Please confirm the totals
          below are correct — if any of these were accidental double-entries in the source CSV, fix
          the template and re-upload, otherwise no action is needed.
        </p>

        <p className="mb-2 text-xs">
          Note: different-currency entries (e.g. CNY origin charges + USD port-to-port charges for
          the same charge code) are preserved as separate lines and do not appear here.
        </p>

        {approvalMetadata?.summed_charges_at && (
          <p className="text-xs text-blue-600 dark:text-blue-400 mb-3">
            Detected on: {new Date(approvalMetadata.summed_charges_at).toLocaleString('en-US', { timeZone: 'UTC' })}
          </p>
        )}

        <Collapsible open={isExpanded} onOpenChange={setIsExpanded} className="mt-3">
          <CollapsibleTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-between border-blue-400 bg-blue-100 hover:bg-blue-200 dark:bg-blue-900/50 dark:hover:bg-blue-900 dark:border-blue-600"
              data-test="summed-charges-toggle"
            >
              <span>View summed charges</span>
              {isExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-3">
            <Card className="border-blue-300 bg-white/50 dark:bg-blue-950/20 dark:border-blue-700">
              <CardHeader className="py-3">
                <CardTitle className="text-sm font-medium text-blue-800 dark:text-blue-200">
                  Merged charge lines
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-3 max-h-72 overflow-y-auto">
                  {entries.map((entry, idx) => {
                    const lane = `${entry.laneOrigin || '?'} → ${entry.laneDestination || '?'}`;
                    const name = entry.chargeName ? ` (${entry.chargeName})` : '';
                    const breakdown = entry.occurrences.join(' + ');
                    return (
                      <div
                        key={idx}
                        className="border-l-2 border-blue-400 pl-3 py-1"
                        data-test={`summed-charge-row-${idx}`}
                      >
                        <div className="text-xs font-medium text-blue-700 dark:text-blue-300 mb-1">
                          {lane}
                        </div>
                        <div className="text-sm text-blue-800 dark:text-blue-200">
                          Charge{' '}
                          <code className="bg-blue-200/50 dark:bg-blue-800/50 px-1 rounded text-xs">
                            {entry.chargeCode}
                          </code>
                          {name} · UoM <em>{formatUomCode(entry.uom)}</em>
                        </div>
                        <div className="text-xs text-blue-600 dark:text-blue-400 mt-1">
                          {entry.occurrences.length} lines summed:{' '}
                          <strong>
                            {breakdown} = {entry.total} {entry.currency}
                          </strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </CollapsibleContent>
        </Collapsible>

        <p className="text-xs mt-3 text-blue-600 dark:text-blue-500">
          To adjust a summed charge, edit the rate card and modify the line directly. To change the
          summing behaviour, fix the source CSV so each charge code appears only once per
          (lane, UoM, currency) and re-upload.
        </p>
      </AlertDescription>
    </Alert>
  );
}
