'use client';

import { useState } from 'react';
import { AlertTriangle, Plus, Check, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Separator } from '@kit/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

export interface ParentTemplate {
  id: string;
  name: string;
  origin_location_code: string | null;
  pol_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  specificity_score: number;
  charge_count: number;
}

export interface ChargeComparison {
  charge_code_id: string | null;
  charge_code: string | null;
  charge_name: string | null;
  status: 'missing' | 'modified' | 'added' | 'unchanged';
  parent_amount: number | null;
  parent_currency: string | null;
  template_amount: number | null;
  template_currency: string | null;
  uom: string | null;
}

interface InheritanceWarningDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  parentTemplate: ParentTemplate;
  comparisons: ChargeComparison[];
  onAddMissing: (missingCharges: ChargeComparison[]) => void;
  onAcknowledge: (reason: string) => void;
  onCancel: () => void;
}

export function InheritanceWarningDialog({
  open,
  onOpenChange,
  parentTemplate,
  comparisons,
  onAddMissing,
  onAcknowledge,
  onCancel,
}: InheritanceWarningDialogProps) {
  const [acknowledgmentReason, setAcknowledgmentReason] = useState('');
  const [showReasonInput, setShowReasonInput] = useState(false);

  const missingCharges = comparisons.filter(c => c.status === 'missing');
  const modifiedCharges = comparisons.filter(c => c.status === 'modified');
  const addedCharges = comparisons.filter(c => c.status === 'added');

  const hasDeviations = missingCharges.length > 0 || modifiedCharges.length > 0;

  const handleAddMissing = () => {
    onAddMissing(missingCharges);
    onOpenChange(false);
  };

  const handleProceed = () => {
    if (!showReasonInput) {
      setShowReasonInput(true);
      return;
    }

    if (!acknowledgmentReason.trim()) {
      return;
    }

    onAcknowledge(acknowledgmentReason);
    onOpenChange(false);
  };

  const handleCancel = () => {
    setShowReasonInput(false);
    setAcknowledgmentReason('');
    onCancel();
    onOpenChange(false);
  };

  const formatLocation = (template: ParentTemplate) => {
    const locations = [];
    if (template.origin_location_code) locations.push(`Origin: ${template.origin_location_code}`);
    if (template.pol_code) locations.push(`POL: ${template.pol_code}`);
    if (template.pod_code) locations.push(`POD: ${template.pod_code}`);
    if (template.destination_location_code) locations.push(`Dest: ${template.destination_location_code}`);
    return locations.join(' > ') || 'All locations';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-amber-600">
            <AlertTriangle className="h-5 w-5" />
            Inheritance Deviation Detected
          </DialogTitle>
          <DialogDescription>
            This template is more specific than an existing template. Review the differences below.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="flex-1 pr-4">
          <div className="space-y-6">
            {/* Parent Template Info */}
            <div className="rounded-lg border p-4 bg-muted/50">
              <h4 className="font-medium text-sm mb-2">Parent Template</h4>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium">{parentTemplate.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatLocation(parentTemplate)}
                  </p>
                </div>
                <Badge variant="secondary">
                  {parentTemplate.charge_count} charges
                </Badge>
              </div>
            </div>

            {/* Impact Warning */}
            <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 p-4">
              <p className="text-sm text-amber-800 dark:text-amber-200">
                If you proceed without these charges, rate cards matching your template&apos;s locations
                will <strong>NOT</strong> include them, while less specific routes will. This may cause
                pricing inconsistencies between related lanes.
              </p>
            </div>

            <Separator />

            {/* Missing Charges */}
            {missingCharges.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-medium text-sm flex items-center gap-2">
                    <X className="h-4 w-4 text-red-500" />
                    Missing Charges ({missingCharges.length})
                  </h4>
                </div>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Charge</TableHead>
                      <TableHead>UOM</TableHead>
                      <TableHead className="text-right">Parent Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {missingCharges.map((charge, index) => (
                      <TableRow key={index}>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {charge.charge_code || 'N/A'}
                          </span>
                          {charge.charge_name && (
                            <span className="text-xs text-muted-foreground ml-2">
                              {charge.charge_name}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">{charge.uom}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {charge.parent_currency} {charge.parent_amount?.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Modified Charges */}
            {modifiedCharges.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-medium text-sm flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                  Modified Charges ({modifiedCharges.length})
                </h4>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Charge</TableHead>
                      <TableHead className="text-right">Parent</TableHead>
                      <TableHead className="text-right">Your Template</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {modifiedCharges.map((charge, index) => (
                      <TableRow key={index}>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {charge.charge_code || 'N/A'}
                          </span>
                          {charge.charge_name && (
                            <span className="text-xs text-muted-foreground ml-2">
                              {charge.charge_name}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm text-muted-foreground">
                          {charge.parent_currency} {charge.parent_amount?.toFixed(2)}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {charge.template_currency} {charge.template_amount?.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Added Charges */}
            {addedCharges.length > 0 && (
              <div className="space-y-3">
                <h4 className="font-medium text-sm flex items-center gap-2">
                  <Plus className="h-4 w-4 text-green-500" />
                  Added Charges ({addedCharges.length})
                </h4>
                <p className="text-sm text-muted-foreground">
                  These charges are new in your template (not in parent).
                </p>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Charge</TableHead>
                      <TableHead>UOM</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {addedCharges.map((charge, index) => (
                      <TableRow key={index}>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {charge.charge_code || 'Custom'}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm">{charge.uom}</TableCell>
                        <TableCell className="text-right font-mono text-sm">
                          {charge.template_currency} {charge.template_amount?.toFixed(2)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Acknowledgment Reason */}
            {showReasonInput && (
              <div className="space-y-2">
                <Separator />
                <Label htmlFor="reason" className="text-sm font-medium">
                  Reason for proceeding without parent charges *
                </Label>
                <Textarea
                  id="reason"
                  placeholder="e.g., This lane has special pricing agreement with carrier..."
                  value={acknowledgmentReason}
                  onChange={(e) => setAcknowledgmentReason(e.target.value)}
                  className="min-h-[80px]"
                />
                <p className="text-xs text-muted-foreground">
                  This reason will be recorded for audit purposes.
                </p>
              </div>
            )}
          </div>
        </ScrollArea>

        <DialogFooter className="flex-col sm:flex-row gap-2 pt-4 border-t">
          {hasDeviations && !showReasonInput && (
            <Button
              type="button"
              variant="default"
              onClick={handleAddMissing}
              className="flex items-center gap-2"
            >
              <Plus className="h-4 w-4" />
              Add Missing Charges
            </Button>
          )}

          <div className="flex gap-2 ml-auto">
            <Button type="button" variant="outline" onClick={handleCancel}>
              Cancel
            </Button>
            {hasDeviations && (
              <Button
                type="button"
                variant={showReasonInput ? 'default' : 'secondary'}
                onClick={handleProceed}
                disabled={showReasonInput && !acknowledgmentReason.trim()}
              >
                {showReasonInput ? (
                  <>
                    <Check className="h-4 w-4 mr-2" />
                    Acknowledge & Save
                  </>
                ) : (
                  'Proceed Without Adding'
                )}
              </Button>
            )}
            {!hasDeviations && (
              <Button type="button" onClick={() => onOpenChange(false)}>
                Continue
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
