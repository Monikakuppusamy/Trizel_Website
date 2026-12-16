'use client';

import { Badge } from '@kit/ui/badge';
import { AlertCircle, Clock, CheckCircle2, XCircle, AlertTriangle } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { formatDate } from '~/lib/utils/date-format';

export type TaskStatus = 'open' | 'in_progress' | 'resolved' | 'cancelled';

interface TaskStatusBadgeProps {
  status: TaskStatus;
  dueDate?: string | null;
  showDueDate?: boolean;
  className?: string;
}

const statusConfig: Record<
  TaskStatus,
  {
    label: string;
    variant: 'default' | 'secondary' | 'destructive' | 'outline';
    icon: React.ElementType;
    className: string;
  }
> = {
  open: {
    label: 'Open',
    variant: 'destructive',
    icon: AlertCircle,
    className: 'bg-yellow-100 text-yellow-800 border-yellow-200 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-800',
  },
  in_progress: {
    label: 'In Progress',
    variant: 'default',
    icon: Clock,
    className: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800',
  },
  resolved: {
    label: 'Resolved',
    variant: 'secondary',
    icon: CheckCircle2,
    className: 'bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800',
  },
  cancelled: {
    label: 'Cancelled',
    variant: 'outline',
    icon: XCircle,
    className: 'bg-gray-100 text-gray-600 border-gray-200 dark:bg-gray-800/50 dark:text-gray-400 dark:border-gray-700',
  },
};

export function TaskStatusBadge({
  status,
  dueDate,
  showDueDate = false,
  className,
}: TaskStatusBadgeProps) {
  const config = statusConfig[status];
  const Icon = config.icon;

  // Check if task is overdue
  const isOverdue =
    status !== 'resolved' &&
    status !== 'cancelled' &&
    dueDate &&
    new Date(dueDate) < new Date();

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Badge
        variant="outline"
        className={cn('flex items-center gap-1 px-2 py-0.5', config.className)}
      >
        <Icon className="h-3 w-3" />
        <span>{config.label}</span>
      </Badge>

      {isOverdue && (
        <Badge
          variant="destructive"
          className="flex items-center gap-1 px-2 py-0.5 bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800"
        >
          <AlertTriangle className="h-3 w-3" />
          <span>Overdue</span>
        </Badge>
      )}

      {showDueDate && dueDate && !isOverdue && (
        <span className="text-xs text-muted-foreground">
          Due {formatDate(dueDate)}
        </span>
      )}
    </div>
  );
}

export function getTaskStatusColor(status: TaskStatus): string {
  return statusConfig[status].className;
}

export function getTaskStatusLabel(status: TaskStatus): string {
  return statusConfig[status].label;
}
