'use client';

import { useState, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@kit/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';

import { createChargeCodeAction } from '../_lib/charge-codes-actions';
import { CreateChargeCodeSchema } from '../_lib/schema/charge-codes-actions.schema';

type CreateChargeCodeData = z.infer<typeof CreateChargeCodeSchema>;

export function CreateChargeCodeDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const form = useForm<CreateChargeCodeData>({
    resolver: zodResolver(CreateChargeCodeSchema),
    defaultValues: {
      charge_code: 0,
      charge_name: '',
      description: '',
      segment: '',
      category: '',
    },
  });

  const onSubmit = (data: CreateChargeCodeData) => {
    data.charge_code = Number(data.charge_code);
    startTransition(async () => {
      await toast.promise(createChargeCodeAction(data), {
        loading: 'Creating charge code...',
        success: 'Charge code created successfully',
        error: 'Failed to create charge code',
      });
      
      setOpen(false);
      form.reset();
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="h-4 w-4 mr-2" />
          Add Charge Code
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Charge Code</DialogTitle>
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
                      value={field.value || ''}
                      onChange={e => field.onChange(Number(e.target.value))}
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