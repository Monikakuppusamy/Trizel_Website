'use client';

import { useState, useTransition } from 'react';
import { Card, CardContent } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { Textarea } from '@kit/ui/textarea';
import {
  User,
  Building2,
  Calendar,
  Tag,
  MoreVertical,
  Play,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Link as LinkIcon,
  MessageSquare,
  Send,
} from 'lucide-react';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';

import { TaskStatusBadge, type TaskStatus } from './task-status-badge';
import { updateTaskStatusAction, resolveTaskAction, overrideTaskAction } from '../../_lib/server/task-actions';
import { formatDate, formatDateTime } from '~/lib/utils/date-format';
import type { TaskReply } from '../../_lib/types';
import { Avatar, AvatarFallback } from '@kit/ui/avatar';

interface TaskCardProps {
  task: {
    id: string;
    content: string;
    task_status: TaskStatus;
    created_at: string;
    due_date?: string | null;
    assignee_user_id?: string | null;
    assignee_account_id?: string | null;
    task_category?: {
      id: string;
      name: string;
    } | null;
    line_item_id?: string | null;
    created_by?: string | null;
    resolved_by?: string | null;
    resolved_at?: string | null;
    assignee_user?: {
      name?: string;
      email?: string;
    } | null;
    assignee_account?: {
      name?: string;
    } | null;
    line_item?: {
      description?: string;
    } | null;
    replies?: TaskReply[];
  };
  invoiceId: string;
  accountId: string;
  accountSlug: string;
  currentUserId?: string;
  currentAccountId?: string;
  isAdmin?: boolean;
  isHighlighted?: boolean;
  onUpdate?: () => void;
}

