'use client';

import { AlertTriangle, XCircle } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import type { OverlapConflict } from '../_lib/server/template-overlap.service';

interface OverlapWarningDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conflicts: OverlapConflict[];
  onConfirm: () => void;
  isPending: boolean;
}

export function OverlapWarningDialog({
  open,
  onOpenChange,
  conflicts,
  onConfirm,
  isPending,
}: OverlapWarningDialogProps) {
  const errors = conflicts.filter((c) => c.type === 'error');
  const warnings = conflicts.filter((c) => c.type === 'warning');
  const hasErrors = errors.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {hasErrors ? (
              <><XCircle className="h-5 w-5 text-destructive" /> Charge Conflicts Found</>
            ) : (
              <><AlertTriangle className="h-5 w-5 text-yellow-500" /> Overlap Warnings</>
            )}
          </DialogTitle>
          <DialogDescription>
            {hasErrors
              ? 'The following conflicts must be resolved before saving.'
              : 'The following overlaps were detected. You can proceed if these are intentional.'}
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[300px] overflow-y-auto space-y-3">
          {errors.map((conflict, i) => (
            <Alert key={`error-${i}`} variant="destructive">
              <XCircle className="h-4 w-4" />
              <AlertTitle className="text-sm font-medium">
                Duplicate charge in &quot;{conflict.conflictingTemplateName}&quot;
              </AlertTitle>
              <AlertDescription className="text-xs mt-1">
                {conflict.message}
              </AlertDescription>
            </Alert>
          ))}

          {warnings.map((conflict, i) => (
            <Alert key={`warn-${i}`}>
              <AlertTriangle className="h-4 w-4 text-yellow-500" />
              <AlertTitle className="text-sm font-medium">
                {conflict.rule === 'hierarchy_override'
                  ? `Overrides "${conflict.conflictingTemplateName}"`
                  : `Overlap with "${conflict.conflictingTemplateName}"`}
              </AlertTitle>
              <AlertDescription className="text-xs mt-1">
                {conflict.message}
              </AlertDescription>
            </Alert>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {!hasErrors && (
            <Button onClick={onConfirm} disabled={isPending}>
              {isPending ? 'Saving...' : 'Save Anyway'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
