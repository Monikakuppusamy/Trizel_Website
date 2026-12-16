'use client';

import { useState, useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { format } from 'date-fns';
import { CalendarIcon, Plus } from 'lucide-react';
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
  DialogTrigger,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';

import { createAccountExchangeRateAction } from '../_lib/server/exchange-rate-actions';
import {
  CreateAccountExchangeRateSchema,
  type CreateAccountExchangeRateInput,
} from '../_lib/schema/exchange-rate-schemas';

const CURRENCIES = [
  'USD', 'AUD', 'CNY', 'EUR', 'GBP', 'NZD', 'JPY', 'SGD', 'HKD',
  'INR', 'THB', 'KRW', 'TWD', 'MYR', 'IDR', 'PHP', 'VND', 'ZAR',
  'PLN', 'BRL', 'CAD',
];

interface CreateExchangeRateDialogProps {
  marketRates: Record<string, number>;
}

export function CreateExchangeRateDialog({
  marketRates,
}: CreateExchangeRateDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateAccountExchangeRateInput>({
    resolver: zodResolver(CreateAccountExchangeRateSchema),
    defaultValues: {
      from_currency: '',
      to_currency: '',
      rate: 0,
      effective_from: format(new Date(), 'yyyy-MM-dd'),
      effective_to: null,
    },
  });

  const fromCurrency = form.watch('from_currency');
  const toCurrency = form.watch('to_currency');
  const currentRate = form.watch('rate');

  // Calculate market rate for selected pair
  const marketRate = getMarketRate(fromCurrency, toCurrency, marketRates);
  const deviation = marketRate && marketRate > 0 && currentRate > 0
    ? ((currentRate - marketRate) / marketRate) * 100
    : null;

  const onSubmit = (data: CreateAccountExchangeRateInput) => {
    if (data.from_currency === data.to_currency) {
      toast.error('From and To currencies must be different');
      return;
    }

    startTransition(async () => {
      try {
        const result = await createAccountExchangeRateAction(data);

        if (result.success) {
          toast.success('Exchange rate created successfully');
          setOpen(false);
          form.reset();
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to create exchange rate'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Add Exchange Rate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Exchange Rate</DialogTitle>
          <DialogDescription>
            Configure a custom exchange rate for your organization. This rate
            will take precedence over market rates during rate card upload.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="from_currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>From Currency</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="to_currency"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>To Currency</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {CURRENCIES.map((c) => (
                          <SelectItem key={c} value={c}>
                            {c}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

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
                    {fromCurrency && toCurrency ? (
                      <>
                        1 {fromCurrency} = {currentRate || '?'} {toCurrency}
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
                      </>
                    ) : (
                      'Select currencies to see market rate'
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
                    Leave empty if the rate has no end date
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Creating...' : 'Create Exchange Rate'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Calculate the market cross-rate for a given currency pair from USD-based rates.
 */
function getMarketRate(
  from: string,
  to: string,
  usdRates: Record<string, number>,
): number | null {
  if (!from || !to || from === to) return null;

  if (from === 'USD') {
    return usdRates[to] ?? null;
  }

  if (to === 'USD') {
    const fromRate = usdRates[from];
    return fromRate ? 1 / fromRate : null;
  }

  const fromRate = usdRates[from];
  const toRate = usdRates[to];

  if (!fromRate || !toRate) return null;

  return toRate / fromRate;
}
