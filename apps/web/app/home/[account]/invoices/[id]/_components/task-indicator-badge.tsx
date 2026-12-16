'use client';

import { Badge } from '@kit/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { ClipboardList } from 'lucide-react';

interface TaskSummary {
  id: string;
  content: string;
  task_status: string;
  task_category: { id: string; name: string } | null;
}

interface TaskIndicatorBadgeProps {
  tasks: TaskSummary[];
  onTaskClick?: (taskId: string) => void;
}

/**
 * TaskIndicatorBadge Component
 *
 * Displays a badge showing the count of open/in-progress tasks for a line item.
 * On click, shows a popover with task summaries.
 */
export function TaskIndicatorBadge({
  tasks,
  onTaskClick,
}: TaskIndicatorBadgeProps) {
  if (!tasks || tasks.length === 0) {
    return null;
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Badge
          variant="outline"
          className="cursor-pointer bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100 dark:bg-orange-900/20 dark:text-orange-400 dark:border-orange-800 dark:hover:bg-orange-900/30"
        >
          <ClipboardList className="h-3 w-3 mr-1" />
          {tasks.length}
        </Badge>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <div className="p-3 border-b dark:border-slate-700">
          <h4 className="font-medium text-sm dark:text-slate-100">
            Open Tasks ({tasks.length})
          </h4>
        </div>
        <div className="max-h-60 overflow-y-auto">
          {tasks.map((task) => (
            <div
              key={task.id}
              className="p-3 border-b last:border-b-0 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
              onClick={() => onTaskClick?.(task.id)}
            >
              <div className="flex items-center gap-2 mb-1">
                {task.task_category && (
                  <Badge
                    variant="secondary"
                    className="text-xs dark:bg-slate-700 dark:text-slate-300"
                  >
                    {task.task_category.name}
                  </Badge>
                )}
                <Badge
                  variant="outline"
                  className={`text-xs ${
                    task.task_status === 'in_progress'
                      ? 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-400 dark:border-blue-800'
                      : 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-900/20 dark:text-yellow-400 dark:border-yellow-800'
                  }`}
                >
                  {task.task_status === 'in_progress' ? 'In Progress' : 'Open'}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground dark:text-slate-400 line-clamp-2">
                {task.content}
              </p>
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
