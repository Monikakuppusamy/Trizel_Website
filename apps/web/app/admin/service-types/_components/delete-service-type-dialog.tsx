'use client';

import { useTransition } from 'react';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@kit/ui/dialog';
import { toast } from '@kit/ui/sonner';

import { deleteServiceTypeAction } from '../_lib/service-types-actions';

interface ServiceType {
  id: string;
  service_type: string;
  description: string | null;
}

interface DeleteServiceTypeDialogProps {
  serviceType: ServiceType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteServiceTypeDialog({
  serviceType,
  open,
  onOpenChange,
}: DeleteServiceTypeDialogProps) {
  const [pending, startTransition] = useTransition();

  const handleDelete = () => {
    startTransition(async () => {
      await toast.promise(deleteServiceTypeAction({ id: serviceType.id }), {
        loading: 'Deleting service type...',
        success: 'Service type deleted successfully',
        error: 'Failed to delete service type',
      });
      
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete Service Type</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete the service type &quot;{serviceType.service_type}&quot;? 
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