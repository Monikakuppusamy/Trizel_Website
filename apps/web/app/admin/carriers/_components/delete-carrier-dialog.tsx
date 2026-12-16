'use client';

import { useTransition } from 'react';
import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { toast } from '@kit/ui/sonner';
import { deleteCarrierAction } from '../_lib/carriers-actions';

interface DeleteCarrierDialogProps {
  carrier: {
    id: string;
    carrier_code: string;
    carrier_name: string;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteCarrierDialog({ carrier, open, onOpenChange }: DeleteCarrierDialogProps) {
  const [pending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      try {
        await deleteCarrierAction({ id: carrier.id });
        toast.success('Carrier deleted');
        onOpenChange(false);
      } catch (err) {
        toast.error((err as Error).message || 'Failed to delete carrier');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Carrier</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p>Are you sure you want to delete carrier <strong>{carrier.carrier_name}</strong> ({carrier.carrier_code})?</p>
          <div className="flex justify-end space-x-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" variant="destructive" onClick={handleDelete} disabled={pending}>
              {pending ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
} 