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
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';
import { addShipmentContainerAction } from '../../container/[containerId]/_lib/server/container-add-action';

interface AddContainerDialogProps {
  accountId: string;
  shipmentId: string;
  onClose: () => void;
}

/**
 * Adds a container to an existing shipment. Uploads only add containers present
 * in the CSV, so this is the manual path (manager-gated server-side).
 */
export function AddContainerDialog({
  accountId,
  shipmentId,
  onClose,
}: AddContainerDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');

  const trimmed = value.trim();
  const canSave = trimmed.length > 0;

  const handleSave = () => {
    if (!canSave) return;

    startTransition(async () => {
      try {
        await addShipmentContainerAction({
          accountId,
          shipmentId,
          containerNumber: trimmed,
          reason: reason.trim() || undefined,
        });
        toast.success('Container added');
        onClose();
        router.refresh();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Failed to add container',
        );
      }
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-test="container-add-dialog">
        <DialogHeader>
          <DialogTitle>Add container</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <p className="text-sm font-medium">Container number</p>
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={20}
              disabled={isPending}
              placeholder="e.g. MRKU1234567"
              data-test="container-add-input"
            />
          </div>

          <div className="space-y-1">
            <p className="text-sm font-medium">
              Reason{' '}
              <span className="text-muted-foreground font-normal">(optional)</span>
            </p>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this being added? (recorded in the audit log)"
              disabled={isPending}
              rows={2}
              data-test="container-add-reason"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!canSave || isPending}
            data-test="container-add-save"
          >
            {isPending ? 'Adding...' : 'Add'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
