'use client';

import { useState } from 'react';
import { LayoutTemplate, Check, X, AlertTriangle, RefreshCw, Globe } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Checkbox } from '@kit/ui/checkbox';
import { Label } from '@kit/ui/label';
import { cn } from '@kit/ui/cn';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { formatUomCode } from '../_lib/uom-display';

export interface TemplateMatchData {
  template: {
    id: string;
    name: string;
    charges: Array<{
      id: string;
      charge_code_id: string | null;
      uom: string;
      currency: string;
      amount: number;
      description: string | null;
      sort_order: number;
      charge_code?: {
        id: string;
        charge_code: number;
        charge_name: string;
        segment: string;
      } | null;
    }>;
  };
  matchDetails: {
    templateId: string;
    templateName: string;
    matchScore: number;
    originMatch: boolean;
    polMatch: boolean;
    podMatch: boolean;
    destinationMatch: boolean;
    containerMatch: boolean;
    originCountryMatch?: boolean;
    destinationCountryMatch?: boolean;
    containerTypeMatch?: boolean;
    containerSizeMatch?: boolean;
    transportModeMatch?: boolean;
  };
}

type MatchType = 'exact' | 'country' | 'none';

interface TemplateMatchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  matchData: TemplateMatchData | null;
  existingTemplateChargesCount: number;
  onApplyTemplate: (options: { replaceExisting: boolean }) => void;
  onRemoveTemplateCharges: () => void;
  onSkip: () => void;
  mode: 'apply' | 'remove' | 'replace';
}

