'use client';

import { useEffect } from 'react';
import { Calendar } from 'lucide-react';
import { format } from 'date-fns';
import { UseFormReturn } from 'react-hook-form';

import { Button } from '@kit/ui/button';
import { Calendar as CalendarComponent } from '@kit/ui/calendar';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@kit/ui/form';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { cn } from '@kit/ui/cn';

interface LaneValidityFieldsProps {
  form: UseFormReturn<any>;
  rateCardDates?: {
    effectiveFrom?: Date | null;
    effectiveTo?: Date | null;
  };
  index: number;
  isEditing?: boolean; // Add this prop to know if we're editing existing lane pairs
}

export function LaneValidityFields({ 
  form, 
  rateCardDates,
  index,
  isEditing = false 
}: LaneValidityFieldsProps) {
  const fieldPrefix = `lanePairs.${index}`;

  // Only set default dates for NEW lane pairs, not when editing existing ones
  useEffect(() => {
    // Skip if we're editing existing lane pairs
    if (isEditing) {
      return;
    }

    if (rateCardDates?.effectiveFrom) {
      const currentLaneFrom = form.getValues(`${fieldPrefix}.lane_valid_from`);
      if (!currentLaneFrom) {
        form.setValue(`${fieldPrefix}.lane_valid_from`, rateCardDates.effectiveFrom);
      }
    }
    if (rateCardDates?.effectiveTo) {
      const currentLaneTo = form.getValues(`${fieldPrefix}.lane_valid_to`);
      if (!currentLaneTo) {
        form.setValue(`${fieldPrefix}.lane_valid_to`, rateCardDates.effectiveTo);
      }
    }
  }, [rateCardDates, form, fieldPrefix, isEditing]);

  return (
    <div className="grid grid-cols-2 gap-4">
      <FormField
        control={form.control}
        name={`${fieldPrefix}.lane_valid_from`}
        render={({ field }) => (
          <FormItem>
            <FormLabel>Lane Valid From</FormLabel>
            <Popover>
              <PopoverTrigger asChild>
                <FormControl>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full pl-3 text-left font-normal",
                      !field.value && "text-muted-foreground"
                    )}
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    {field.value ? (
                      format(new Date(field.value), "dd MMM yyyy")
                    ) : (
                      <span>Select date</span>
                    )}
                  </Button>
                </FormControl>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="single"
                  selected={field.value ? new Date(field.value) : undefined}
                  onSelect={(date) => field.onChange(date)}
                  disabled={(date) => {
                    // For existing lane pairs in versions, allow any date
                    // The constraint has been removed from the database
                    
                    // Only disable dates after lane end date if set
                    const laneEndDate = form.getValues(`${fieldPrefix}.lane_valid_to`);
                    if (laneEndDate && date > new Date(laneEndDate)) {
                      return true;
                    }
                    return false;
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            <FormDescription>
              Optional: Specific start date for this lane
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />

      <FormField
        control={form.control}
        name={`${fieldPrefix}.lane_valid_to`}
        render={({ field }) => (
          <FormItem>
            <FormLabel>Lane Valid To</FormLabel>
            <Popover>
              <PopoverTrigger asChild>
                <FormControl>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full pl-3 text-left font-normal",
                      !field.value && "text-muted-foreground"
                    )}
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    {field.value ? (
                      format(new Date(field.value), "dd MMM yyyy")
                    ) : (
                      <span>Select date</span>
                    )}
                  </Button>
                </FormControl>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <CalendarComponent
                  mode="single"
                  selected={field.value ? new Date(field.value) : undefined}
                  onSelect={(date) => field.onChange(date)}
                  disabled={(date) => {
                    // Disable dates before lane start date
                    const laneStartDate = form.getValues(`${fieldPrefix}.lane_valid_from`);
                    if (laneStartDate && date < new Date(laneStartDate)) {
                      return true;
                    }
                    return false;
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
            <FormDescription>
              Optional: Specific end date for this lane
            </FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}