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

import { createAccountTaxRateAction } from '../_lib/tax-rate-actions';
import {
  CreateAccountTaxRateSchema,
  type CreateAccountTaxRateInput,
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

interface CreateTaxRateDialogProps {
  availableTaxTypes: TaxType[];
}

export function CreateTaxRateDialog({
  availableTaxTypes,
}: CreateTaxRateDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [selectedTaxType, setSelectedTaxType] = useState<TaxType | null>(null);

  const form = useForm<CreateAccountTaxRateInput>({
    resolver: zodResolver(CreateAccountTaxRateSchema),
    defaultValues: {
      tax_type_id: '',
      rate: 0,
      effective_from: format(new Date(), 'yyyy-MM-dd'),
      effective_to: null,
    },
  });

  const handleTaxTypeChange = (taxTypeId: string) => {
    const taxType = availableTaxTypes.find((tt) => tt.id === taxTypeId);
    setSelectedTaxType(taxType || null);

    if (taxType && taxType.default_rate !== null) {
      form.setValue('rate', taxType.default_rate);
    }
  };

  const onSubmit = (data: CreateAccountTaxRateInput) => {
    startTransition(async () => {
      try {
        const result = await createAccountTaxRateAction(data);

        if (result.success) {
          toast.success('Tax rate created successfully');
          setOpen(false);
          form.reset();
          setSelectedTaxType(null);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to create tax rate'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button disabled={availableTaxTypes.length === 0}>
          <Plus className="mr-2 h-4 w-4" />
          Add Tax Rate
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Tax Rate</DialogTitle>
          <DialogDescription>
            Configure a custom tax rate for your organization.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="tax_type_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Tax Type</FormLabel>
                  <Select
                    onValueChange={(value) => {
                      field.onChange(value);
                      handleTaxTypeChange(value);
                    }}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a tax type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {availableTaxTypes.map((tt) => (
                        <SelectItem key={tt.id} value={tt.id}>
                          <span className="font-mono">{tt.code}</span>
                          <span className="text-muted-foreground ml-2">
                            ({tt.jurisdiction?.code || 'Global'}) - {tt.name}
                          </span>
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
                  {selectedTaxType && (
                    <FormDescription>
                      Default rate for {selectedTaxType.name}:{' '}
                      {selectedTaxType.default_rate}%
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
                {isPending ? 'Creating...' : 'Create Tax Rate'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