export function TaskCard({
  task,
  invoiceId,
  accountId,
  accountSlug,
  currentUserId,
  currentAccountId,
  isAdmin = false,
  isHighlighted = false,
  onUpdate,
}: TaskCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isReplying, setIsReplying] = useState(false);
  const [replyContent, setReplyContent] = useState('');
  const [isPending, startTransition] = useTransition();
  const [optimisticReplies, setOptimisticReplies] = useState<TaskReply[]>([]);

  // Merge server replies with optimistic ones; clear optimistic when server catches up
  const allReplies = [
    ...(task.replies || []),
    ...optimisticReplies.filter(
      (o) => !(task.replies || []).some((r) => r.content === o.content && r.created_by === o.created_by)
    ),
  ];

  // Check if current user is the assignee
  const isAssignee =
    (task.assignee_user_id && task.assignee_user_id === currentUserId) ||
    (task.assignee_account_id && task.assignee_account_id === currentAccountId);

  // Determine if task content is long enough to need expansion
  const isLongContent = task.content.length > 150;
  const displayContent = isLongContent && !isExpanded
    ? task.content.slice(0, 150) + '...'
    : task.content;

  const handleStatusUpdate = async (newStatus: TaskStatus) => {
    startTransition(async () => {
      try {
        if (newStatus === 'resolved') {
          await resolveTaskAction({
            taskId: task.id,
            accountSlug,
          });
          toast.success('Task marked as resolved');
        } else {
          await updateTaskStatusAction({
            taskId: task.id,
            newStatus,
          });
          toast.success(`Task status updated to ${newStatus.replace('_', ' ')}`);
        }
        onUpdate?.();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to update task status');
      }
    });
  };

  const handleOverride = async (newStatus: TaskStatus, reason: string) => {
    startTransition(async () => {
      try {
        await overrideTaskAction({
          taskId: task.id,
          newStatus,
          overrideReason: reason,
        });
        toast.success('Task status overridden');
        onUpdate?.();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to override task status');
      }
    });
  };

  const handleReply = async () => {
    if (!replyContent.trim()) return;

    const content = replyContent;

    // Optimistic update — show the reply immediately
    const optimistic: TaskReply = {
      id: `optimistic-${Date.now()}`,
      content,
      created_at: new Date().toISOString(),
      created_by: currentUserId || '',
      user: { name: undefined, email: undefined },
    };
    setOptimisticReplies((prev) => [...prev, optimistic]);
    setReplyContent('');
    setIsReplying(false);

    startTransition(async () => {
      try {
        const { addCommentAction } = await import('../../_lib/server/comment-actions');

        await addCommentAction({
          invoiceId,
          accountId,
          content,
          commentType: 'general',
          parentCommentId: task.id,
        });

        toast.success('Reply added');
        onUpdate?.();
      } catch (error) {
        // Roll back optimistic reply on failure
        setOptimisticReplies((prev) => prev.filter((r) => r.id !== optimistic.id));
        toast.error('Failed to add reply');
      }
    });
  };

  // Format the assignee display
  const assigneeDisplay = task.assignee_user?.name
    || task.assignee_user?.email
    || task.assignee_account?.name
    || 'Unassigned';

  const assigneeType = task.assignee_account_id ? 'account' : 'user';

  return (
    <Card
      className={cn(
        'transition-all',
        isHighlighted && 'ring-2 ring-blue-400 ring-offset-2 dark:ring-blue-500 dark:ring-offset-slate-900',
        isPending && 'opacity-50'
      )}
    >
      <CardContent className="p-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 flex-wrap">
            <TaskStatusBadge
              status={task.task_status}
              dueDate={task.due_date}
            />
            {task.task_category && (
              <Badge variant="outline" className="flex items-center gap-1">
                <Tag className="h-3 w-3" />
                {task.task_category.name}
              </Badge>
            )}
          </div>

          {/* Actions dropdown */}
          {(isAssignee || isAdmin) && task.task_status !== 'resolved' && task.task_status !== 'cancelled' && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" disabled={isPending}>
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {/* Regular status transitions for assignee */}
                {isAssignee && (
                  <>
                    {task.task_status === 'open' && (
                      <DropdownMenuItem onClick={() => handleStatusUpdate('in_progress')}>
                        <Play className="h-4 w-4 mr-2" />
                        Mark In Progress
                      </DropdownMenuItem>
                    )}
                    {(task.task_status === 'open' || task.task_status === 'in_progress') && (
                      <DropdownMenuItem onClick={() => handleStatusUpdate('resolved')}>
                        <CheckCircle2 className="h-4 w-4 mr-2" />
                        Mark Complete
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem onClick={() => handleStatusUpdate('cancelled')}>
                      <XCircle className="h-4 w-4 mr-2" />
                      Cancel Task
                    </DropdownMenuItem>
                  </>
                )}

                {/* Admin override options */}
                {isAdmin && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-orange-600"
                      onClick={() => {
                        const reason = prompt('Please provide a reason for force-closing this task:');
                        if (reason) {
                          handleOverride('resolved', reason);
                        }
                      }}
                    >
                      <AlertTriangle className="h-4 w-4 mr-2" />
                      Force Close
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-red-600"
                      onClick={() => {
                        const reason = prompt('Please provide a reason for force-cancelling this task:');
                        if (reason) {
                          handleOverride('cancelled', reason);
                        }
                      }}
                    >
                      <XCircle className="h-4 w-4 mr-2" />
                      Force Cancel
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {/* Task content */}
        <div className="mb-3">
          <p className="text-sm text-foreground whitespace-pre-wrap">
            {displayContent}
          </p>
          {isLongContent && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 h-6 px-2 text-xs"
              onClick={() => setIsExpanded(!isExpanded)}
            >
              {isExpanded ? (
                <>
                  <ChevronUp className="h-3 w-3 mr-1" />
                  Show less
                </>
              ) : (
                <>
                  <ChevronDown className="h-3 w-3 mr-1" />
                  Show more
                </>
              )}
            </Button>
          )}
        </div>

        {/* Metadata row */}
        <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
          <div className="flex items-center gap-1">
            {assigneeType === 'account' ? (
              <Building2 className="h-3 w-3" />
            ) : (
              <User className="h-3 w-3" />
            )}
            <span>{assigneeDisplay}</span>
          </div>

          {task.due_date && (
            <div className="flex items-center gap-1">
              <Calendar className="h-3 w-3" />
              <span>Due {formatDate(task.due_date)}</span>
            </div>
          )}

          {task.line_item_id && task.line_item?.description && (
            <div className="flex items-center gap-1">
              <LinkIcon className="h-3 w-3" />
              <span className="truncate max-w-[200px]">
                {task.line_item.description}
              </span>
            </div>
          )}
        </div>

        {/* Inline threaded replies */}
        {allReplies.length > 0 && (
          <div className="mt-3 pt-3 border-t space-y-2">
            {allReplies.map((reply) => (
              <div
                key={reply.id}
                className="flex items-start gap-2.5 rounded-md bg-muted/40 dark:bg-slate-800/60 px-3 py-2"
              >
                <Avatar className="h-6 w-6 mt-0.5 flex-shrink-0">
                  <AvatarFallback className="text-[10px] bg-background dark:bg-slate-700 dark:text-slate-300">
                    {reply.user?.name
                      ? reply.user.name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
                      : 'U'}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-medium dark:text-slate-100">
                      {reply.user?.name || reply.user?.email || 'User'}
                    </span>
                    {reply.user?.organization_name && (
                      <span className="text-[10px] text-muted-foreground dark:text-slate-400">
                        · {reply.user.organization_name}
                      </span>
                    )}
                    <span className="text-[10px] text-muted-foreground dark:text-slate-500">
                      {formatDateTime(reply.created_at)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap dark:text-slate-300 mt-0.5">
                    {reply.content}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Reply button and form */}
        {task.task_status !== 'cancelled' && (
          <div className="mt-3">
            {!isReplying ? (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={() => setIsReplying(true)}
              >
                <MessageSquare className="h-3 w-3 mr-1" />
                Reply
              </Button>
            ) : (
              <div className="space-y-2 pt-2 border-t">
                <Textarea
                  placeholder="Write a reply..."
                  value={replyContent}
                  onChange={(e) => setReplyContent(e.target.value)}
                  className="min-h-[60px] text-sm"
                  autoFocus
                />
                <div className="flex justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => {
                      setIsReplying(false);
                      setReplyContent('');
                    }}
                    disabled={isPending}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    className="h-7 text-xs gap-1"
                    onClick={handleReply}
                    disabled={!replyContent.trim() || isPending}
                  >
                    {isPending ? (
                      <Spinner className="h-3 w-3" />
                    ) : (
                      <Send className="h-3 w-3" />
                    )}
                    Send
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Resolution info */}
        {task.task_status === 'resolved' && task.resolved_at && (
          <div className="mt-3 pt-3 border-t text-xs text-muted-foreground">
            Resolved on {formatDateTime(task.resolved_at)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
