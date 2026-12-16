'use client';

import { useState } from 'react';
import { GitCompare } from 'lucide-react';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import { RateComparisonView } from './rate-comparison-view';

interface RateComparisonButtonProps {
  selectedRateCards: string[];
  accountSlug: string;
  accountId: string;
  disabled?: boolean;
}

export function RateComparisonButton({
  selectedRateCards,
  accountSlug,
  accountId,
  disabled = false
}: RateComparisonButtonProps) {
  const [open, setOpen] = useState(false);

  const handleCompare = () => {
    if (selectedRateCards.length < 2) {
      toast.error('Please select at least 2 rate cards to compare');
      return;
    }
    
    if (selectedRateCards.length > 5) {
      toast.error('You can compare up to 5 rate cards at a time');
      return;
    }
    
    // Open comparison modal
    setOpen(true);
  };

  return (
    <>
      <Button
        onClick={handleCompare}
        disabled={disabled || selectedRateCards.length < 2}
        variant="outline"
      >
        <GitCompare className="mr-2 h-4 w-4" />
        Compare Rates
        {selectedRateCards.length > 0 && (
          <Badge variant="secondary" className="ml-2">
            {selectedRateCards.length}
          </Badge>
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Rate Comparison</DialogTitle>
            <DialogDescription>
              Compare rates across {selectedRateCards.length} selected rate cards
            </DialogDescription>
          </DialogHeader>
          
          <RateComparisonView 
            selectedRateCardIds={selectedRateCards}
            accountId={accountId}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}