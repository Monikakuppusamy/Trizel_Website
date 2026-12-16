'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@kit/ui/alert-dialog';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';

import { deleteRateCard } from '../_lib/server/rate-card-actions';

interface DeleteRateCardDialogProps {
  rateCardId: string;
  rateCardName: string;
  accountSlug: string;
  canDelete?: boolean;
  trigger?: React.ReactNode;
}

export function DeleteRateCardDialog({
  rateCardId,
  rateCardName,
  accountSlug,
  canDelete = true,
  trigger,
}: DeleteRateCardDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleDelete = async () => {
    if (!canDelete) return;

    startTransition(async () => {
      try {
        // Get account ID from slug
        const { getAccountIdBySlug } = await import('../_lib/server/rate-card-actions');
        const accountId = await getAccountIdBySlug(accountSlug);
        
        const result = await deleteRateCard(rateCardId, accountId);

        if (result.success) {
          toast.success('Rate card deleted successfully');
          setOpen(false);
          // Force a redirect to refresh the page completely
          router.push(`/home/${accountSlug}/rate-cards`);
          router.refresh();
        } else {
          toast.error('Failed to delete rate card', {
            description: result.error || 'Please try again',
          });
        }
      } catch (error) {
        console.error('Error deleting rate card:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        {trigger || (
          <Button
            variant="ghost"
            size="icon"
            disabled={!canDelete}
            title={canDelete ? 'Delete rate card' : 'Cannot delete approved rate cards'}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete Rate Card</AlertDialogTitle>
          <AlertDialogDescription>
            Are you sure you want to delete the rate card &quot;{rateCardName}&quot;? 
            This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="mt-4 text-sm text-muted-foreground">
          <p className="mb-2">This will permanently remove:</p>
          <ul className="list-disc list-inside space-y-1">
            <li>All lane pairs associated with this rate card</li>
            <li>All charges for those lane pairs</li>
            <li>All comments and approval history</li>
          </ul>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={handleDelete} disabled={isPending}>
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Deleting...
              </>
            ) : (
              <>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete
              </>
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}