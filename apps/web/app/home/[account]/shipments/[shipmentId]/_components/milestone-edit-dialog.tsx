'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import { Button } from '@kit/ui/button';
import { Calendar } from '@kit/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@kit/ui/popover';
import { Textarea } from '@kit/ui/textarea';
import { cn } from '@kit/ui/cn';
import { updateMilestone } from '../../_lib/server/milestone-actions';

// ----------------------------------------------------------------
// Props
// ----------------------------------------------------------------

interface MilestoneEditDialogProps {
  shipmentId: string;
  accountId: string;
  accountSlug: string;
  milestoneKey: string;
  milestoneLabel: string;
  currentValue: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

function parseISODateToLocal(dateStr: string | null): Date | undefined {
  if (!dateStr) return undefined;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day);
}

function formatDateDisplay(dateStr: string | null): string {
  if (!dateStr) return 'Not set';
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  const d = new Date(year, month - 1, day);
  return d.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function dateToISOString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

export function MilestoneEditDialog({
  shipmentId,
  accountId,
  accountSlug: _accountSlug,
  milestoneKey,
  milestoneLabel,
  currentValue,
  open,
  onOpenChange,
}: MilestoneEditDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    parseISODateToLocal(currentValue),
  );
  const [reason, setReason] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);

  // Reset state when dialog opens/closes
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      // Reset on close
      setSelectedDate(parseISODateToLocal(currentValue));
      setReason('');
      setCalendarOpen(false);
    }
    onOpenChange(nextOpen);
  };

  // Check if date has changed
  const selectedDateISO = selectedDate ? dateToISOString(selectedDate) : null;
  const dateChanged = selectedDateISO !== null && selectedDateISO !== currentValue;

  // Save button enabled conditions
  const canSave = dateChanged && reason.length >= 10;

  const handleSave = () => {
    if (!canSave || !selectedDateISO) return;

    startTransition(async () => {
      try {
        await updateMilestone({
          accountId,
          shipmentId,
          field: milestoneKey,
          newValue: selectedDateISO,
          reason,
        });

        toast.success('Milestone updated');
        onOpenChange(false);
        router.refresh();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update milestone';
        toast.error(message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-test="milestone-edit-dialog">
        <DialogHeader>
          <DialogTitle>Edit {milestoneLabel}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Current value (read-only) */}
          <div className="space-y-1">
            <p className="text-sm font-medium">Current Date</p>
            <p className="text-muted-foreground text-sm">
              {formatDateDisplay(currentValue)}
            </p>
          </div>

          {/* New date picker */}
          <div className="space-y-1">
            <p className="text-sm font-medium">New Date</p>
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal',
                    !selectedDate && 'text-muted-foreground',
                  )}
                  disabled={isPending}
                  data-test="milestone-date-picker"
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {selectedDate ? (
                    format(selectedDate, 'dd MMM yyyy')
                  ) : (
                    <span>Pick a date</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => {
                    setSelectedDate(date);
                    setCalendarOpen(false);
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>

          {/* Reason textarea */}
          <div className="space-y-1">
            <p className="text-sm font-medium">Reason for Change</p>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this date changing? (min 10 characters)"
              disabled={isPending}
              rows={3}
              data-test="milestone-reason-input"
            />
            <p
              className={cn(
                'text-xs',
                reason.length >= 10
                  ? 'text-foreground'
                  : 'text-muted-foreground',
              )}
            >
              {reason.length}/10 characters
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!canSave || isPending}
            data-test="milestone-save-btn"
          >
            {isPending ? 'Saving...' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
