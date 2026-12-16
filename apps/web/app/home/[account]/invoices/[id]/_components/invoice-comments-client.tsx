'use client';

import { useState, useEffect, useTransition, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Textarea } from '@kit/ui/textarea';
import { Avatar, AvatarFallback, AvatarImage } from '@kit/ui/avatar';
import { Badge } from '@kit/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import {
  MessageSquare,
  Send,
  Edit,
  Pin,
  AlertTriangle,
  CheckCircle,
  Info,
  ClipboardList,
  Plus,
  ListFilter,
} from 'lucide-react';
import type { InvoiceComment, InvoiceTask } from '../../_lib/types';
import { PinHelpTooltip } from './pin-help-tooltip';
import { formatDate, formatDateTime } from '~/lib/utils/date-format';
import { TaskCreationForm } from './task-creation-form';
import { TaskCard } from './task-card';

type FilterOption = 'all' | 'comments' | 'tasks';

interface InvoiceCommentsClientProps {
  invoiceId: string;
  accountId: string;
  accountSlug: string;
  initialComments: InvoiceComment[];
  initialTasks: InvoiceTask[];
  isLspViewing?: boolean;
  currentUserId?: string;
  currentAccountId?: string;
  highlightTaskId?: string | null;
  lineItems?: Array<{ id: string; description: string }>;
}

