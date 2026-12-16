'use client';

import { useState, useTransition } from 'react';
import { Plus } from 'lucide-react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@kit/ui/dialog';
import { Input } from '@kit/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { toast } from '@kit/ui/sonner';
import { createCarrierAction } from '../_lib/carriers-actions';

const CreateCarrierSchema = z.object({
  carrier_code: z.string().min(2, 'Carrier code is required'),
  carrier_name: z.string().min(2, 'Carrier name is required'),
  description: z.string().optional(),
});

type CreateCarrierData = z.infer<typeof CreateCarrierSchema>;

export function CreateCarrierDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const form = useForm<CreateCarrierData>({
    resolver: zodResolver(CreateCarrierSchema),
    defaultValues: {
      carrier_code: '',
      carrier_name: '',
      description: '',
    },
  });

  const onSubmit = (data: CreateCarrierData) => {
    startTransition(async () => {
      try {
        await createCarrierAction(data);
        toast.success('Carrier created');
        setOpen(false);
        form.reset();
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to create carrier';
        toast.error(errorMessage);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          Add Carrier
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Carrier</DialogTitle>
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
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? 'Creating...' : 'Create'}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
} 