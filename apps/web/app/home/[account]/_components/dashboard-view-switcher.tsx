'use client';

import { useState, useTransition } from 'react';

import { Calendar, CalendarDays, CalendarRange } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@kit/ui/select';
import { 
  ToggleGroup, 
  ToggleGroupItem 
} from '@kit/ui/toggle-group';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';

import { updateUserPreferenceAction } from '../_lib/server/server-actions';

export type DashboardViewType = 'dilo' | 'wilo' | 'milo';

interface DashboardViewSwitcherProps {
  initialView?: DashboardViewType;
  onViewChange?: (view: DashboardViewType) => void;
  className?: string;
  variant?: 'toggle' | 'select';
}

const viewOptions = [
  {
    value: 'dilo',
    label: 'Day in the Life Of',
    shortLabel: 'DILO',
    icon: Calendar,
    description: 'Daily operational view',
  },
  {
    value: 'wilo',
    label: 'Week in the Life Of',
    shortLabel: 'WILO',
    icon: CalendarDays,
    description: 'Weekly planning view',
  },
  {
    value: 'milo',
    label: 'Month in the Life Of',
    shortLabel: 'MILO',
    icon: CalendarRange,
    description: 'Monthly strategic view',
  },
] as const;

export function DashboardViewSwitcher({
  initialView = 'dilo',
  onViewChange,
  className,
  variant = 'toggle',
}: DashboardViewSwitcherProps) {
  const [currentView, setCurrentView] = useState<DashboardViewType>(initialView);
  const [isPending, startTransition] = useTransition();

  const handleViewChange = (newView: DashboardViewType) => {
    if (newView === currentView) return;

    setCurrentView(newView);
    onViewChange?.(newView);

    // Save preference to database
    startTransition(async () => {
      try {
        await updateUserPreferenceAction({
          dashboard_view: newView,
        });
      } catch (error) {
        console.error('Error saving dashboard view preference:', error);
        toast.error('Failed to save view preference');
      }
    });
  };

  if (variant === 'select') {
    return (
      <Select
        value={currentView}
        onValueChange={(value) => handleViewChange(value as DashboardViewType)}
        disabled={isPending}
      >
        <SelectTrigger className={cn('w-[180px]', className)}>
          <SelectValue>
            {viewOptions.find(v => v.value === currentView)?.shortLabel}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {viewOptions.map((option) => {
            const Icon = option.icon;
            return (
              <SelectItem key={option.value} value={option.value}>
                <div className="flex items-center gap-2">
                  <Icon className="h-4 w-4" />
                  <div>
                    <div className="font-medium">{option.shortLabel}</div>
                    <div className="text-xs text-muted-foreground">
                      {option.description}
                    </div>
                  </div>
                </div>
              </SelectItem>
            );
          })}
        </SelectContent>
      </Select>
    );
  }

  return (
    <ToggleGroup
      type="single"
      value={currentView}
      onValueChange={(value) => {
        if (value) handleViewChange(value as DashboardViewType);
      }}
      className={cn('inline-flex', className)}
      disabled={isPending}
    >
      {viewOptions.map((option) => {
        const Icon = option.icon;
        return (
          <ToggleGroupItem
            key={option.value}
            value={option.value}
            aria-label={option.label}
            title={option.description}
            className="gap-2"
          >
            <Icon className="h-4 w-4" />
            <span className="hidden sm:inline">{option.shortLabel}</span>
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}