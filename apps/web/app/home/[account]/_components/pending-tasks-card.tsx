'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Skeleton } from '@kit/ui/skeleton';
import { toast } from '@kit/ui/sonner';
import {
  ListTodo,
  FileText,
  Clock,
  AlertTriangle,
  Play,
  CheckCircle,
  ExternalLink,
  ArrowRight,
  Calendar,
  Building2,
} from 'lucide-react';

import type { DashboardTask } from '../tasks/_lib/server/tasks.loader';

interface PendingTasksCardProps {
  accountSlug: string;
  accountId: string;
  accountType: 'lsp' | 'shipper';
  userId: string;
}

export function PendingTasksCard({
  accountSlug,
  accountId,
  accountType,
  userId,
}: PendingTasksCardProps) {
  const [tasks, setTasks] = useState<DashboardTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [summary, setSummary] = useState({ openCount: 0, overdueCount: 0, dueTodayCount: 0 });
  const [isPending, startTransition] = useTransition();

  const loadTasks = async () => {
    try {
      const { loadTaskDashboardData, getTaskSummary } = await import('../tasks/_lib/server/tasks.loader');

      const [dashboardData, summaryData] = await Promise.all([
        loadTaskDashboardData(accountId, accountType, userId, { status: 'all' }),
        getTaskSummary(accountId, accountType, userId),
      ]);

      // Filter to only open/in_progress tasks and limit to top 10
      const pendingTasks = dashboardData.tasks
        .filter(t => t.task_status === 'open' || t.task_status === 'in_progress')
        .slice(0, 10);

      setTasks(pendingTasks);
      setSummary(summaryData);
    } catch (error) {
      console.error('Error loading tasks:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [accountId, accountType, userId]);

  const handleMarkInProgress = (taskId: string) => {
    startTransition(async () => {
      try {
        const { updateTaskStatusAction } = await import('../invoices/_lib/server/task-actions');
        await updateTaskStatusAction({
          taskId,
          newStatus: 'in_progress',
        });
        toast.success('Task marked as in progress');
        loadTasks();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to update task');
      }
    });
  };

  const handleMarkComplete = (taskId: string) => {
    startTransition(async () => {
      try {
        const { resolveTaskAction } = await import('../invoices/_lib/server/task-actions');
        await resolveTaskAction({
          taskId,
          accountSlug,
        });
        toast.success('Task completed');
        loadTasks();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to complete task');
      }
    });
  };

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return null;
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  };

  const isOverdue = (task: DashboardTask) => {
    if (!task.due_date) return false;
    return new Date(task.due_date) < new Date() &&
      (task.task_status === 'open' || task.task_status === 'in_progress');
  };

  if (isLoading) {
    return (
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="space-y-2">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center text-lg">
              <ListTodo className="h-5 w-5 mr-2 text-primary" />
              Pending Tasks
            </CardTitle>
            <CardDescription className="flex items-center gap-3 mt-1">
              <span>{summary.openCount} open</span>
              {summary.overdueCount > 0 && (
                <Badge variant="destructive" className="text-xs">
                  <AlertTriangle className="h-3 w-3 mr-1" />
                  {summary.overdueCount} overdue
                </Badge>
              )}
              {summary.dueTodayCount > 0 && (
                <Badge variant="warning" className="text-xs">
                  <Clock className="h-3 w-3 mr-1" />
                  {summary.dueTodayCount} due today
                </Badge>
              )}
            </CardDescription>
          </div>
          <Link href={`/home/${accountSlug}/tasks`}>
            <Button variant="outline" size="sm">
              View All
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        {tasks.length === 0 ? (
          <div className="text-center py-8">
            <CheckCircle className="h-12 w-12 mx-auto text-green-500 mb-3" />
            <p className="text-sm font-medium">All caught up!</p>
            <p className="text-xs text-muted-foreground mt-1">
              No pending tasks at the moment
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {tasks.map((task) => {
              const taskOverdue = isOverdue(task);
              const invoiceLinkSlug = accountSlug;

              return (
                <div
                  key={task.id}
                  className={`flex items-start justify-between gap-3 p-3 rounded-lg border transition-colors ${
                    taskOverdue
                      ? 'border-red-200 bg-red-50/50 dark:border-red-900/50 dark:bg-red-950/20'
                      : 'hover:bg-muted/50'
                  }`}
                >
                  <div className="flex-1 min-w-0 space-y-1">
                    {/* Invoice link */}
                    <Link
                      href={`/home/${invoiceLinkSlug}/invoices/${task.invoice_id}?tab=comments&task=${task.id}`}
                      className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline"
                    >
                      <FileText className="h-3 w-3" />
                      Invoice #{task.invoice_number}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </Link>

                    {/* Task content */}
                    <p className="text-sm line-clamp-1">{task.content}</p>

                    {/* Meta info */}
                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      {task.shipper_name && (
                        <span className="flex items-center gap-1">
                          <Building2 className="h-3 w-3" />
                          {task.shipper_name}
                        </span>
                      )}
                      {task.due_date && (
                        <span className={`flex items-center gap-1 ${taskOverdue ? 'text-red-600 dark:text-red-400' : ''}`}>
                          <Calendar className="h-3 w-3" />
                          {formatDate(task.due_date)}
                        </span>
                      )}
                      <Badge
                        variant={task.task_status === 'in_progress' ? 'default' : 'secondary'}
                        className="text-[10px] h-5"
                      >
                        {task.task_status === 'in_progress' ? 'In Progress' : 'Open'}
                      </Badge>
                    </div>
                  </div>

                  {/* Quick actions */}
                  <div className="flex items-center gap-1 shrink-0">
                    {task.task_status === 'open' && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleMarkInProgress(task.id)}
                        disabled={isPending}
                        className="h-7 px-2"
                        title="Start task"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleMarkComplete(task.id)}
                      disabled={isPending}
                      className="h-7 px-2 text-green-600 hover:text-green-700 hover:bg-green-50 dark:hover:bg-green-950/30"
                      title="Complete task"
                    >
                      <CheckCircle className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              );
            })}

            {summary.openCount > 10 && (
              <div className="text-center pt-2">
                <Link href={`/home/${accountSlug}/tasks`}>
                  <Button variant="link" size="sm" className="text-xs">
                    View {summary.openCount - 10} more tasks
                    <ArrowRight className="h-3 w-3 ml-1" />
                  </Button>
                </Link>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
