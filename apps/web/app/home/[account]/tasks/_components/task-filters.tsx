'use client';

import { Button } from '@kit/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { X, Filter } from 'lucide-react';

import type { TaskStatus } from '../../invoices/_lib/types';

interface Category {
  id: string;
  name: string;
}

interface TaskFiltersProps {
  status: TaskStatus | 'all';
  categoryId: string;
  dueDateFilter: 'all' | 'overdue' | 'today' | 'this_week';
  categories: Category[];
  onStatusChange: (status: TaskStatus | 'all') => void;
  onCategoryChange: (categoryId: string) => void;
  onDueDateFilterChange: (filter: 'all' | 'overdue' | 'today' | 'this_week') => void;
  onClearFilters: () => void;
}

export function TaskFilters({
  status,
  categoryId,
  dueDateFilter,
  categories,
  onStatusChange,
  onCategoryChange,
  onDueDateFilterChange,
  onClearFilters,
}: TaskFiltersProps) {
  const hasActiveFilters = status !== 'all' || categoryId !== '' || dueDateFilter !== 'all';

  return (
    <div className="flex flex-wrap items-center gap-3 p-4 bg-muted/30 rounded-lg border">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Filter className="h-4 w-4" />
        <span>Filters:</span>
      </div>

      {/* Status Filter */}
      <Select value={status} onValueChange={(value) => onStatusChange(value as TaskStatus | 'all')}>
        <SelectTrigger className="w-[140px]">
          <SelectValue placeholder="Status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Statuses</SelectItem>
          <SelectItem value="open">Open</SelectItem>
          <SelectItem value="in_progress">In Progress</SelectItem>
          <SelectItem value="resolved">Resolved</SelectItem>
          <SelectItem value="cancelled">Cancelled</SelectItem>
        </SelectContent>
      </Select>

      {/* Category Filter */}
      <Select value={categoryId || 'all'} onValueChange={(value) => onCategoryChange(value === 'all' ? '' : value)}>
        <SelectTrigger className="w-[160px]">
          <SelectValue placeholder="Category" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Categories</SelectItem>
          {categories.map((category) => (
            <SelectItem key={category.id} value={category.id}>
              {category.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* Due Date Filter */}
      <Select value={dueDateFilter} onValueChange={(value) => onDueDateFilterChange(value as 'all' | 'overdue' | 'today' | 'this_week')}>
        <SelectTrigger className="w-[150px]">
          <SelectValue placeholder="Due Date" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Dates</SelectItem>
          <SelectItem value="overdue">Overdue</SelectItem>
          <SelectItem value="today">Due Today</SelectItem>
          <SelectItem value="this_week">Due This Week</SelectItem>
        </SelectContent>
      </Select>

      {/* Clear Filters */}
      {hasActiveFilters && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onClearFilters}
          className="text-muted-foreground hover:text-foreground"
        >
          <X className="h-4 w-4 mr-1" />
          Clear
        </Button>
      )}
    </div>
  );
}
