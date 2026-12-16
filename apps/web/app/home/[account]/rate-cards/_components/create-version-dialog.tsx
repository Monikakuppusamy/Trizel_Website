'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { GitBranch } from 'lucide-react';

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
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';

import { createRateCardVersionAction } from '../_lib/server/rate-card-vendor-actions';

interface CreateVersionDialogProps {
  rateCardId: string;
  rateCardName: string;
  accountSlug: string;
  trigger?: React.ReactNode;
  rejectionContext?: string;
}

export function CreateVersionDialog({
  rateCardId,
  rateCardName,
  accountSlug,
  trigger,
  rejectionContext,
}: CreateVersionDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [versionNotes, setVersionNotes] = useState(
    rejectionContext ? `Revision after rejection: ${rejectionContext}` : ''
  );
  const [isPending, startTransition] = useTransition();

  const handleCreateVersion = () => {
    startTransition(async () => {
      try {
        const result = await createRateCardVersionAction({
          rate_card_id: rateCardId,
          version_notes: versionNotes,
        });

        if (result.success && result.data?.newRateCardId) {
          toast.success('New version created successfully');
          setOpen(false);
          // Navigate to the new version's edit page
          router.push(`/home/${accountSlug}/rate-cards/${result.data.newRateCardId}/edit`);
        } else {
          toast.error(result.error || 'Failed to create new version');
        }
      } catch (error) {
        console.error('Error creating version:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <GitBranch className="mr-2 h-4 w-4" />
            Create New Version
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Create New Version</DialogTitle>
          <DialogDescription>
            {rejectionContext
              ? 'This rate card was rejected. Creating a new version will allow you to address feedback:'
              : 'This rate card is approved and cannot be edited directly. Creating a new version will:'}
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <ul className="list-disc list-inside space-y-2 text-sm text-muted-foreground">
            <li>Create a copy of the current rate card with a new version number</li>
            <li>Copy all lane pairs and charges to the new version</li>
            <li>Set the new version to draft status</li>
            <li>Allow you to make changes without affecting the approved version</li>
            <li>Require approval once changes are complete</li>
          </ul>
          
          <div className="space-y-2">
            <Label htmlFor="version-notes">Version Notes (Optional)</Label>
            <Textarea
              id="version-notes"
              placeholder="Describe what changes you plan to make in this version..."
              value={versionNotes}
              onChange={(e) => setVersionNotes(e.target.value)}
              className="min-h-[100px]"
            />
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
          <Button onClick={handleCreateVersion} disabled={isPending}>
            {isPending ? 'Creating...' : 'Create Version & Edit'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}