export function InvoiceCommentsClient({
  invoiceId,
  accountId,
  accountSlug,
  initialComments,
  initialTasks,
  isLspViewing = false,
  currentUserId,
  currentAccountId,
  highlightTaskId,
  lineItems = [],
}: InvoiceCommentsClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [comments, setComments] = useState(initialComments);
  const [tasks, setTasks] = useState(initialTasks);

  // Sync local state when server data changes (after router.refresh())
  useEffect(() => { setComments(initialComments); }, [initialComments]);
  useEffect(() => { setTasks(initialTasks); }, [initialTasks]);
  const [newComment, setNewComment] = useState('');
  const [commentType, setCommentType] = useState<'general' | 'discrepancy' | 'approval' | 'system'>('general');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [filterOption, setFilterOption] = useState<FilterOption>(highlightTaskId ? 'tasks' : 'all');
  const [isTaskDialogOpen, setIsTaskDialogOpen] = useState(false);

  // Check if current user is admin (simplified - in real implementation check permissions)
  const isAdmin = !isLspViewing;

  // Sorted and filtered items
  const sortedComments = useMemo(() => {
    return [...comments].sort((a, b) => {
      // Pinned comments first, then by date (newest first)
      if (a.is_pinned && !b.is_pinned) return -1;
      if (!a.is_pinned && b.is_pinned) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [comments]);

  const sortedTasks = useMemo(() => {
    return [...tasks].sort((a, b) => {
      // Open tasks first, then by due date
      const statusOrder = { open: 0, in_progress: 1, resolved: 2, cancelled: 3 };
      const statusDiff = statusOrder[a.task_status] - statusOrder[b.task_status];
      if (statusDiff !== 0) return statusDiff;

      // Then by due date (earliest first, null at end)
      if (a.due_date && b.due_date) {
        return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
      }
      if (a.due_date) return -1;
      if (b.due_date) return 1;

      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [tasks]);

  // Task counts
  const openTaskCount = tasks.filter(t => t.task_status === 'open' || t.task_status === 'in_progress').length;
  const totalTaskCount = tasks.length;

  const handleAddComment = async () => {
    if (!newComment.trim()) return;

    startTransition(async () => {
      try {
        const { addCommentAction } = await import('../../_lib/server/comment-actions');
        const result = await addCommentAction({
          invoiceId,
          accountId,
          content: newComment,
          commentType,
        });

        if (result.success && result.data) {
          // Add the new comment to the local state immediately
          const newCommentObj: InvoiceComment = {
            id: result.data.id,
            invoice_id: result.data.invoice_id,
            line_item_id: result.data.line_item_id ?? undefined,
            comment_type: result.data.comment_type as InvoiceComment['comment_type'],
            content: result.data.content,
            is_pinned: result.data.is_pinned,
            created_at: result.data.created_at,
            created_by: result.data.created_by,
            updated_at: result.data.updated_at ?? undefined,
            updated_by: result.data.updated_by ?? undefined,
            user: {
              email: result.data.user_email || 'user@trizel.ai',
              raw_user_meta_data: {
                full_name: result.data.user_name || 'User',
                avatar_url: undefined
              }
            }
          };
          setComments(prev => [newCommentObj, ...prev]);
          setNewComment('');
          setCommentType('general');
          toast.success('Comment added successfully');
          router.refresh();
        }
      } catch (error) {
        toast.error('Failed to add comment');
      }
    });
  };

  const handleEditComment = (commentId: string) => {
    const comment = comments.find(c => c.id === commentId);
    if (comment) {
      setEditingId(commentId);
      setEditContent(comment.content);
    }
  };

  const handleSaveEdit = async (commentId: string) => {
    if (!editContent.trim()) return;

    startTransition(async () => {
      try {
        const { updateCommentAction } = await import('../../_lib/server/comment-actions');
        const result = await updateCommentAction({
          commentId,
          content: editContent,
        });

        if (result.success) {
          // Update the comment in local state
          setComments(prev => prev.map(c =>
            c.id === commentId ? { ...c, content: editContent, updated_at: new Date().toISOString() } : c
          ));
          setEditingId(null);
          setEditContent('');
          toast.success('Comment updated successfully');
          router.refresh();
        }
      } catch (error) {
        toast.error('Failed to update comment');
      }
    });
  };

  const handleTogglePin = async (commentId: string) => {
    const comment = comments.find(c => c.id === commentId);
    if (!comment) return;

    startTransition(async () => {
      try {
        const { togglePinCommentAction } = await import('../../_lib/server/comment-actions');
        const result = await togglePinCommentAction({
          commentId,
          isPinned: !comment.is_pinned,
        });

        if (result.success) {
          // Update the pin status in local state
          setComments(prev => prev.map(c =>
            c.id === commentId ? { ...c, is_pinned: !comment.is_pinned } : c
          ));
          toast.success(comment.is_pinned ? 'Comment unpinned' : 'Comment pinned');
          router.refresh();
        }
      } catch (error) {
        toast.error('Failed to update pin status');
      }
    });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditContent('');
  };

  const handleTaskCreated = () => {
    setIsTaskDialogOpen(false);
    router.refresh();
  };

  const handleTaskUpdate = () => {
    router.refresh();
  };

  const getCommentTypeIcon = (type: InvoiceComment['comment_type']) => {
    const iconMap = {
      general: MessageSquare,
      discrepancy: AlertTriangle,
      approval: CheckCircle,
      system: Info
    };

    const IconComponent = iconMap[type];
    return <IconComponent className="h-4 w-4" />;
  };

  const getCommentTypeBadge = (type: InvoiceComment['comment_type']) => {
    const badgeMap = {
      general: { label: 'General', variant: 'secondary' as const },
      discrepancy: { label: 'Discrepancy', variant: 'destructive' as const },
      approval: { label: 'Approval', variant: 'default' as const },
      system: { label: 'System', variant: 'outline' as const }
    };

    const config = badgeMap[type];
    return <Badge variant={config.variant} className="text-xs">{config.label}</Badge>;
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffInHours = (now.getTime() - date.getTime()) / (1000 * 60 * 60);

    // For recent comments (less than 24 hours), show date and time
    // For older comments, just show the date
    if (diffInHours < 24) {
      return formatDateTime(timestamp);
    } else {
      return formatDate(timestamp);
    }
  };

  const getUserInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-700">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 dark:text-slate-100">
              <MessageSquare className="h-5 w-5 dark:text-slate-400" />
              Comments & Tasks
              <PinHelpTooltip />
              {openTaskCount > 0 && (
                <Badge variant="destructive" className="ml-2">
                  {openTaskCount} open task{openTaskCount !== 1 ? 's' : ''}
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="dark:text-slate-400">
              Add comments, track discussions, and manage tasks
            </CardDescription>
          </div>

          {/* Create Task Button (only for non-LSP users) */}
          {!isLspViewing && (
            <Dialog open={isTaskDialogOpen} onOpenChange={setIsTaskDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="gap-2">
                  <ClipboardList className="h-4 w-4" />
                  Create Task
                </Button>
              </DialogTrigger>
              <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2">
                    <ClipboardList className="h-5 w-5" />
                    Create New Task
                  </DialogTitle>
                  <DialogDescription>
                    Create a task for team members, vendors, or LSP partners to address.
                  </DialogDescription>
                </DialogHeader>
                <TaskCreationForm
                  invoiceId={invoiceId}
                  accountId={accountId}
                  accountSlug={accountSlug}
                  lineItems={lineItems}
                  onSuccess={handleTaskCreated}
                  onCancel={() => setIsTaskDialogOpen(false)}
                />
              </DialogContent>
            </Dialog>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Filter Tabs */}
        <Tabs value={filterOption} onValueChange={(value) => setFilterOption(value as FilterOption)}>
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all" className="gap-2">
              <ListFilter className="h-4 w-4" />
              All ({comments.length + tasks.length})
            </TabsTrigger>
            <TabsTrigger value="comments" className="gap-2">
              <MessageSquare className="h-4 w-4" />
              Comments ({comments.length})
            </TabsTrigger>
            <TabsTrigger value="tasks" className="gap-2">
              <ClipboardList className="h-4 w-4" />
              Tasks ({totalTaskCount})
            </TabsTrigger>
          </TabsList>

          {/* Comments-only or All view: Show Add Comment form */}
          {(filterOption === 'all' || filterOption === 'comments') && (
            <div className="space-y-4 mt-4">
              <div className="flex gap-2">
                <Select value={commentType} onValueChange={(value: typeof commentType) => setCommentType(value)}>
                  <SelectTrigger className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">General</SelectItem>
                    <SelectItem value="discrepancy">Discrepancy</SelectItem>
                    <SelectItem value="approval">Approval</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Textarea
                placeholder="Add a comment or note..."
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                className="min-h-[100px]"
              />

              <div className="flex justify-end">
                <Button
                  onClick={handleAddComment}
                  disabled={!newComment.trim() || isPending}
                  className="flex items-center gap-2"
                >
                  {isPending ? (
                    <>
                      <Spinner className="h-4 w-4" />
                      Adding...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Add Comment
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {/* ALL tab content */}
          <TabsContent value="all" className="space-y-4 mt-4">
            {/* Tasks Section */}
            {sortedTasks.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                  <ClipboardList className="h-4 w-4" />
                  Tasks
                </h4>
                {sortedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task as any}
                    invoiceId={invoiceId}
                    accountId={accountId}
                    accountSlug={accountSlug}
                    currentUserId={currentUserId}
                    currentAccountId={currentAccountId}
                    isAdmin={isAdmin}
                    isHighlighted={highlightTaskId === task.id}
                    onUpdate={handleTaskUpdate}
                  />
                ))}
              </div>
            )}

            {/* Comments Section */}
            {sortedComments.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-sm font-medium text-muted-foreground flex items-center gap-2">
                  <MessageSquare className="h-4 w-4" />
                  Comments
                </h4>
                {renderCommentsList(sortedComments)}
              </div>
            )}

            {/* Empty state */}
            {sortedTasks.length === 0 && sortedComments.length === 0 && (
              <EmptyState type="all" />
            )}
          </TabsContent>

          {/* COMMENTS tab content */}
          <TabsContent value="comments" className="space-y-4 mt-4">
            {sortedComments.length === 0 ? (
              <EmptyState type="comments" />
            ) : (
              renderCommentsList(sortedComments)
            )}
          </TabsContent>

          {/* TASKS tab content */}
          <TabsContent value="tasks" className="space-y-4 mt-4">
            {sortedTasks.length === 0 ? (
              <EmptyState type="tasks" isLspViewing={isLspViewing} onCreateTask={() => setIsTaskDialogOpen(true)} />
            ) : (
              <div className="space-y-3">
                {sortedTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task as any}
                    invoiceId={invoiceId}
                    accountId={accountId}
                    accountSlug={accountSlug}
                    currentUserId={currentUserId}
                    currentAccountId={currentAccountId}
                    isAdmin={isAdmin}
                    isHighlighted={highlightTaskId === task.id}
                    onUpdate={handleTaskUpdate}
                  />
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );

  function renderCommentsList(commentsList: InvoiceComment[]) {
    return (
      <div className="space-y-4">
        {commentsList.map((comment) => (
          <div key={comment.id} className={`p-4 rounded-lg border ${comment.is_pinned ? 'bg-yellow-50 dark:bg-yellow-950/20 border-yellow-200 dark:border-yellow-800' : 'bg-background dark:bg-slate-800 dark:border-slate-700'}`}>
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-3">
                <Avatar className="h-8 w-8">
                  <AvatarImage src={comment.user?.raw_user_meta_data?.avatar_url} />
                  <AvatarFallback className="text-sm dark:bg-slate-700 dark:text-slate-300">
                    {comment.user?.raw_user_meta_data?.full_name
                      ? getUserInitials(comment.user.raw_user_meta_data.full_name)
                      : comment.user?.email?.charAt(0).toUpperCase() || 'U'}
                  </AvatarFallback>
                </Avatar>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm dark:text-slate-100">
                      {comment.user?.raw_user_meta_data?.full_name || comment.user?.email || 'Unknown User'}
                    </span>
                    {getCommentTypeBadge(comment.comment_type)}
                    {comment.is_pinned && (
                      <Pin className="h-3 w-3 text-yellow-600 dark:text-yellow-400" />
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground dark:text-slate-500">
                    {formatTimestamp(comment.created_at)}
                    {comment.updated_at && ' (edited)'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleTogglePin(comment.id)}
                  disabled={isPending}
                  className="h-8 w-8 p-0"
                >
                  <Pin className={`h-3 w-3 ${comment.is_pinned ? 'text-yellow-600 dark:text-yellow-400' : 'text-muted-foreground dark:text-slate-500'}`} />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => handleEditComment(comment.id)}
                  disabled={editingId === comment.id || isPending}
                  className="h-8 w-8 p-0"
                >
                  <Edit className="h-3 w-3" />
                </Button>
              </div>
            </div>

            {editingId === comment.id ? (
              <div className="space-y-3">
                <Textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="min-h-[80px]"
                />
                <div className="flex justify-end gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCancelEdit}
                  >
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleSaveEdit(comment.id)}
                    disabled={!editContent.trim() || isPending}
                  >
                    {isPending ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-sm leading-relaxed whitespace-pre-wrap dark:text-slate-300">
                {comment.content}
              </div>
            )}
          </div>
        ))}
      </div>
    );
  }
}

function EmptyState({
  type,
  isLspViewing,
  onCreateTask
}: {
  type: 'all' | 'comments' | 'tasks';
  isLspViewing?: boolean;
  onCreateTask?: () => void;
}) {
  if (type === 'tasks') {
    return (
      <div className="text-center py-8 text-muted-foreground dark:text-slate-400">
        <ClipboardList className="h-12 w-12 mx-auto mb-4 opacity-50 dark:text-slate-600" />
        <p>No tasks yet</p>
        <p className="text-sm mt-1">
          {isLspViewing
            ? 'Tasks assigned to you will appear here'
            : 'Create a task to assign work to team members or vendors'}
        </p>
        {!isLspViewing && onCreateTask && (
          <Button variant="outline" size="sm" className="mt-4" onClick={onCreateTask}>
            <Plus className="h-4 w-4 mr-2" />
            Create Task
          </Button>
        )}
      </div>
    );
  }

  if (type === 'comments') {
    return (
      <div className="text-center py-8 text-muted-foreground dark:text-slate-400">
        <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50 dark:text-slate-600" />
        <p>No comments yet</p>
        <p className="text-sm">Start the conversation by adding the first comment</p>
      </div>
    );
  }

  return (
    <div className="text-center py-8 text-muted-foreground dark:text-slate-400">
      <MessageSquare className="h-12 w-12 mx-auto mb-4 opacity-50 dark:text-slate-600" />
      <p>No comments or tasks yet</p>
      <p className="text-sm">Start the conversation by adding a comment or creating a task</p>
    </div>
  );
}
