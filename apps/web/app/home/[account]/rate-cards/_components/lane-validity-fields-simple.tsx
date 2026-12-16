'use client';

import { Calendar } from 'lucide-react';
import { format } from 'date-fns';

import { Button } from '@kit/ui/button';
import { Calendar as CalendarComponent } from '@kit/ui/calendar';
import { Label } from '@kit/ui/label';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { cn } from '@kit/ui/cn';

interface SimpleLaneValidityFieldsProps {
  effectiveFrom: Date;
  effectiveTo?: Date;
  onEffectiveFromChange: (date: Date | undefined) => void;
  onEffectiveToChange: (date: Date | undefined) => void;
  rateCardDates?: {
    effectiveFrom?: Date | null;
    effectiveTo?: Date | null;
  };
  // When set, the "From" field renders as a fixed, non-editable value instead
  // of a date picker — used when continuing an expired/expiring rate card,
  // where the new period must start exactly where the old one ended.
  lockedFromReason?: string;
}

export function SimpleLaneValidityFields({
  effectiveFrom,
  effectiveTo,
  onEffectiveFromChange,
  onEffectiveToChange,
  rateCardDates,
  lockedFromReason,
}: SimpleLaneValidityFieldsProps) {
  // Calculate date constraints
  const minFromDate = rateCardDates?.effectiveFrom || undefined;
  const maxFromDate = rateCardDates?.effectiveTo || undefined;
  const minToDate = effectiveFrom || undefined;
  const maxToDate = rateCardDates?.effectiveTo || undefined;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        {/* Effective From Field */}
        <div className="space-y-2">
          <Label>Lane Valid From *</Label>
          {lockedFromReason ? (
            <>
              <div
                className={cn(
                  'flex w-full items-center rounded-md border bg-muted px-3 py-2 text-sm font-normal text-muted-foreground',
                )}
                data-test="lane-valid-from-locked"
              >
                <Calendar className="mr-2 h-4 w-4" />
                {effectiveFrom ? format(effectiveFrom, 'PPP') : 'Not set'}
              </div>
              <p className="text-sm text-muted-foreground">{lockedFromReason}</p>
            </>
          ) : (
            <>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !effectiveFrom && "text-muted-foreground"
                    )}
                  >
                    <Calendar className="mr-2 h-4 w-4" />
                    {effectiveFrom ? format(effectiveFrom, "PPP") : "Select date"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0">
                  <CalendarComponent
                    mode="single"
                    selected={effectiveFrom}
                    onSelect={onEffectiveFromChange}
                    disabled={(date) => {
                      if (minFromDate && date < minFromDate) return true;
                      if (maxFromDate && date > maxFromDate) return true;
                      if (effectiveTo && date > effectiveTo) return true;
                      return false;
                    }}
                    defaultMonth={effectiveFrom || new Date()}
                    captionLayout="dropdown"
                    startMonth={new Date(2020, 0)}
                    endMonth={new Date(2030, 11)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              {rateCardDates?.effectiveFrom && (
                <p className="text-sm text-muted-foreground">
                  Must be after rate card start date: {format(rateCardDates.effectiveFrom, "PP")}
                </p>
              )}
            </>
          )}
        </div>

        {/* Effective To Field */}
        <div className="space-y-2">
          <Label>Lane Valid To</Label>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className={cn(
                  "w-full justify-start text-left font-normal",
                  !effectiveTo && "text-muted-foreground"
                )}
              >
                <Calendar className="mr-2 h-4 w-4" />
                {effectiveTo ? format(effectiveTo, "PPP") : "Select date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0">
              <CalendarComponent
                mode="single"
                selected={effectiveTo}
                onSelect={onEffectiveToChange}
                disabled={(date) => {
                  if (minToDate && date < minToDate) return true;
                  if (maxToDate && date > maxToDate) return true;
                  return false;
                }}
                defaultMonth={effectiveTo || effectiveFrom || new Date()}
                captionLayout="dropdown"
                startMonth={new Date(2020, 0)}
                endMonth={new Date(2030, 11)}
                initialFocus
              />
            </PopoverContent>
          </Popover>
          {effectiveTo && effectiveFrom && effectiveTo < effectiveFrom && (
            <p className="text-sm text-destructive">
              Must be after lane start date ({format(effectiveFrom, "PP")})
            </p>
          )}
          {rateCardDates?.effectiveTo && (
            <p className="text-sm text-muted-foreground">
              Cannot exceed rate card end date: {format(rateCardDates.effectiveTo, "PP")}
            </p>
          )}
        </div>
      </div>

      {/* Visual Timeline */}
      {effectiveFrom && (
        <div className="rounded-lg border bg-muted/50 p-4">
          <h4 className="mb-2 text-sm font-medium">Lane Validity Period</h4>
          <div className="relative">
            <div className="h-2 w-full rounded-full bg-muted">
              <div 
                className="h-2 rounded-full bg-primary"
                style={{
                  width: effectiveTo ? '100%' : '50%',
                }}
              />
            </div>
            <div className="mt-2 flex justify-between text-xs text-muted-foreground">
              <span>{format(effectiveFrom, "PP")}</span>
              {effectiveTo && <span>{format(effectiveTo, "PP")}</span>}
              {!effectiveTo && <span>Ongoing</span>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}