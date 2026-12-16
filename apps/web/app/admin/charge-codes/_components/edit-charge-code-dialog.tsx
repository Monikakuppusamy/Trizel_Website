'use client';

import { useEffect, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';

import { updateChargeCodeAction } from '../_lib/charge-codes-actions';
import { UpdateChargeCodeSchema } from '../_lib/schema/charge-codes-actions.schema';

type UpdateChargeCodeData = z.infer<typeof UpdateChargeCodeSchema>;

interface ChargeCode {
  id: string;
  charge_code: number;
  charge_name: string;
  description: string;
  segment: string;
  category: string;
}

interface EditChargeCodeDialogProps {
  chargeCode: ChargeCode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditChargeCodeDialog({
  chargeCode,
  open,
  onOpenChange,
}: EditChargeCodeDialogProps) {
  const [pending, startTransition] = useTransition();

  const form = useForm<UpdateChargeCodeData>({
    resolver: zodResolver(UpdateChargeCodeSchema),
    defaultValues: {
      id: chargeCode.id,
      charge_code: chargeCode.charge_code,
      charge_name: chargeCode.charge_name,
      description: chargeCode.description,
      segment: chargeCode.segment,
      category: chargeCode.category,
    },
  });

  // Update form when chargeCode changes
  useEffect(() => {
    form.reset({
      id: chargeCode.id,
      charge_code: chargeCode.charge_code,
      charge_name: chargeCode.charge_name,
      description: chargeCode.description,
      segment: chargeCode.segment,
      category: chargeCode.category,
    });
  }, [chargeCode, form]);

  const onSubmit = (data: UpdateChargeCodeData) => {
    startTransition(async () => {
      await toast.promise(updateChargeCodeAction(data), {
        loading: 'Updating charge code...',
        success: 'Charge code updated successfully',
        error: 'Failed to update charge code',
      });
      
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Charge Code</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="charge_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Charge Code *</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      placeholder="e.g., 1001"
                      {...field}
                      onChange={(e) => field.onChange(parseInt(e.target.value) || 0)}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="charge_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Charge Name *</FormLabel>
                  <FormControl>
                    <Input
                      id="charge_name"
                      {...field}
                      disabled={pending}
                    />
                  </FormControl>
                  {form.formState.errors.charge_name && <FormMessage />}
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., Ocean freight charge"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="segment"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Segment *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., Ocean"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Category *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., Freight"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="flex justify-end space-x-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? 'Updating...' : 'Update'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
} 