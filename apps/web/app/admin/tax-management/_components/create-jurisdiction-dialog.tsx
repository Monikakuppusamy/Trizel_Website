'use client';

import { useState, useTransition } from 'react';

import { zodResolver } from '@hookform/resolvers/zod';
import { Plus } from 'lucide-react';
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
import { Input } from '@kit/ui/input';

import { createJurisdictionAction } from '../_lib/tax-actions';
import {
  CreateJurisdictionSchema,
  type CreateJurisdictionInput,
} from '../_lib/schema/tax-schemas';

export function CreateJurisdictionDialog() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const form = useForm<CreateJurisdictionInput>({
    resolver: zodResolver(CreateJurisdictionSchema),
    defaultValues: {
      code: '',
      name: '',
    },
  });

  const onSubmit = (data: CreateJurisdictionInput) => {
    startTransition(async () => {
      try {
        const result = await createJurisdictionAction(data);

        if (result.success) {
          toast.success('Jurisdiction created successfully');
          setOpen(false);
          form.reset();
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to create jurisdiction'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Add Jurisdiction
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Tax Jurisdiction</DialogTitle>
          <DialogDescription>
            Add a new country or region for tax configuration.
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
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Creating...' : 'Create Jurisdiction'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
