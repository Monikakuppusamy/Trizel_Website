'use client';

import { useTransition } from 'react';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@kit/ui/dialog';
import { toast } from '@kit/ui/sonner';

import { deleteChargeCodeAction } from '../_lib/charge-codes-actions';

interface ChargeCode {
  id: string;
  charge_code: number;
  description: string;
  segment: string;
  category: string;
}

interface DeleteChargeCodeDialogProps {
  chargeCode: ChargeCode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteChargeCodeDialog({
  chargeCode,
  open,
  onOpenChange,
}: DeleteChargeCodeDialogProps) {
  const [pending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      await toast.promise(deleteChargeCodeAction({ id: chargeCode.id }), {
        loading: 'Deleting charge code...',
        success: 'Charge code deleted successfully',
        error: 'Failed to delete charge code',
      });
      
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Charge Code</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete charge code {chargeCode.charge_code} - &quot;{chargeCode.description}&quot;? 
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={handleDelete} disabled={pending}>
            {pending ? 'Deleting...' : 'Delete'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
} 