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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Textarea } from '@kit/ui/textarea';

import { createTaxTypeAction } from '../_lib/tax-actions';
import {
  CreateTaxTypeSchema,
  type CreateTaxTypeInput,
} from '../_lib/schema/tax-schemas';

interface Jurisdiction {
  id: string;
  code: string;
  name: string;
  is_active: boolean;
}

interface CreateTaxTypeDialogProps {
  jurisdictions: Jurisdiction[];
}

export function CreateTaxTypeDialog({
  jurisdictions,
}: CreateTaxTypeDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const activeJurisdictions = jurisdictions.filter((j) => j.is_active);

  const form = useForm<CreateTaxTypeInput>({
    resolver: zodResolver(CreateTaxTypeSchema),
    defaultValues: {
      jurisdiction_id: '',
      code: '',
      name: '',
      description: '',
      default_rate: 0,
    },
  });

  const onSubmit = (data: CreateTaxTypeInput) => {
    startTransition(async () => {
      try {
        const result = await createTaxTypeAction(data);

        if (result.success) {
          toast.success('Tax type created successfully');
          setOpen(false);
          form.reset();
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to create tax type'
        );
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          Add Tax Type
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Tax Type</DialogTitle>
          <DialogDescription>
            Add a new tax type (e.g., GST, VAT, CGST) for a jurisdiction.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="jurisdiction_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Jurisdiction</FormLabel>
                  <Select
                    onValueChange={field.onChange}
                    defaultValue={field.value}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a jurisdiction" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {activeJurisdictions.map((j) => (
                        <SelectItem key={j.id} value={j.id}>
                          {j.code} - {j.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Code</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="e.g., GST, VAT, CGST"
                      {...field}
                      className="uppercase"
                      maxLength={20}
                    />
                  </FormControl>
                  <FormDescription>
                    Tax type code (max 20 characters)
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
                    <Input
                      placeholder="e.g., Goods and Services Tax"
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
                  <FormLabel>Description (Optional)</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Brief description of the tax type..."
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="default_rate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Default Rate (%)</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max="100"
                      placeholder="e.g., 18"
                      {...field}
                      onChange={(e) =>
                        field.onChange(parseFloat(e.target.value) || 0)
                      }
                    />
                  </FormControl>
                  <FormDescription>
                    Default tax rate percentage (0-100)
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
                {isPending ? 'Creating...' : 'Create Tax Type'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
