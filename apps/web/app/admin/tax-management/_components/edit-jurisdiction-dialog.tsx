'use client';

import { useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { toast } from '@kit/ui/sonner';

import { Button } from '@kit/ui/button';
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

import { updateJurisdictionAction } from '../_lib/tax-actions';
import {
  UpdateJurisdictionSchema,
  type UpdateJurisdictionInput,
} from '../_lib/schema/tax-schemas';

interface Jurisdiction {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface EditJurisdictionDialogProps {
  jurisdiction: Jurisdiction;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditJurisdictionDialog({
  jurisdiction,
  open,
  onOpenChange,
}: EditJurisdictionDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<UpdateJurisdictionInput>({
    resolver: zodResolver(UpdateJurisdictionSchema),
    defaultValues: {
      id: jurisdiction.id,
      code: jurisdiction.code,
      name: jurisdiction.name,
    },
  });

  const onSubmit = (data: UpdateJurisdictionInput) => {
    startTransition(async () => {
      try {
        const result = await updateJurisdictionAction(data);

        if (result.success) {
          toast.success('Jurisdiction updated successfully');
          onOpenChange(false);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to update jurisdiction'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Tax Jurisdiction</DialogTitle>
          <DialogDescription>
            Update the jurisdiction details.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Code</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., IN, US, GB"
                      {...field}
                      className="uppercase"
                      maxLength={10}
                    />
                  </FormControl>
                  <FormDescription>
                    ISO country code or custom identifier (max 10 characters)
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g., India, United States" {...field} />
                  </FormControl>
                  <FormDescription>
                    Full name of the country or region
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
