'use client';

import { useState, useTransition } from 'react';
import { FileStack, Loader2 } from 'lucide-react';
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
import { toast } from '@kit/ui/sonner';

import { importSampleRateCards } from '../_lib/server/rate-card-actions';

interface ImportSampleRateCardsButtonProps {
  accountSlug: string;
}

export function ImportSampleRateCardsButton({ accountSlug }: ImportSampleRateCardsButtonProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleImport = () => {
    startTransition(async () => {
      try {
        const result = await importSampleRateCards(accountSlug);
        
        if (result.success) {
          toast.success(`Successfully imported ${result.imported} sample rate cards`);
          setOpen(false);
          // Reload the page to show new rate cards
          window.location.reload();
        } else {
          const errorMessage = result.errors.length > 0 
            ? result.errors.join(', ') 
            : 'Failed to import sample rate cards';
          toast.error(errorMessage);
        }
      } catch (error) {
        toast.error('An unexpected error occurred while importing sample rate cards');
        console.error('Import error:', error);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileStack className="mr-2 h-4 w-4" />
          Import Samples
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Import Sample Rate Cards</DialogTitle>
          <DialogDescription>
            This will import a set of pre-configured sample rate cards into your account. 
            These samples include common carriers and routes to help you get started quickly.
          </DialogDescription>
        </DialogHeader>
        
        <div className="my-6 space-y-4">
          <div className="rounded-lg bg-blue-50 dark:bg-blue-950/20 p-4 text-sm">
            <p className="font-medium text-blue-900 dark:text-blue-100 mb-2">
              Sample rate cards include:
            </p>
            <ul className="list-disc list-inside space-y-1 text-blue-800 dark:text-blue-200">
              <li>ANLU - China to Australia routes</li>
              <li>Ocean Freight Inc - Trans-Pacific services</li>
              <li>Trans-Pacific Lines - Various international routes</li>
              <li>Multiple currency support (USD, AUD)</li>
              <li>Transit time configurations</li>
            </ul>
          </div>
          
          <div className="rounded-lg bg-orange-50 dark:bg-orange-950/20 p-4 text-sm">
            <p className="text-orange-800 dark:text-orange-200">
              <strong>Note:</strong> If rate cards with the same IDs already exist in your account, 
              they will be skipped to avoid duplicates.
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
            onClick={handleImport}
            disabled={isPending}
          >
            {isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Importing...
              </>
            ) : (
              <>
                <FileStack className="mr-2 h-4 w-4" />
                Import Sample Rate Cards
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}