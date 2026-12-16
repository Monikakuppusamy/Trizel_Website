'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import type { ContainerItem } from '../_lib/server/shipment-detail-queries';
import { deleteShipmentContainerAction } from '../../container/[containerId]/_lib/server/container-correction-actions';

interface DeleteContainerDialogProps {
  accountId: string;
  container: ContainerItem;
  onClose: () => void;
}

/**
 * Removes a wrongly-added container. Admin/owner-gated server-side (mirrors the
 * shipment_containers delete RLS).
 */
export function DeleteContainerDialog({
  accountId,
  container,
  onClose,
}: DeleteContainerDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [reason, setReason] = useState('');

  const handleDelete = () => {
    startTransition(async () => {
      try {
        await deleteShipmentContainerAction({
          accountId,
          containerId: container.id,
          reason: reason.trim() || undefined,
        });
        toast.success('Container removed');
        onClose();
        router.refresh();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Failed to remove container',
        );
      }
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-test="container-delete-dialog">
        <DialogHeader>
          <DialogTitle>Remove container</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <p className="text-sm">
            Remove container{' '}
            <span className="font-mono font-semibold">
              {container.container_number}
            </span>{' '}
            from this shipment? This cannot be undone.
          </p>

          <div className="space-y-1">
            <p className="text-sm font-medium">
              Reason{' '}
              <span className="text-muted-foreground font-normal">(optional)</span>
            </p>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this being removed? (recorded in the audit log)"
              disabled={isPending}
              rows={2}
              data-test="container-delete-reason"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isPending}
            data-test="container-delete-confirm"
          >
            {isPending ? 'Removing...' : 'Remove'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
