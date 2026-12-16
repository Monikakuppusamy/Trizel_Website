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

import { updateAccountTaxRateAction } from '../_lib/tax-rate-actions';
import {
  UpdateAccountTaxRateSchema,
  type UpdateAccountTaxRateInput,
} from '../_lib/schema/tax-rate-schemas';

interface TaxType {
  id: string;
  code: string;
  name: string;
  default_rate: number | null;
  jurisdiction: {
    id: string;
    code: string;
    name: string;
  } | null;
}

interface AccountTaxRate {
  id: string;
  account_id: string;
  tax_type_id: string;
  rate: number;
  effective_from: string | null;
  effective_to: string | null;
  tax_type: TaxType | null;
}

interface EditTaxRateDialogProps {
  taxRate: AccountTaxRate;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditTaxRateDialog({
  taxRate,
  open,
  onOpenChange,
}: EditTaxRateDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<UpdateAccountTaxRateInput>({
    resolver: zodResolver(UpdateAccountTaxRateSchema),
    defaultValues: {
      id: taxRate.id,
      rate: taxRate.rate,
      effective_from: taxRate.effective_from
        ? taxRate.effective_from.split('T')[0]
        : format(new Date(), 'yyyy-MM-dd'),
      effective_to: taxRate.effective_to
        ? taxRate.effective_to.split('T')[0]
        : null,
    },
  });

  const onSubmit = (data: UpdateAccountTaxRateInput) => {
    startTransition(async () => {
      try {
        const result = await updateAccountTaxRateAction(data);

        if (result.success) {
          toast.success('Tax rate updated successfully');
          onOpenChange(false);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to update tax rate'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Tax Rate</DialogTitle>
          <DialogDescription>
            Update the tax rate for{' '}
            <span className="font-medium">
              {taxRate.tax_type?.name || 'this tax type'}
            </span>
            {taxRate.tax_type?.jurisdiction && (
              <span className="text-muted-foreground">
                {' '}
                ({taxRate.tax_type.jurisdiction.name})
              </span>
            )}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="rate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Rate (%)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      placeholder="e.g., 18"
                      {...field}
                      onChange={(e) =>
                        field.onChange(parseFloat(e.target.value) || 0)
                      }
                    />
                  </FormControl>
                  {taxRate.tax_type && (
                    <FormDescription>
                      Default rate for {taxRate.tax_type.name}:{' '}
                      {taxRate.tax_type.default_rate}%
                    </FormDescription>
                  )}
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
