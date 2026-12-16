'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, AlertTriangle } from 'lucide-react';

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
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Label } from '@kit/ui/label';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';

import { archiveRateCardAction } from '../_lib/server/rate-card-vendor-actions';

interface ArchiveRateCardDialogProps {
  rateCardId: string;
  rateCardName: string;
  isActive: boolean;
  versionNumber?: number;
  hasNewerVersion?: boolean;
  trigger?: React.ReactNode;
}

export function ArchiveRateCardDialog({
  rateCardId,
  rateCardName,
  isActive,
  versionNumber,
  hasNewerVersion,
  trigger,
}: ArchiveRateCardDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [archiveNotes, setArchiveNotes] = useState('');
  const [isPending, startTransition] = useTransition();

  const handleArchive = () => {
    startTransition(async () => {
      try {
        const result = await archiveRateCardAction({
          rate_card_id: rateCardId,
          archive_notes: archiveNotes,
          is_active: !isActive, // Toggle the active state
        });

        if (result.success) {
          toast.success(
            isActive 
              ? 'Rate card archived successfully' 
              : 'Rate card reactivated successfully'
          );
          setOpen(false);
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to update rate card status');
        }
      } catch (error) {
        console.error('Error archiving rate card:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline">
            <Archive className="mr-2 h-4 w-4" />
            {isActive ? 'Archive' : 'Reactivate'}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {isActive ? 'Archive Rate Card' : 'Reactivate Rate Card'}
          </DialogTitle>
          <DialogDescription>
            {isActive 
              ? 'Archiving this rate card will make it inactive. It will no longer be available for new shipments but existing shipments can continue to use it.'
              : 'Reactivating this rate card will make it available for use again.'
            }
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Rate Card</Label>
            <div className="text-sm">
              <p className="font-medium">{rateCardName}</p>
              {versionNumber && (
                <p className="text-muted-foreground">Version {versionNumber}</p>
              )}
            </div>
          </div>

          {hasNewerVersion && isActive && (
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                A newer version of this rate card exists. Consider if you want to archive this version.
              </AlertDescription>
            </Alert>
          )}
          
          <div className="space-y-2">
            <Label htmlFor="archive-notes">
              {isActive ? 'Archive Notes (Optional)' : 'Reactivation Notes (Optional)'}
            </Label>
            <Textarea
              id="archive-notes"
              placeholder={
                isActive 
                  ? "Reason for archiving this rate card..."
                  : "Reason for reactivating this rate card..."
              }
              value={archiveNotes}
              onChange={(e) => setArchiveNotes(e.target.value)}
              className="min-h-[100px]"
            />
          </div>

          <div className="rounded-lg bg-muted p-3 text-sm">
            <p className="font-medium mb-1">What happens when you {isActive ? 'archive' : 'reactivate'}:</p>
            <ul className="list-disc list-inside space-y-1 text-muted-foreground">
              {isActive ? (
                <>
                  <li>The rate card status changes to inactive</li>
                  <li>It won&apos;t appear in active rate card lists</li>
                  <li>New shipments cannot use this rate card</li>
                  <li>Existing shipments continue unaffected</li>
                  <li>You can reactivate it anytime</li>
                </>
              ) : (
                <>
                  <li>The rate card becomes active again</li>
                  <li>It appears in active rate card lists</li>
                  <li>New shipments can use this rate card</li>
                  <li>All settings remain unchanged</li>
                </>
              )}
            </ul>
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
            onClick={handleArchive} 
            disabled={isPending}
            variant={isActive ? "destructive" : "default"}
          >
            {isPending ? (isActive ? 'Archiving...' : 'Reactivating...') : (isActive ? 'Archive Rate Card' : 'Reactivate Rate Card')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}