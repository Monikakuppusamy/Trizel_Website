'use client';

import { useState, useMemo } from 'react';
import { Button } from '@kit/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { ClipboardList, Filter, ArrowUpDown } from 'lucide-react';

import { TaskCard } from './task-card';
import type { TaskStatus } from './task-status-badge';

interface Task {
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
}

interface TaskListProps {
  tasks: Task[];
  invoiceId: string;
  accountId: string;
  accountSlug: string;
  currentUserId?: string;
  currentAccountId?: string;
  isAdmin?: boolean;
  onUpdate?: () => void;
}

type SortOption = 'due_date' | 'created_at' | 'status';
type FilterOption = 'all' | 'open' | 'in_progress' | 'resolved' | 'cancelled';

export function TaskList({
  tasks,
  invoiceId,
  accountId,
  accountSlug,
  currentUserId,
  currentAccountId,
  isAdmin = false,
  onUpdate,
}: TaskListProps) {
  const [filterStatus, setFilterStatus] = useState<FilterOption>('all');
  const [sortBy, setSortBy] = useState<SortOption>('due_date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Filter and sort tasks
  const filteredAndSortedTasks = useMemo(() => {
    let result = [...tasks];

    // Apply filter
    if (filterStatus !== 'all') {
      result = result.filter((task) => task.task_status === filterStatus);
    }

    // Apply sort
    result.sort((a, b) => {
      let comparison = 0;

      switch (sortBy) {
        case 'due_date': {
          const dateA = a.due_date ? new Date(a.due_date).getTime() : Infinity;
          const dateB = b.due_date ? new Date(b.due_date).getTime() : Infinity;
          comparison = dateA - dateB;
          break;
        }
        case 'created_at':
          comparison =
            new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
          break;
        case 'status': {
          const statusOrder: Record<TaskStatus, number> = {
            open: 0,
            in_progress: 1,
            resolved: 2,
            cancelled: 3,
          };
          comparison = statusOrder[a.task_status] - statusOrder[b.task_status];
          break;
        }
      }

      return sortOrder === 'asc' ? comparison : -comparison;
    });

    return result;
  }, [tasks, filterStatus, sortBy, sortOrder]);

  // Count tasks by status
  const statusCounts = useMemo(() => {
    return {
      all: tasks.length,
      open: tasks.filter((t) => t.task_status === 'open').length,
      in_progress: tasks.filter((t) => t.task_status === 'in_progress').length,
      resolved: tasks.filter((t) => t.task_status === 'resolved').length,
      cancelled: tasks.filter((t) => t.task_status === 'cancelled').length,
    };
  }, [tasks]);

  const toggleSortOrder = () => {
    setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
  };

  if (tasks.length === 0) {
    return (
      <div className="text-center py-8">
        <ClipboardList className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
        <p className="text-muted-foreground">No tasks found</p>
        <p className="text-sm text-muted-foreground mt-1">
          Tasks will appear here when created on this invoice
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter and Sort Controls */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-muted-foreground" />
          <Select
            value={filterStatus}
            onValueChange={(value) => setFilterStatus(value as FilterOption)}
          >
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Filter by status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Tasks ({statusCounts.all})</SelectItem>
              <SelectItem value="open">Open ({statusCounts.open})</SelectItem>
              <SelectItem value="in_progress">
                In Progress ({statusCounts.in_progress})
              </SelectItem>
              <SelectItem value="resolved">
                Resolved ({statusCounts.resolved})
              </SelectItem>
              <SelectItem value="cancelled">
                Cancelled ({statusCounts.cancelled})
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
          <Select
            value={sortBy}
            onValueChange={(value) => setSortBy(value as SortOption)}
          >
            <SelectTrigger className="w-[160px]">
              <SelectValue placeholder="Sort by" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="due_date">Due Date</SelectItem>
              <SelectItem value="created_at">Created Date</SelectItem>
              <SelectItem value="status">Status</SelectItem>
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleSortOrder}
            className="px-2"
          >
            {sortOrder === 'asc' ? '↑' : '↓'}
          </Button>
        </div>

        {filterStatus !== 'all' && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setFilterStatus('all')}
            className="text-muted-foreground"
          >
            Clear filter
          </Button>
        )}
      </div>

      {/* Task List */}
      <div className="space-y-3">
        {filteredAndSortedTasks.length === 0 ? (
          <div className="text-center py-6">
            <p className="text-muted-foreground">
              No {filterStatus !== 'all' ? filterStatus.replace('_', ' ') : ''} tasks
            </p>
          </div>
        ) : (
          filteredAndSortedTasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              invoiceId={invoiceId}
              accountId={accountId}
              accountSlug={accountSlug}
              currentUserId={currentUserId}
              currentAccountId={currentAccountId}
              isAdmin={isAdmin}
              onUpdate={onUpdate}
            />
          ))
        )}
      </div>

      {/* Summary */}
      {tasks.length > 0 && (
        <div className="text-xs text-muted-foreground text-center pt-2 border-t">
          Showing {filteredAndSortedTasks.length} of {tasks.length} tasks
        </div>
      )}
    </div>
  );
}
