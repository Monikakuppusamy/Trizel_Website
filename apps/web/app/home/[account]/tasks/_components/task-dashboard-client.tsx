'use client';

import { useState, useTransition } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import {
  CheckCircle,
  Clock,
  AlertTriangle,
  ListTodo,
} from 'lucide-react';

import { ListCutNotice } from '~/components/list-cut-notice';

import { TaskFilters } from './task-filters';
import { DashboardTaskCard } from './dashboard-task-card';
import type { TaskDashboardData, TaskFilters as TaskFiltersType } from '../_lib/server/tasks.loader';
import type { TaskStatus } from '../../invoices/_lib/types';

interface TaskDashboardClientProps {
  accountId: string;
  accountSlug: string;
  accountType: string;
  userId: string;
  initialData: TaskDashboardData;
}

export function TaskDashboardClient({
  accountId,
  accountSlug,
  accountType,
  userId,
  initialData,
}: TaskDashboardClientProps) {
  const [data, setData] = useState<TaskDashboardData>(initialData);
  const [isPending, startTransition] = useTransition();

  // Filter state
  const [statusFilter, setStatusFilter] = useState<TaskStatus | 'all'>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [dueDateFilter, setDueDateFilter] = useState<'all' | 'overdue' | 'today' | 'this_week'>('all');

  const refreshData = (filters: TaskFiltersType = {}) => {
    startTransition(async () => {
      try {
        const { loadTaskDashboardData } = await import('../_lib/server/tasks.loader');
        const newData = await loadTaskDashboardData(
          accountId,
          accountType,
          userId,
          filters
        );
        setData(newData);
      } catch (error) {
        console.error('Failed to refresh task data:', error);
      }
    });
  };

  const handleFilterChange = (
    status: TaskStatus | 'all' = statusFilter,
    category: string = categoryFilter,
    dueDate: 'all' | 'overdue' | 'today' | 'this_week' = dueDateFilter
  ) => {
    setStatusFilter(status);
    setCategoryFilter(category);
    setDueDateFilter(dueDate);

    refreshData({
      status,
      categoryId: category || undefined,
      dueDateFilter: dueDate,
    });
  };

  const handleClearFilters = () => {
    setStatusFilter('all');
    setCategoryFilter('');
    setDueDateFilter('all');
    refreshData({});
  };

  const handleTaskUpdate = () => {
    refreshData({
      status: statusFilter,
      categoryId: categoryFilter || undefined,
      dueDateFilter: dueDateFilter,
    });
  };

  return (
    <div className="space-y-6">
      <ListCutNotice truncated={data.truncated} shown={data.totalCount} noun="tasks" />

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total Tasks</p>
                <p className="text-2xl font-bold">{data.totalCount}</p>
              </div>
              <div className="p-3 bg-slate-100 dark:bg-slate-800 rounded-full">
                <ListTodo className="h-5 w-5 text-slate-600 dark:text-slate-400" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Open Tasks</p>
                <p className="text-2xl font-bold text-yellow-600">{data.openCount}</p>
              </div>
              <div className="p-3 bg-yellow-100 dark:bg-yellow-900/30 rounded-full">
                <Clock className="h-5 w-5 text-yellow-600" />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className={data.overdueCount > 0 ? 'border-red-200 dark:border-red-900/50' : ''}>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Overdue</p>
                <p className={`text-2xl font-bold ${data.overdueCount > 0 ? 'text-red-600' : ''}`}>
                  {data.overdueCount}
                </p>
              </div>
              <div className={`p-3 rounded-full ${data.overdueCount > 0 ? 'bg-red-100 dark:bg-red-900/30' : 'bg-slate-100 dark:bg-slate-800'}`}>
                <AlertTriangle className={`h-5 w-5 ${data.overdueCount > 0 ? 'text-red-600' : 'text-slate-600 dark:text-slate-400'}`} />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Completed</p>
                <p className="text-2xl font-bold text-green-600">
                  {data.tasks.filter(t => t.task_status === 'resolved').length}
                </p>
              </div>
              <div className="p-3 bg-green-100 dark:bg-green-900/30 rounded-full">
                <CheckCircle className="h-5 w-5 text-green-600" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <TaskFilters
        status={statusFilter}
        categoryId={categoryFilter}
        dueDateFilter={dueDateFilter}
        categories={data.categories}
        onStatusChange={(status) => handleFilterChange(status, categoryFilter, dueDateFilter)}
        onCategoryChange={(category) => handleFilterChange(statusFilter, category, dueDateFilter)}
        onDueDateFilterChange={(dueDate) => handleFilterChange(statusFilter, categoryFilter, dueDate)}
        onClearFilters={handleClearFilters}
      />

      {/* Task List */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            Tasks
            {data.tasks.length > 0 && (
              <Badge variant="secondary" className="ml-2">
                {data.tasks.length}
              </Badge>
            )}
          </h2>
          {isPending && <Spinner className="h-4 w-4" />}
        </div>

        {data.tasks.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center">
              <ListTodo className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <h3 className="font-medium text-lg mb-2">No tasks found</h3>
              <p className="text-muted-foreground text-sm">
                {statusFilter !== 'all' || categoryFilter || dueDateFilter !== 'all'
                  ? 'Try adjusting your filters to see more tasks.'
                  : accountType === 'shipper'
                  ? 'Create tasks on invoices to assign work to your team or vendors.'
                  : 'You have no tasks assigned to you yet.'
                }
              </p>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {data.tasks.map((task) => (
              <DashboardTaskCard
                key={task.id}
                task={task}
                accountSlug={accountSlug}
                onStatusUpdate={handleTaskUpdate}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
