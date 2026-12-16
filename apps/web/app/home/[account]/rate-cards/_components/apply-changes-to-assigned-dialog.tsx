'use client';

import { useState, useTransition } from 'react';
import { CheckCircle, AlertTriangle, Loader2, RefreshCw } from 'lucide-react';

import { Button } from '@kit/ui/button';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Badge } from '@kit/ui/badge';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { toast } from '@kit/ui/sonner';

import { applyChangesToAssignedRateCardsAction } from '../_lib/server/lsp-rate-card-actions';

interface ApplyChangesToAssignedDialogProps {
  rateCardId: string;
  lspAccountId: string;
  assignedCount?: number;
  children?: React.ReactNode;
}

export function ApplyChangesToAssignedDialog({
  rateCardId,
  lspAccountId,
  assignedCount = 0,
  children
}: ApplyChangesToAssignedDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [changeType, setChangeType] = useState<'lane_pairs' | 'charges' | 'all'>('all');
  const [isPending, startTransition] = useTransition();
  const [results, setResults] = useState<any>(null);

  const handleApplyChanges = () => {
    startTransition(async () => {
      try {
        const result = await applyChangesToAssignedRateCardsAction({
          parentRateCardId: rateCardId,
          lspAccountId,
          changeType
        });

        setResults(result);
        
        if (result.success) {
          toast.success(`Successfully updated ${result.updatedCount} assigned rate cards`);
        } else {
          toast.error('Failed to apply changes');
        }
      } catch (error) {
        console.error('Error applying changes:', error);
        toast.error('An error occurred while applying changes');
      }
    });
  };

  const defaultTrigger = (
    <Button variant="outline" size="sm">
      <RefreshCw className="h-4 w-4 mr-2" />
      Apply to Assigned ({assignedCount})
    </Button>
  );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {children || defaultTrigger}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Apply Changes to Assigned Rate Cards</DialogTitle>
          <DialogDescription>
            Update all rate cards that were assigned to customers from this LSP rate card.
            This will synchronize changes across all assignments.
          </DialogDescription>
        </DialogHeader>

        {!results ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 border rounded-lg">
              <div>
                <p className="font-medium">Assigned Rate Cards</p>
                <p className="text-sm text-muted-foreground">
                  {assignedCount} rate cards will be updated
                </p>
              </div>
              <Badge variant="secondary">{assignedCount}</Badge>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">What to update:</label>
              <Select
                value={changeType}
                onValueChange={(value: 'lane_pairs' | 'charges' | 'all') => setChangeType(value)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Changes (Lane Pairs & Charges)</SelectItem>
                  <SelectItem value="lane_pairs">Lane Pairs Only</SelectItem>
                  <SelectItem value="charges">Charges Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                This action will overwrite the existing lane pairs and charges in all assigned rate cards.
                This cannot be undone.
              </AlertDescription>
            </Alert>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-5 w-5 text-green-600" />
              <div>
                <p className="font-medium">Changes Applied Successfully</p>
                <p className="text-sm text-muted-foreground">
                  Updated {results.updatedCount} of {results.totalAssigned} assigned rate cards
                </p>
              </div>
            </div>

            {results.errorCount > 0 && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  {results.errorCount} rate cards failed to update. Check the details below.
                </AlertDescription>
              </Alert>
            )}

            <div className="max-h-32 overflow-y-auto space-y-1">
              {results.results?.map((result: any, index: number) => (
                <div key={index} className="flex items-center justify-between text-sm p-2 border rounded">
                  <span>{result.rateCardName}</span>
                  <Badge variant={result.success ? "success" : "destructive"}>
                    {result.success ? "Updated" : "Failed"}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        <DialogFooter>
          {!results ? (
            <>
              <Button variant="outline" onClick={() => setIsOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleApplyChanges} disabled={isPending}>
                {isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Apply Changes
              </Button>
            </>
          ) : (
            <Button onClick={() => setIsOpen(false)}>
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Hook to check if a rate card has assigned children
export function useAssignedRateCardsCount(rateCardId: string) {
  // This would typically be a query hook, but for now we'll return a placeholder
  // In a real implementation, you'd query the database for parent_rate_card_id matches
  return 0;
}