export function TemplateMatchDialog({
  open,
  onOpenChange,
  matchData,
  existingTemplateChargesCount,
  onApplyTemplate,
  onRemoveTemplateCharges,
  onSkip,
  mode,
}: TemplateMatchDialogProps) {
  const [replaceExisting, setReplaceExisting] = useState(true);

  if (!matchData && mode !== 'remove') {
    return null;
  }

  const getMatchBadge = (isMatch: boolean, label: string, matchType: MatchType = isMatch ? 'exact' : 'none') => (
    <Badge
      variant={matchType !== 'none' ? 'default' : 'secondary'}
      className={cn(
        'text-xs',
        matchType === 'exact' && 'bg-green-100 text-green-700 border-green-300 dark:bg-green-900/30 dark:text-green-400 dark:border-green-700',
        matchType === 'country' && 'bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-700',
        matchType === 'none' && 'bg-muted text-muted-foreground'
      )}
    >
      {matchType === 'exact' && <Check className="h-3 w-3 mr-1" />}
      {matchType === 'country' && <Globe className="h-3 w-3 mr-1" />}
      {matchType === 'none' && <X className="h-3 w-3 mr-1" />}
      {label}
    </Badge>
  );

  /**
   * Determine the match type for origin based on exact match and country match flags.
   */
  const getOriginMatchType = (details: TemplateMatchData['matchDetails']): MatchType => {
    if (details.originMatch && !details.originCountryMatch) return 'exact';
    if (details.originCountryMatch) return 'country';
    return 'none';
  };

  /**
   * Determine the match type for destination based on exact match and country match flags.
   */
  const getDestinationMatchType = (details: TemplateMatchData['matchDetails']): MatchType => {
    if (details.destinationMatch && !details.destinationCountryMatch) return 'exact';
    if (details.destinationCountryMatch) return 'country';
    return 'none';
  };

  // Mode: Remove existing template charges (location changed, no new template found)
  if (mode === 'remove') {
    return (
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent className="max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              Remove Template Charges?
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3">
                <p>
                  The location combination has changed and no matching template was found for the new locations.
                </p>
                <p>
                  You have <strong>{existingTemplateChargesCount}</strong> template-linked charge(s) that may no longer be applicable.
                </p>
                <p className="text-sm text-muted-foreground">
                  Would you like to remove these charges or keep them (they will be unlinked from the template)?
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={onSkip}>
              Keep Charges (Unlink)
            </Button>
            <Button
              variant="destructive"
              onClick={onRemoveTemplateCharges}
            >
              Remove Charges
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  // Mode: Replace existing template with new one
  if (mode === 'replace' && matchData) {
    const originMatchType = getOriginMatchType(matchData.matchDetails);
    const destinationMatchType = getDestinationMatchType(matchData.matchDetails);

    return (
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent className="max-w-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-blue-500" />
              Different Template Found
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4">
                <p>
                  A different charge template matches the new location combination. Would you like to replace the existing template charges?
                </p>

                {/* Template Info */}
                <div className="p-3 border rounded-lg bg-blue-50/50">
                  <div className="flex items-center gap-2 mb-2">
                    <LayoutTemplate className="h-4 w-4 text-blue-600" />
                    <span className="font-medium text-blue-800">
                      {matchData.matchDetails.templateName}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      Score: {Number(matchData.matchDetails.matchScore).toFixed(1)}/4
                    </Badge>
                  </div>

                  {/* Match Details */}
                  <div className="flex flex-wrap gap-1.5 mb-3">
                    {getMatchBadge(matchData.matchDetails.originMatch, 'Origin', originMatchType)}
                    {getMatchBadge(matchData.matchDetails.polMatch, 'POL')}
                    {getMatchBadge(matchData.matchDetails.podMatch, 'POD')}
                    {getMatchBadge(matchData.matchDetails.destinationMatch, 'Dest', destinationMatchType)}
                  </div>

                  {/* Charges Preview */}
                  <div className="text-sm text-muted-foreground">
                    <strong>{matchData.template.charges.length}</strong> charges will be applied
                  </div>
                </div>

                <div className="text-sm text-amber-600 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  This will replace {existingTemplateChargesCount} existing template-linked charge(s).
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={onSkip}>
              Keep Current Charges
            </Button>
            <Button onClick={() => onApplyTemplate({ replaceExisting: true })}>
              Replace with New Template
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  // Mode: Apply new template (no existing template charges)
  if (mode === 'apply' && matchData) {
    const originMatchType = getOriginMatchType(matchData.matchDetails);
    const destinationMatchType = getDestinationMatchType(matchData.matchDetails);

    return (
      <AlertDialog open={open} onOpenChange={onOpenChange}>
        <AlertDialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <LayoutTemplate className="h-5 w-5 text-green-500" />
              Matching Template Found!
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-4">
                <p>
                  A charge template matches this location combination. Would you like to apply the template charges?
                </p>

                {/* Template Info */}
                <div className="p-3 border rounded-lg bg-green-50/50">
                  <div className="flex items-center gap-2 mb-2">
                    <LayoutTemplate className="h-4 w-4 text-green-600" />
                    <span className="font-medium text-green-800">
                      {matchData.matchDetails.templateName}
                    </span>
                    <Badge variant="outline" className="text-xs">
                      Score: {Number(matchData.matchDetails.matchScore).toFixed(1)}/4
                    </Badge>
                  </div>

                  {/* Match Details */}
                  <div className="flex flex-wrap gap-1.5">
                    {getMatchBadge(matchData.matchDetails.originMatch, 'Origin', originMatchType)}
                    {getMatchBadge(matchData.matchDetails.polMatch, 'POL')}
                    {getMatchBadge(matchData.matchDetails.podMatch, 'POD')}
                    {getMatchBadge(matchData.matchDetails.destinationMatch, 'Dest', destinationMatchType)}
                  </div>
                </div>

                {/* Charges Table */}
                <div className="border rounded-lg overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-[100px]">Code</TableHead>
                        <TableHead>Charge Name</TableHead>
                        <TableHead className="w-[80px]">Segment</TableHead>
                        <TableHead className="w-[100px] text-right">Amount</TableHead>
                        <TableHead className="w-[80px]">UOM</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {matchData.template.charges.map((charge) => (
                        <TableRow key={charge.id}>
                          <TableCell className="font-mono text-sm">
                            {charge.charge_code?.charge_code || '-'}
                          </TableCell>
                          <TableCell>
                            {charge.charge_code?.charge_name || charge.description || '-'}
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="text-xs">
                              {charge.charge_code?.segment || '-'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right font-medium">
                            {charge.currency} {charge.amount.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-muted-foreground text-sm">
                            <Badge variant="outline" className="font-mono text-xs">
                              {formatUomCode(charge.uom)}
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                {/* Replace existing option */}
                {existingTemplateChargesCount > 0 && (
                  <div className="flex items-center space-x-2 p-3 border rounded-lg bg-amber-50/50">
                    <Checkbox
                      id="replaceExisting"
                      checked={replaceExisting}
                      onCheckedChange={(checked) => setReplaceExisting(checked === true)}
                    />
                    <Label htmlFor="replaceExisting" className="text-sm">
                      Replace {existingTemplateChargesCount} existing template-linked charge(s)
                    </Label>
                  </div>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={onSkip}>
              Skip
            </Button>
            <Button onClick={() => onApplyTemplate({ replaceExisting })}>
              <LayoutTemplate className="h-4 w-4 mr-2" />
              Apply Template Charges
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }

  return null;
}
