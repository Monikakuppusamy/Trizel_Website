'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
import { ClipboardList, ListFilter, MessageSquare, Send } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { Tabs, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Textarea } from '@kit/ui/textarea';
import { cn } from '@kit/ui/cn';
import {
  addShipmentCommentAction,
  fetchShipmentCommentsAction,
  getShipmentLinkedPurchaseOrdersAction,
  updateShipmentTaskStatusAction,
  type ShipmentComment,
  type ShipmentCommentScope,
  type ShipmentLinkedPoOption,
  type ShipmentTaskStatus,
} from '../_lib/server/shipment-comment-actions';
import { ShipmentTaskCreationForm } from './shipment-task-creation-form';

interface ShipmentCommentsTabProps {
  shipmentId: string;
  accountId: string;
}

type FilterOption = 'all' | 'comments' | 'tasks';

const TASK_STATUS_LABEL: Record<ShipmentTaskStatus, string> = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  cancelled: 'Cancelled',
};

const TASK_STATUS_BADGE_VARIANT: Record<
  ShipmentTaskStatus,
  'default' | 'secondary' | 'destructive' | 'outline'
> = {
  open: 'destructive',
  in_progress: 'default',
  resolved: 'secondary',
  cancelled: 'outline',
};

/** Format ISO timestamp to "DD Mon YYYY HH:mm" — matches AuditLogTab's formatting. */
function formatTimestamp(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/** Format ISO date-only string to "DD Mon YYYY". */
function formatDate(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-AU', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function ShipmentCommentsTab({ shipmentId, accountId }: ShipmentCommentsTabProps) {
  const [comments, setComments] = useState<ShipmentComment[]>([]);
  const [linkedPos, setLinkedPos] = useState<ShipmentLinkedPoOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [, startTransition] = useTransition();
  const [isSubmitting, startSubmitTransition] = useTransition();
  const [isUpdatingStatus, startStatusTransition] = useTransition();

  const [content, setContent] = useState('');
  const [scope, setScope] = useState<ShipmentCommentScope>('shipment');
  const [selectedPoId, setSelectedPoId] = useState<string>('');
  const [filterOption, setFilterOption] = useState<FilterOption>('all');
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);

  // Initial load on mount — mirrors AuditLogTab's fetch-on-mount pattern.
  useEffect(() => {
    startTransition(async () => {
      try {
        const [commentsResult, posResult] = await Promise.all([
          fetchShipmentCommentsAction({ shipmentId, accountId }),
          getShipmentLinkedPurchaseOrdersAction({ shipmentId, accountId }),
        ]);
        setComments(commentsResult);
        setLinkedPos(posResult);
        // Auto-select the only linked PO so a "PO specific" toggle needs no
        // extra picker for the common single-PO case.
        if (posResult.length === 1) {
          setSelectedPoId(posResult[0]!.id);
        }
      } catch (_err) {
        // Error silently — empty state shown
      } finally {
        setIsLoading(false);
      }
    });
  }, [shipmentId, accountId]);

  const canUsePoScope = linkedPos.length > 0;

  const handleScopeChange = (next: ShipmentCommentScope) => {
    setScope(next);
    if (next === 'po' && linkedPos.length === 1) {
      setSelectedPoId(linkedPos[0]!.id);
    }
  };

  const canSubmit =
    content.trim().length > 0 && (scope === 'shipment' || Boolean(selectedPoId));

  const handleSubmit = () => {
    if (!canSubmit) return;

    startSubmitTransition(async () => {
      try {
        const created = await addShipmentCommentAction({
          shipmentId,
          accountId,
          content: content.trim(),
          scope,
          purchaseOrderId: scope === 'po' ? selectedPoId : undefined,
        });
        setComments((prev) => [created, ...prev]);
        setContent('');
        toast.success('Comment added');
      } catch (_err) {
        toast.error('Failed to add comment');
      }
    });
  };

  const handleTaskCreated = (task: ShipmentComment) => {
    setComments((prev) => [task, ...prev]);
    setIsTaskDialogOpen(false);
  };

  const handleStatusChange = (commentId: string, nextStatus: ShipmentTaskStatus) => {
    const previous = comments;
    // Optimistic update — rolled back on failure.
    setComments((prev) =>
      prev.map((c) => (c.id === commentId ? { ...c, taskStatus: nextStatus } : c)),
    );

    startStatusTransition(async () => {
      try {
        const result = await updateShipmentTaskStatusAction({ commentId, taskStatus: nextStatus });
        setComments((prev) =>
          prev.map((c) =>
            c.id === commentId
              ? { ...c, resolvedByName: result.resolvedByName, resolvedAt: result.resolvedAt }
              : c,
          ),
        );
        toast.success(`Task marked as ${TASK_STATUS_LABEL[nextStatus]}`);
      } catch (_err) {
        setComments(previous);
        toast.error('Failed to update task status');
      }
    });
  };

  const poSelectOptions = useMemo(
    () => linkedPos.map((po) => ({ value: po.id, label: po.poNumber })),
    [linkedPos],
  );

  const taskCount = comments.filter((c) => c.isActionItem).length;
  const commentCount = comments.length - taskCount;
  const openTaskCount = comments.filter(
    (c) => c.isActionItem && (c.taskStatus === 'open' || c.taskStatus === 'in_progress'),
  ).length;

  const visibleComments = useMemo(() => {
    if (filterOption === 'comments') return comments.filter((c) => !c.isActionItem);
    if (filterOption === 'tasks') return comments.filter((c) => c.isActionItem);
    return comments;
  }, [comments, filterOption]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-test="shipment-comments-tab">
      <div className="flex items-center justify-between">
        <Tabs value={filterOption} onValueChange={(v) => setFilterOption(v as FilterOption)}>
          <TabsList>
            <TabsTrigger value="all" className="gap-1.5">
              <ListFilter className="h-3.5 w-3.5" />
              All ({comments.length})
            </TabsTrigger>
            <TabsTrigger value="comments" className="gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" />
              Comments ({commentCount})
            </TabsTrigger>
            <TabsTrigger value="tasks" className="gap-1.5">
              <ClipboardList className="h-3.5 w-3.5" />
              Tasks ({taskCount})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="flex items-center gap-2">
          {openTaskCount > 0 && (
            <Badge variant="destructive">
              {openTaskCount} open task{openTaskCount !== 1 ? 's' : ''}
            </Badge>
          )}
          <Dialog open={isTaskDialogOpen} onOpenChange={setIsTaskDialogOpen}>
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => setIsTaskDialogOpen(true)}
              data-test="create-task-button"
            >
              <ClipboardList className="h-4 w-4" />
              Create Task
            </Button>
            <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <ClipboardList className="h-5 w-5" />
                  Create New Task
                </DialogTitle>
                <DialogDescription>
                  Assign work to a team member or LSP partner for this shipment or PO.
                </DialogDescription>
              </DialogHeader>
              <ShipmentTaskCreationForm
                shipmentId={shipmentId}
                accountId={accountId}
                linkedPos={linkedPos}
                onSuccess={handleTaskCreated}
                onCancel={() => setIsTaskDialogOpen(false)}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Add comment form */}
      <div className="space-y-3 rounded-lg border p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label className="text-xs">Scope</Label>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={scope === 'shipment' ? 'default' : 'outline'}
                onClick={() => handleScopeChange('shipment')}
                data-test="comment-scope-shipment"
              >
                Shipment
              </Button>
              <Button
                type="button"
                size="sm"
                variant={scope === 'po' ? 'default' : 'outline'}
                onClick={() => handleScopeChange('po')}
                disabled={!canUsePoScope}
                title={
                  canUsePoScope
                    ? undefined
                    : 'Link this shipment to a PO to enable PO-specific comments'
                }
                data-test="comment-scope-po"
              >
                PO specific
              </Button>
            </div>
          </div>

          {scope === 'po' && linkedPos.length > 1 && (
            <div className="space-y-1">
              <Label className="text-xs">Purchase Order</Label>
              <Select value={selectedPoId} onValueChange={setSelectedPoId}>
                <SelectTrigger data-test="comment-po-select">
                  <SelectValue placeholder="Select a PO" />
                </SelectTrigger>
                <SelectContent>
                  {poSelectOptions.map((po) => (
                    <SelectItem key={po.value} value={po.value}>
                      {po.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {scope === 'po' && linkedPos.length === 1 && (
            <div className="space-y-1">
              <Label className="text-xs">Purchase Order</Label>
              <div className="flex h-9 items-center">
                <Badge variant="secondary">{linkedPos[0]!.poNumber}</Badge>
              </div>
            </div>
          )}
        </div>

        <Textarea
          placeholder="Add a comment..."
          value={content}
          onChange={(e) => setContent(e.target.value)}
          className="min-h-[90px]"
          data-test="comment-content-input"
        />

        <div className="flex justify-end">
          <Button
            onClick={handleSubmit}
            disabled={!canSubmit || isSubmitting}
            data-test="comment-submit"
          >
            {isSubmitting ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Adding...
              </>
            ) : (
              <>
                <Send className="mr-2 h-4 w-4" />
                Add Comment
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Comments / Tasks list */}
      {visibleComments.length === 0 ? (
        <div className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
          <MessageSquare className="mx-auto mb-2 h-8 w-8 opacity-50" />
          {filterOption === 'tasks' ? 'No tasks yet' : 'No comments yet'}
        </div>
      ) : (
        <div className="space-y-3">
          {visibleComments.map((comment) => (
            <div
              key={comment.id}
              className={cn(
                'rounded-lg border bg-background p-4',
                comment.isActionItem && 'border-l-4',
              )}
              data-test={comment.isActionItem ? 'shipment-task-item' : 'shipment-comment-item'}
            >
              <div className="mb-2 flex flex-wrap items-center gap-2">
                {comment.isActionItem && (
                  <Badge
                    variant={TASK_STATUS_BADGE_VARIANT[comment.taskStatus ?? 'open']}
                    className="text-xs"
                  >
                    {TASK_STATUS_LABEL[comment.taskStatus ?? 'open']}
                  </Badge>
                )}
                <span className="text-sm font-medium">
                  {comment.authorName ?? 'Unknown user'}
                </span>
                <Badge variant={comment.scope === 'po' ? 'default' : 'outline'} className="text-xs">
                  {comment.scope === 'po' ? `PO ${comment.poNumber ?? ''}` : 'Shipment'}
                </Badge>
                {comment.assignee && (
                  <Badge variant="secondary" className="text-xs">
                    Assigned to {comment.assignee.name}
                  </Badge>
                )}
                {comment.taskCategory && (
                  <Badge variant="outline" className="text-xs">
                    {comment.taskCategory.name}
                  </Badge>
                )}
                {comment.dueDate && (
                  <span className="text-muted-foreground text-xs">
                    Due {formatDate(comment.dueDate)}
                  </span>
                )}
                <span className="text-muted-foreground text-xs">
                  {formatTimestamp(comment.createdAt)}
                </span>
              </div>

              <p className="text-sm whitespace-pre-wrap">{comment.content}</p>

              {comment.isActionItem &&
                comment.taskStatus !== 'resolved' &&
                comment.taskStatus !== 'cancelled' && (
                  <div className="mt-3 flex items-center gap-2">
                    <Label className="text-muted-foreground text-xs">Status:</Label>
                    <Select
                      value={comment.taskStatus ?? 'open'}
                      onValueChange={(v) =>
                        handleStatusChange(comment.id, v as ShipmentTaskStatus)
                      }
                      disabled={isUpdatingStatus}
                    >
                      <SelectTrigger
                        className="h-8 w-[140px] text-xs"
                        data-test="task-status-select"
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="in_progress">In Progress</SelectItem>
                        <SelectItem value="resolved">Resolved</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

              {comment.isActionItem && comment.taskStatus === 'resolved' && comment.resolvedByName && (
                <p className="text-muted-foreground mt-2 text-xs">
                  Resolved by {comment.resolvedByName}
                  {comment.resolvedAt ? ` on ${formatDate(comment.resolvedAt)}` : ''}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
