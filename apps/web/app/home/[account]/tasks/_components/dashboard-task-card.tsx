'use client';

import React, { useState, useTransition } from 'react';
import Link from 'next/link';
import { Card, CardContent } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import {
  Calendar,
  FileText,
  User,
  Building2,
  Tag,
  Clock,
  Play,
  CheckCircle,
  ExternalLink,
  AlertTriangle,
} from 'lucide-react';

import { TaskStatusBadge } from '../../invoices/[id]/_components/task-status-badge';
import type { DashboardTask } from '../_lib/server/tasks.loader';

interface DashboardTaskCardProps {
  task: DashboardTask;
  accountSlug: string;
  onStatusUpdate?: () => void;
}

export function DashboardTaskCard({
  task,
  accountSlug,
  onStatusUpdate,
}: DashboardTaskCardProps) {
  const [isPending, startTransition] = useTransition();

  const isOverdue = task.due_date &&
    new Date(task.due_date) < new Date() &&
    (task.task_status === 'open' || task.task_status === 'in_progress');

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return null;
    return new Date(dateString).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const handleMarkInProgress = () => {
    startTransition(async () => {
      try {
        const { updateTaskStatusAction } = await import('../../invoices/_lib/server/task-actions');
        await updateTaskStatusAction({
          taskId: task.id,
          newStatus: 'in_progress',
        });
        toast.success('Task marked as in progress');
        onStatusUpdate?.();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to update task');
      }
    });
  };

  const handleMarkComplete = () => {
    startTransition(async () => {
      try {
        const { resolveTaskAction } = await import('../../invoices/_lib/server/task-actions');
        await resolveTaskAction({
          taskId: task.id,
          accountSlug,
        });
        toast.success('Task marked as complete');
        onStatusUpdate?.();
      } catch (error) {
        toast.error((error as Error).message || 'Failed to complete task');
      }
    });
  };

  // Always use the current account slug for navigation — LSP users access
  // shipper invoices through their own account context, not the shipper's.
  const invoiceLinkSlug = accountSlug;

  return (
    <Card className={`transition-colors ${isOverdue ? 'border-red-200 bg-red-50/30 dark:border-red-900/50 dark:bg-red-900/10' : ''}`}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-4">
          {/* Main Content */}
          <div className="flex-1 min-w-0 space-y-3">
            {/* Invoice reference and status */}
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={`/home/${invoiceLinkSlug}/invoices/${task.invoice_id}?tab=comments&task=${task.id}`}
                className="flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
              >
                <FileText className="h-3.5 w-3.5" />
                Invoice #{task.invoice_number}
                <ExternalLink className="h-3 w-3" />
              </Link>

              {React.createElement(TaskStatusBadge as any, { status: task.task_status, size: "sm" })}

              {isOverdue && (
                <Badge variant="destructive" className="text-xs">
                  <AlertTriangle className="h-3 w-3 mr-1" />
                  Overdue
                </Badge>
              )}
            </div>

            {/* Task content */}
            <p className="text-sm line-clamp-2">{task.content}</p>

            {/* Meta info */}
            <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
              {/* Category */}
              {task.task_category && (
                <div className="flex items-center gap-1">
                  <Tag className="h-3 w-3" />
                  <span>{task.task_category.name}</span>
                </div>
              )}

              {/* Assignee */}
              {(task.assignee_user || task.assignee_account) && (
                <div className="flex items-center gap-1">
                  {task.assignee_user ? (
                    <>
                      <User className="h-3 w-3" />
                      <span>{task.assignee_user.name}</span>
                    </>
                  ) : (
                    <>
                      <Building2 className="h-3 w-3" />
                      <span>{task.assignee_account?.name}</span>
                    </>
                  )}
                </div>
              )}

              {/* Due date */}
              {task.due_date && (
                <div className={`flex items-center gap-1 ${isOverdue ? 'text-red-600 dark:text-red-400' : ''}`}>
                  <Calendar className="h-3 w-3" />
                  <span>Due {formatDate(task.due_date)}</span>
                </div>
              )}

              {/* Created date */}
              <div className="flex items-center gap-1">
                <Clock className="h-3 w-3" />
                <span>Created {formatDate(task.created_at)}</span>
              </div>

              {/* Shipper name (for LSP users) */}
              {task.shipper_name && (
                <div className="flex items-center gap-1">
                  <Building2 className="h-3 w-3" />
                  <span>{task.shipper_name}</span>
                </div>
              )}
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-col gap-2 shrink-0">
            {task.task_status === 'open' && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleMarkInProgress}
                disabled={isPending}
              >
                <Play className="h-3.5 w-3.5 mr-1" />
                Start
              </Button>
            )}

            {(task.task_status === 'open' || task.task_status === 'in_progress') && (
              <Button
                variant="default"
                size="sm"
                onClick={handleMarkComplete}
                disabled={isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                <CheckCircle className="h-3.5 w-3.5 mr-1" />
                Complete
              </Button>
            )}

            {(task.task_status === 'resolved' || task.task_status === 'cancelled') && (
              <Link href={`/home/${invoiceLinkSlug}/invoices/${task.invoice_id}?tab=comments&task=${task.id}`}>
                <Button variant="outline" size="sm">
                  <ExternalLink className="h-3.5 w-3.5 mr-1" />
                  View
                </Button>
              </Link>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
