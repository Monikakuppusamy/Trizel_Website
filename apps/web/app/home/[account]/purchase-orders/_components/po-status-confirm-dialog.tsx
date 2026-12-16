'use client';

import { useTransition } from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';

import { updatePoStatusAction } from '../_lib/server/po-actions';

type PoStatus = 'draft' | 'active' | 'shipped' | 'closed';
type PoTransitionStatus = 'active' | 'shipped' | 'closed';

const STATUS_LABELS: Record<PoStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  shipped: 'Shipped',
  closed: 'Closed',
};

interface PoStatusConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentStatus: PoStatus;
  newStatus: PoTransitionStatus;
  purchaseOrderId: string;
  accountId: string;
  onSuccess: (newStatus: PoTransitionStatus) => void;
}

export function PoStatusConfirmDialog({
  open,
  onOpenChange,
  currentStatus,
  newStatus,
  purchaseOrderId,
  accountId,
  onSuccess,
}: PoStatusConfirmDialogProps) {
  const [isPending, startTransition] = useTransition();

  const handleConfirm = () => {
    startTransition(async () => {
      try {
        await updatePoStatusAction({
          purchaseOrderId,
          accountId,
          newStatus,
        });
        toast.success(`Status updated to ${STATUS_LABELS[newStatus]}`);
        onSuccess(newStatus);
        onOpenChange(false);
      } catch {
        toast.error('Failed to update status. Please try again.');
      }
    });
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent data-test="po-status-confirm-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>Update PO Status</AlertDialogTitle>
          <AlertDialogDescription>
            Change status from{' '}
            <span className="font-semibold">{STATUS_LABELS[currentStatus]}</span>{' '}
            to{' '}
            <span className="font-semibold">{STATUS_LABELS[newStatus]}</span>?
            {' '}This cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            disabled={isPending}
            data-test="po-status-cancel"
          >
            Keep Current Status
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            onClick={(e) => {
              e.preventDefault();
              handleConfirm();
            }}
            data-test="po-status-confirm"
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Updating…
              </>
            ) : (
              'Update Status'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
