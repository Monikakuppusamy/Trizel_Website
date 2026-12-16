'use client';

import { useTransition } from 'react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { toast } from '@kit/ui/sonner';

import { deleteContainerSizeAction, type ContainerSize } from '../_lib/uom-actions';

interface DeleteContainerSizeDialogProps {
  containerSize: ContainerSize;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteContainerSizeDialog({ containerSize, open, onOpenChange }: DeleteContainerSizeDialogProps) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      try {
        await deleteContainerSizeAction({ id: containerSize.id });
        
        toast.success('Container size deleted successfully');
        onOpenChange(false);
      } catch (error) {
        toast.error('Failed to delete container size', {
          description: error instanceof Error ? error.message : 'An unexpected error occurred',
        });
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Container Size</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete &quot;{containerSize.size_code}&quot;? This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button 
            type="button" 
            variant="destructive" 
            onClick={handleDelete}
            disabled={isPending}
          >
            {isPending ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}