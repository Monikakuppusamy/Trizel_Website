'use client';

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchWithCsrf } from '~/lib/csrf';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Textarea } from '@kit/ui/textarea';
import { Checkbox } from '@kit/ui/checkbox';
import { toast } from '@kit/ui/sonner';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Database } from '~/lib/database.types';

type PricingLimitDefinition = Database['public']['Tables']['pricing_limit_definitions']['Row'];

const LimitDefinitionSchema = z.object({
  limit_key: z.string()
    .min(1, 'Limit key is required')
    .regex(/^[a-z_]+$/, 'Only lowercase letters and underscores allowed'),
  display_name: z.string().min(1, 'Display name is required'),
  description: z.string().optional(),
  unit_name: z.string().min(1, 'Unit name is required'),
  account_types: z.array(z.string()).min(1, 'Select at least one account type'),
  icon_name: z.string().optional(),
  sort_order: z.number().min(0),
});

type LimitDefinitionFormData = z.infer<typeof LimitDefinitionSchema>;

interface CreateLimitDefinitionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  limitToEdit?: PricingLimitDefinition;
}

export function CreateLimitDefinitionDialog({ 
  isOpen, 
  onClose, 
  limitToEdit 
}: CreateLimitDefinitionDialogProps) {
  const queryClient = useQueryClient();
  const isEditing = !!limitToEdit;

  const form = useForm<LimitDefinitionFormData>({
    resolver: zodResolver(LimitDefinitionSchema),
    defaultValues: {
      limit_key: '',
      display_name: '',
      description: '',
      unit_name: '',
      account_types: [],
      icon_name: '',
      sort_order: 999,
    },
  });

  // Reset form when limitToEdit changes
  useEffect(() => {
    if (limitToEdit) {
      form.reset({
        limit_key: limitToEdit.limit_key || '',
        display_name: limitToEdit.display_name || '',
        description: limitToEdit.description || '',
        unit_name: limitToEdit.unit_name || '',
        account_types: limitToEdit.account_types || [],
        icon_name: limitToEdit.icon_name || '',
        sort_order: limitToEdit.sort_order || 999,
      });
    } else {
      form.reset({
        limit_key: '',
        display_name: '',
        description: '',
        unit_name: '',
        account_types: [],
        icon_name: '',
        sort_order: 999,
      });
    }
  }, [limitToEdit, form]);

  const mutation = useMutation({
    mutationFn: async (data: LimitDefinitionFormData) => {
      const url = isEditing 
        ? `/api/admin/pricing-limits/${limitToEdit.id}`
        : '/api/admin/pricing-limits';
      
      const response = await fetchWithCsrf(url, {
        method: isEditing ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to save limit definition');
      }
      
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pricing-limit-definitions'] });
      toast.success(isEditing ? 'Limit definition updated' : 'Limit definition created');
      form.reset();
      onClose();
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const onSubmit = (data: LimitDefinitionFormData) => {
    mutation.mutate(data);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? 'Edit Limit Definition' : 'Create Limit Definition'}
          </DialogTitle>
          <DialogDescription>
            Define a new type of limit that can be used in pricing tiers
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="limit_key"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Limit Key</FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="e.g., shipments, rfqs_sent"
                      disabled={isEditing}
                    />
                  </FormControl>
                  <FormDescription>
                    Unique identifier (lowercase, underscores only)
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="display_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Display Name</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="e.g., Monthly Shipments" />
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
                      {...field} 
                      placeholder="Brief description of what this limit controls"
                      rows={2}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="unit_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Unit Name</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder="e.g., shipments, RFQs" />
                  </FormControl>
                  <FormDescription>
                    Plural form shown next to the number
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="account_types"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Applies To</FormLabel>
                  <div className="space-y-2">
                    {['lsp', 'shipper'].map((type) => (
                      <label
                        key={type}
                        className="flex items-center space-x-2 cursor-pointer"
                      >
                        <Checkbox
                          checked={field.value.includes(type)}
                          onCheckedChange={(checked) => {
                            const updated = checked
                              ? [...field.value, type]
                              : field.value.filter((t) => t !== type);
                            field.onChange(updated);
                          }}
                        />
                        <span className="text-sm capitalize">{type} Accounts</span>
                      </label>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="sort_order"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Sort Order</FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      type="number"
                      onChange={(e) => field.onChange(parseInt(e.target.value) || 0)}
                    />
                  </FormControl>
                  <FormDescription>
                    Lower numbers appear first
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending
                  ? 'Saving...'
                  : isEditing
                  ? 'Update'
                  : 'Create'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}