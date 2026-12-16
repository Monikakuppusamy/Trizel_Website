'use client';

import { useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { CalendarIcon } from 'lucide-react';
import { useForm } from 'react-hook-form';

import { Button } from '@kit/ui/button';
import { Calendar } from '@kit/ui/calendar';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@kit/ui/popover';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';

import { updateAccountExchangeRateAction } from '../_lib/server/exchange-rate-actions';
import {
  UpdateAccountExchangeRateSchema,
  type UpdateAccountExchangeRateInput,
} from '../_lib/schema/exchange-rate-schemas';

interface AccountExchangeRate {
  id: string;
  from_currency: string;
  to_currency: string;
  rate: number;
  effective_from: string;
  effective_to: string | null;
}

interface EditExchangeRateDialogProps {
  exchangeRate: AccountExchangeRate;
  marketRate: number | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditExchangeRateDialog({
  exchangeRate,
  marketRate,
  open,
  onOpenChange,
}: EditExchangeRateDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<UpdateAccountExchangeRateInput>({
    resolver: zodResolver(UpdateAccountExchangeRateSchema),
    defaultValues: {
      id: exchangeRate.id,
      rate: exchangeRate.rate,
      effective_from: exchangeRate.effective_from.split('T')[0],
      effective_to: exchangeRate.effective_to
        ? exchangeRate.effective_to.split('T')[0]
        : null,
    },
  });

  const currentRate = form.watch('rate');
  const deviation = marketRate && marketRate > 0
    ? ((currentRate - marketRate) / marketRate) * 100
    : null;

  const onSubmit = (data: UpdateAccountExchangeRateInput) => {
    startTransition(async () => {
      try {
        const result = await updateAccountExchangeRateAction(data);

        if (result.success) {
          toast.success('Exchange rate updated successfully');
          onOpenChange(false);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to update exchange rate'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Exchange Rate</DialogTitle>
          <DialogDescription>
            Update the exchange rate for{' '}
            <span className="font-medium">
              {exchangeRate.from_currency} → {exchangeRate.to_currency}
            </span>
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="rate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Rate</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.0000000001"
                      min="0"
                      placeholder="e.g., 0.082"
                      {...field}
                      onChange={(e) =>
                        field.onChange(parseFloat(e.target.value) || 0)
                      }
                    />
                  </FormControl>
                  <FormDescription>
                    1 {exchangeRate.from_currency} = {currentRate || '?'} {exchangeRate.to_currency}
                    {marketRate && marketRate > 0 && (
                      <span className="ml-2">
                        Market: {marketRate.toFixed(6)}
                        {deviation !== null && (
                          <span className={deviation >= 0 ? 'text-green-600' : 'text-red-600'}>
                            {' '}({deviation >= 0 ? '+' : ''}{deviation.toFixed(2)}%)
                          </span>
                        )}
                      </span>
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="effective_from"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Effective From</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn(
                            'w-full pl-3 text-left font-normal',
                            !field.value && 'text-muted-foreground'
                          )}
                        >
                          {field.value ? (
                            format(new Date(field.value), 'PPP')
                          ) : (
                            <span>Pick a date</span>
                          )}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value ? new Date(field.value) : undefined}
                        onSelect={(date) =>
                          field.onChange(
                            date ? format(date, 'yyyy-MM-dd') : ''
                          )
                        }
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="effective_to"
              render={({ field }) => (
                <FormItem className="flex flex-col">
                  <FormLabel>Effective To (Optional)</FormLabel>
                  <Popover>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          className={cn(
                            'w-full pl-3 text-left font-normal',
                            !field.value && 'text-muted-foreground'
                          )}
                        >
                          {field.value ? (
                            format(new Date(field.value), 'PPP')
                          ) : (
                            <span>No end date (ongoing)</span>
                          )}
                          <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="start">
                      <Calendar
                        mode="single"
                        selected={field.value ? new Date(field.value) : undefined}
                        onSelect={(date) =>
                          field.onChange(
                            date ? format(date, 'yyyy-MM-dd') : null
                          )
                        }
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>
                  <FormDescription>
                    Set an end date to expire this rate
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
