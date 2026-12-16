'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { CalendarIcon, Plus } from 'lucide-react';

import { Button } from '@kit/ui/button';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { Calendar } from '@kit/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';

// Define the form schema
const CreateSpotRateSchema = z.object({
  customer_account_id: z.string().uuid('Please select a customer'),
  spot_reference: z.string().min(1, 'Spot reference is required'),
  charge_amount: z.number().min(0, 'Amount must be positive'),
  effective_from: z.date({
    required_error: 'Effective from date is required',
  }),
  effective_to: z.date({
    required_error: 'Effective to date is required',
  }),
  spot_notes: z.string().optional(),
}).refine((data) => data.effective_to > data.effective_from, {
  message: 'Effective to date must be after effective from date',
  path: ['effective_to'],
});

type CreateSpotRateFormData = z.infer<typeof CreateSpotRateSchema>;

interface CreateSpotRateDialogProps {
  lanePairId: string;
  chargeId: string;
  currentAmount: number;
  customers: Array<{
    id: string;
    name: string;
    account_type: string;
  }>;
  onSuccess: (spotRate: CreateSpotRateFormData) => void;
  trigger?: React.ReactNode;
}

export function CreateSpotRateDialog({
  lanePairId,
  chargeId,
  currentAmount,
  customers,
  onSuccess,
  trigger,
}: CreateSpotRateDialogProps) {
  const [open, setOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const form = useForm<CreateSpotRateFormData>({
    resolver: zodResolver(CreateSpotRateSchema),
    defaultValues: {
      charge_amount: currentAmount,
      effective_from: new Date(),
      effective_to: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days from now
      spot_notes: '',
    },
  });

  const handleSubmit = async (data: CreateSpotRateFormData) => {
    try {
      setIsSubmitting(true);
      
      // Call the server action to create the spot rate
      const { createSpotRate } = await import('../_lib/server/rate-card-actions');
      
      await createSpotRate(lanePairId, chargeId, {
        customer_account_id: data.customer_account_id,
        spot_reference: data.spot_reference,
        charge_amount: data.charge_amount,
        effective_from: data.effective_from,
        effective_to: data.effective_to,
        spot_notes: data.spot_notes,
      });
      
      onSuccess(data);
      toast.success('Spot rate created successfully');
      setOpen(false);
      form.reset();
    } catch (error) {
      toast.error('Failed to create spot rate');
      console.error('Error creating spot rate:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Filter customers to show only customer accounts
  const customerAccounts = customers.filter(c => c.account_type === 'shipper');

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="outline" size="sm">
            <Plus className="mr-2 h-4 w-4" />
            Create Spot Rate
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Create Spot Rate</DialogTitle>
          <DialogDescription>
            Create a customer-specific temporary rate that will override the regular rate during the specified period.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="customer_account_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Customer</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a customer" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {customerAccounts.map((customer) => (
                        <SelectItem key={customer.id} value={customer.id}>
                          {customer.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormDescription>
                    This rate will only apply to the selected customer
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="spot_reference"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Spot Reference</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., SPOT-2025-001 or customer quote number"
                      {...field}
                    />
                  </FormControl>
                  <FormDescription>
                    Reference number for this spot rate (quote number, contract reference, etc.)
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="charge_amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Spot Rate Amount</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      placeholder="0.00"
                      {...field}
                      onChange={(e) => field.onChange(parseFloat(e.target.value))}
                    />
                  </FormControl>
                  <FormDescription>
                    Current regular rate: {currentAmount}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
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
                              "w-full pl-3 text-left font-normal",
                              !field.value && "text-muted-foreground"
                            )}
                          >
                            {field.value ? (
                              format(field.value, "PPP")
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
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) =>
                            date < new Date(new Date().setHours(0, 0, 0, 0))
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
                    <FormLabel>Effective To</FormLabel>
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
                            {field.value ? (
                              format(field.value, "PPP")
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
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={(date) =>
                            date <= form.getValues('effective_from')
                          }
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="spot_notes"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes (Optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Additional notes about this spot rate..."
                      className="resize-none"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? 'Creating...' : 'Create Spot Rate'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}