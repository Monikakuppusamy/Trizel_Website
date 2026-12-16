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
  CreateCurrencySchema,
  type CreateCurrencyInput,
} from '../_lib/schema/currency-actions.schema';
import { createCurrencyAction } from '../_lib/server/currency-actions';

interface AddCurrencyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AddCurrencyDialog({
  open,
  onOpenChange,
}: AddCurrencyDialogProps) {
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateCurrencyInput>({
    resolver: zodResolver(CreateCurrencySchema),
    defaultValues: {
      currency_code: '',
      description: '',
    },
  });

  const onSubmit = (data: CreateCurrencyInput) => {
    startTransition(async () => {
      const result = await createCurrencyAction(data);

      if (result.success) {
        toast.success(`${data.currency_code} added`);
        form.reset();
        onOpenChange(false);
      } else {
        toast.error(result.error || 'Failed to add currency');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Currency</DialogTitle>
          <DialogDescription>
            Add a new currency with its ISO 4217 code.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="currency_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Currency Code</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., NZD"
                      {...field}
                      className="uppercase"
                      maxLength={3}
                      data-test="create-currency-code-input"
                    />
                  </FormControl>
                  <FormDescription>ISO 4217 3-letter code</FormDescription>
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
                      placeholder="e.g., New Zealand Dollar"
                      {...field}
                      data-test="create-currency-description-input"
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
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                data-test="submit-create-currency"
              >
                {isPending ? 'Adding...' : 'Add Currency'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
