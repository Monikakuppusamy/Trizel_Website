'use client';

import { useState, useTransition } from 'react';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { AlertTriangle, Shield } from 'lucide-react';

import { overrideTaskAction } from '../../_lib/server/task-actions';
import type { TaskStatus } from './task-status-badge';

interface TaskOverrideDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskId: string;
  taskDescription: string;
  currentStatus: TaskStatus;
  targetStatus: TaskStatus;
  onSuccess?: () => void;
}

export function TaskOverrideDialog({
  open,
  onOpenChange,
  taskId,
  taskDescription,
  currentStatus,
  targetStatus,
  onSuccess,
}: TaskOverrideDialogProps) {
  const [reason, setReason] = useState('');
  const [isPending, startTransition] = useTransition();

  const handleConfirm = () => {
    if (!reason.trim()) {
      toast.error('Please provide a reason for this override');
      return;
    }

    startTransition(async () => {
      try {
        await overrideTaskAction({
          taskId,
          newStatus: targetStatus,
          overrideReason: reason.trim(),
        });

        toast.success('Task status overridden successfully');
        setReason('');
        onOpenChange(false);
        onSuccess?.();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to override task status');
      }
    });
  };

  const handleCancel = () => {
    setReason('');
    onOpenChange(false);
  };

  const getActionLabel = () => {
    if (targetStatus === 'resolved') return 'Force Close';
    if (targetStatus === 'cancelled') return 'Force Cancel';
    return 'Override Status';
  };

  const getActionDescription = () => {
    if (targetStatus === 'resolved') {
      return 'This will mark the task as resolved without the assignee completing it.';
    }
    if (targetStatus === 'cancelled') {
      return 'This will cancel the task and it cannot be reopened.';
    }
    return `This will change the task status from "${currentStatus}" to "${targetStatus}".`;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-orange-500" />
            Admin Override Required
          </DialogTitle>
          <DialogDescription>
            You are about to override the normal task workflow. This action
            requires administrative privileges and will be recorded.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Warning Alert */}
          <Alert variant="destructive" className="border-orange-200 bg-orange-50 dark:border-orange-900 dark:bg-orange-950/30">
            <AlertTriangle className="h-4 w-4 text-orange-600" />
            <AlertDescription className="text-orange-800 dark:text-orange-200">
              {getActionDescription()}
              <br />
              <strong>This action will be logged in the audit trail.</strong>
            </AlertDescription>
          </Alert>

          {/* Task Preview */}
          <div className="rounded-md border p-3 bg-muted/50">
            <p className="text-xs font-medium text-muted-foreground mb-1">
              Task being modified:
            </p>
            <p className="text-sm line-clamp-2">{taskDescription}</p>
          </div>

          {/* Reason Input */}
          <div className="space-y-2">
            <Label htmlFor="override-reason" className="text-sm font-medium">
              Override Reason *
            </Label>
            <Textarea
              id="override-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain why this override is necessary..."
              className="min-h-[100px]"
              disabled={isPending}
            />
            <p className="text-xs text-muted-foreground">
              This reason will be visible in the invoice audit trail and task
              history.
            </p>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleCancel}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleConfirm}
            disabled={isPending || !reason.trim()}
          >
            {isPending ? (
              <>
                <Spinner className="h-4 w-4 mr-2" />
                Processing...
              </>
            ) : (
              <>
                <AlertTriangle className="h-4 w-4 mr-2" />
                {getActionLabel()}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
