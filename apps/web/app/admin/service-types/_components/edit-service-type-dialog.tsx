'use client';

import { useEffect, useTransition } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Textarea } from '@kit/ui/textarea';
import { toast } from '@kit/ui/sonner';

import { updateServiceTypeAction } from '../_lib/service-types-actions';
import { UpdateServiceTypeSchema } from '../_lib/schema/service-types-actions.schema';

type UpdateServiceTypeData = z.infer<typeof UpdateServiceTypeSchema>;

interface ServiceType {
  id: string;
  service_type: string;
  description: string | null;
}

interface EditServiceTypeDialogProps {
  serviceType: ServiceType;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditServiceTypeDialog({
  serviceType,
  open,
  onOpenChange,
}: EditServiceTypeDialogProps) {
  const [pending, startTransition] = useTransition();

  const form = useForm<UpdateServiceTypeData>({
    resolver: zodResolver(UpdateServiceTypeSchema),
    defaultValues: {
      id: serviceType.id,
      service_type: serviceType.service_type,
      description: serviceType.description || '',
    },
  });

  // Update form when serviceType changes
  useEffect(() => {
    form.reset({
      id: serviceType.id,
      service_type: serviceType.service_type,
      description: serviceType.description || '',
    });
  }, [serviceType, form]);

  const onSubmit = (data: UpdateServiceTypeData) => {
    startTransition(async () => {
      await toast.promise(updateServiceTypeAction(data), {
        loading: 'Updating service type...',
        success: 'Service type updated successfully',
        error: 'Failed to update service type',
      });
      
      onOpenChange(false);
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Service Type</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="service_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Service Type Name *</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., Ocean Freight, Air Freight"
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
                    <Textarea
                      placeholder="Optional description of the service type"
                      rows={3}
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