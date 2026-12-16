'use client';

import { useTransition } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { Input } from '@kit/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { toast } from '@kit/ui/sonner';
import { updateCarrierAction } from '../_lib/carriers-actions';

const EditCarrierSchema = z.object({
  id: z.string().uuid(),
  carrier_code: z.string().min(2, 'Carrier code is required'),
  carrier_name: z.string().min(2, 'Carrier name is required'),
  description: z.string().optional(),
});

type EditCarrierData = z.infer<typeof EditCarrierSchema>;

interface EditCarrierDialogProps {
  carrier: {
    id: string;
    carrier_code: string;
    carrier_name: string;
    description?: string;
  };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditCarrierDialog({ carrier, open, onOpenChange }: EditCarrierDialogProps) {
  const [pending, startTransition] = useTransition();

  const form = useForm<EditCarrierData>({
    resolver: zodResolver(EditCarrierSchema),
    defaultValues: {
      id: carrier.id,
      carrier_code: carrier.carrier_code,
      carrier_name: carrier.carrier_name,
      description: carrier.description || '',
    },
  });

  const onSubmit = (data: EditCarrierData) => {
    startTransition(async () => {
      try {
        await updateCarrierAction(data);
        toast.success('Carrier updated');
        onOpenChange(false);
      } catch (err) {
        toast.error((err as Error).message || 'Failed to update carrier');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Carrier</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="carrier_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Carrier Code *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., MAEU"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="carrier_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Carrier Name *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., Maersk Line"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., Global container shipping company"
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
                {pending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
} 