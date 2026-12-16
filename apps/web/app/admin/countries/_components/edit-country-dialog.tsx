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

import {
  CreateCountrySchema,
  type CreateCountryInput,
} from '../_lib/schema/country-actions.schema';
import { updateCountryAction } from '../_lib/server/country-actions';
import type { Country } from '../_lib/server/country-actions';

interface EditCountryDialogProps {
  country: Country;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditCountryDialog({
  country,
  open,
  onOpenChange,
}: EditCountryDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateCountryInput>({
    resolver: zodResolver(CreateCountrySchema),
    defaultValues: {
      country_code: country.country_code,
      country_name: country.country_name,
    },
  });

  const onSubmit = (data: CreateCountryInput) => {
    startTransition(async () => {
      const result = await updateCountryAction({
        id: country.id,
        country_code: data.country_code,
        country_name: data.country_name,
      });

      if (result.success) {
        toast.success('Country updated successfully');
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Failed to update country');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Country</DialogTitle>
          <DialogDescription>
            Update the country code or name.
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
                      data-test="edit-country-code-input"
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
                      data-test="edit-country-name-input"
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
                data-test="edit-country-cancel-button"
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} data-test="edit-country-submit-button">
                {isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
