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
import type { ContainerItem } from '../_lib/server/shipment-detail-queries';
import { renameShipmentContainerAction } from '../../container/[containerId]/_lib/server/container-correction-actions';

interface RenameContainerDialogProps {
  accountId: string;
  container: ContainerItem;
  onClose: () => void;
}

/**
 * Corrects a wrongly-entered container number. Uploads are add-only, so this is
 * the explicit fix for a typo (manager-gated server-side via the action).
 */
export function RenameContainerDialog({
  accountId,
  container,
  onClose,
}: RenameContainerDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [value, setValue] = useState(container.container_number);
  const [reason, setReason] = useState('');

  const trimmed = value.trim();
  const changed = trimmed.length > 0 && trimmed !== container.container_number;

  const handleSave = () => {
    if (!changed) return;

    startTransition(async () => {
      try {
        await renameShipmentContainerAction({
          accountId,
          containerId: container.id,
          newContainerNumber: trimmed,
          reason: reason.trim() || undefined,
        });
        toast.success('Container updated');
        onClose();
        router.refresh();
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Failed to update container',
        );
      }
    });
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-test="container-rename-dialog">
        <DialogHeader>
          <DialogTitle>Edit container number</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <p className="text-sm font-medium">Container number</p>
            <Input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={20}
              disabled={isPending}
              data-test="container-rename-input"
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
              placeholder="Why is this changing? (recorded in the audit log)"
              disabled={isPending}
              rows={2}
              data-test="container-rename-reason"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!changed || isPending}
            data-test="container-rename-save"
          >
            {isPending ? 'Saving...' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
