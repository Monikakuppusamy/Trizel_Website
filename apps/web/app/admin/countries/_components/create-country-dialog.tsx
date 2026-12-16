'use client';

import { useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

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
import { toast } from '@kit/ui/sonner';

import { createCountryAction } from '../_lib/server/country-actions';
import {
  CreateCountrySchema,
  type CreateCountryInput,
} from '../_lib/schema/country-actions.schema';

interface CreateCountryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CreateCountryDialog({
  open,
  onOpenChange,
}: CreateCountryDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateCountryInput>({
    resolver: zodResolver(CreateCountrySchema),
    defaultValues: {
      country_code: '',
      country_name: '',
    },
  });

  const onSubmit = (data: CreateCountryInput) => {
    startTransition(async () => {
      const result = await createCountryAction(data);

      if (result.success) {
        toast.success('Country created successfully');
        form.reset();
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Failed to create country');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Country</DialogTitle>
          <DialogDescription>
            Add a new country with its ISO 3166-1 alpha-3 code.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="country_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Country Code</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., USA, GBR, DEU"
                      {...field}
                      className="uppercase"
                      maxLength={3}
                      data-test="create-country-code-input"
                    />
                  </FormControl>
                  <FormDescription>
                    ISO 3166-1 alpha-3 code (2-3 characters)
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="country_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Country Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., United States"
                      {...field}
                      data-test="create-country-name-input"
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
                onClick={() => onOpenChange(false)}
                disabled={isPending}
                data-test="create-country-cancel-button"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} data-test="create-country-submit-button">
                {isPending ? 'Creating...' : 'Create Country'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
