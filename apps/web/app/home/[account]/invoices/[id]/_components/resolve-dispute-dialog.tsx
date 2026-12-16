'use client';

import { useState, useTransition } from 'react';
import { Button } from '@kit/ui/button';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import {
  AlertTriangle,
  CheckCircle,
  Loader2,
} from 'lucide-react';

interface ResolveDisputeDialogProps {
  invoiceId: string;
  accountId: string;
  unresolvedCount: number;
  openTaskCount: number;
  onResolved: () => void;
}

export function ResolveDisputeDialog({
  invoiceId,
  accountId,
  unresolvedCount,
  openTaskCount,
  onResolved,
}: ResolveDisputeDialogProps) {
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState('');
  const [isPending, startTransition] = useTransition();

  const handleResolve = () => {
    if (!notes.trim()) {
      toast.error('Please provide resolution notes');
      return;
    }

    startTransition(async () => {
      try {
        const { resolveDisputeAction } = await import('../../_lib/server/resolve-dispute-action');
        const result = await resolveDisputeAction({
          invoiceId,
          accountId,
          resolutionNotes: notes.trim(),
        });

        if (result?.data) {
          toast.success(
            `Dispute resolved. ${result.data.discrepanciesResolved} discrepancy(ies) resolved, ${result.data.tasksClosed} task(s) closed.`
          );
          setOpen(false);
          setNotes('');
          onResolved();
        }
      } catch (error) {
        toast.error((error as Error).message || 'Failed to resolve dispute');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="default">
          <CheckCircle className="h-4 w-4 mr-2" />
          Resolve & Validate
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-orange-500" />
            Resolve Dispute
          </DialogTitle>
          <DialogDescription>
            This will resolve the dispute and move the invoice to validated status.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Summary of what will happen */}
          <div className="rounded-lg bg-muted p-4 space-y-2 text-sm">
            <p className="font-medium">The following actions will be performed:</p>
            <ul className="list-disc pl-5 space-y-1 text-muted-foreground">
              {unresolvedCount > 0 && (
                <li>
                  <span className="font-medium text-foreground">{unresolvedCount}</span> unresolved
                  discrepancy(ies) will be accepted as invoiced
                </li>
              )}
              {openTaskCount > 0 && (
                <li>
                  <span className="font-medium text-foreground">{openTaskCount}</span> open task(s)
                  will be closed
                </li>
              )}
              <li>Invoice status will change from <span className="font-medium text-foreground">disputed</span> to <span className="font-medium text-foreground">validated</span></li>
            </ul>
          </div>

          {/* Resolution notes */}
          <div className="space-y-2">
            <Label htmlFor="resolution-notes">
              Resolution notes <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="resolution-notes"
              placeholder="e.g., Resolved via email with vendor on Feb 20, agreed to accept invoiced rates"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="min-h-[100px]"
              disabled={isPending}
            />
            <p className="text-xs text-muted-foreground">
              Provide context for why the dispute is being resolved. This will be recorded in the audit trail.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleResolve}
            disabled={isPending || !notes.trim()}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Resolving...
              </>
            ) : (
              <>
                <CheckCircle className="h-4 w-4 mr-2" />
                Resolve & Validate
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
