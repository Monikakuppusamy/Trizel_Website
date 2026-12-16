'use client';
import { fetchWithCsrf } from '~/lib/csrf';

import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '@kit/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';
import { Switch } from '@kit/ui/switch';
import { Trans } from '@kit/ui/trans';
import { toast } from '@kit/ui/sonner';
import { Checkbox } from '@kit/ui/checkbox';

const MappingSchema = z.object({
  transport_mode_id: z.string().uuid('Please select a transport mode'),
  container_type: z.string().min(1, 'Container type is required'),
  container_sizes: z.array(z.string().uuid()).optional(),
  requires_size_selection: z.boolean(),
  display_order: z.number().int().optional(),
});

type MappingFormValues = z.infer<typeof MappingSchema>;

interface TransportMode {
  id: string;
  mode: string;
  display_name: string;
}

interface ContainerSize {
  id: string;
  size_code: string;
  display_name: string;
}

interface Mapping {
  id: string;
  transport_mode_id: string;
  container_type: string;
  container_sizes: string[];
  requires_size_selection: boolean;
  display_order: number;
  transport_mode: TransportMode;
}

interface CreateEditMappingModalProps {
  isOpen: boolean;
  onClose: () => void;
  mapping: Mapping | null;
  transportModes: TransportMode[];
  containerSizes: ContainerSize[];
}

export function CreateEditMappingModal({
  isOpen,
  onClose,
  mapping,
  transportModes,
  containerSizes,
}: CreateEditMappingModalProps) {
  const queryClient = useQueryClient();
  const isEditing = !!mapping;

  const form = useForm<MappingFormValues>({
    resolver: zodResolver(MappingSchema),
    defaultValues: {
      transport_mode_id: mapping?.transport_mode_id || '',
      container_type: mapping?.container_type || '',
      container_sizes: mapping?.container_sizes || [],
      requires_size_selection: mapping?.requires_size_selection ?? true,
      display_order: mapping?.display_order || 0,
    },
  });

  const createMutation = useMutation({
    mutationFn: async (values: MappingFormValues) => {
      const response = await fetchWithCsrf('/api/admin/transport-mode-mappings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to create mapping');
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast.success('Mapping created successfully');
      queryClient.invalidateQueries({ queryKey: ['transport-mode-mappings'] });
      onClose();
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (values: MappingFormValues) => {
      const response = await fetchWithCsrf(`/api/admin/transport-mode-mappings?id=${mapping?.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to update mapping');
      }
      
      return response.json();
    },
    onSuccess: () => {
      toast.success('Mapping updated successfully');
      queryClient.invalidateQueries({ queryKey: ['transport-mode-mappings'] });
      onClose();
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const onSubmit = (values: MappingFormValues) => {
    if (isEditing) {
      updateMutation.mutate(values);
    } else {
      createMutation.mutate(values);
    }
  };

  const watchRequiresSize = form.watch('requires_size_selection');

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing ? (
              <Trans i18nKey="admin:transportModeMappings.editMapping" />
            ) : (
              <Trans i18nKey="admin:transportModeMappings.createMapping" />
            )}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
            <FormField
              control={form.control}
              name="transport_mode_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    <Trans i18nKey="admin:transportModeMappings.transportMode" />
                  </FormLabel>
                  <Select 
                    onValueChange={field.onChange} 
                    defaultValue={field.value}
                    disabled={isEditing}
                  >
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a transport mode" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {transportModes.map((mode) => (
                        <SelectItem key={mode.id} value={mode.id}>
                          {mode.display_name}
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
              name="container_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    <Trans i18nKey="admin:transportModeMappings.containerType" />
                  </FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      placeholder="e.g., FCL, LCL, Air Cargo"
                      disabled={isEditing}
                    />
                  </FormControl>
                  <FormDescription>
                    <Trans i18nKey="admin:transportModeMappings.containerTypeDescription" />
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="requires_size_selection"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">
                      <Trans i18nKey="admin:transportModeMappings.requiresSize" />
                    </FormLabel>
                    <FormDescription>
                      <Trans i18nKey="admin:transportModeMappings.requiresSizeDescription" />
                    </FormDescription>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  </FormControl>
                </FormItem>
              )}
            />

            {watchRequiresSize && (
              <FormField
                control={form.control}
                name="container_sizes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      <Trans i18nKey="admin:transportModeMappings.availableSizes" />
                    </FormLabel>
                    <FormDescription>
                      <Trans i18nKey="admin:transportModeMappings.availableSizesDescription" />
                    </FormDescription>
                    <div className="space-y-2 mt-2">
                      {containerSizes.map((size) => (
                        <div key={size.id} className="flex items-center space-x-2">
                          <Checkbox
                            id={size.id}
                            checked={field.value?.includes(size.id)}
                            onCheckedChange={(checked) => {
                              const newValue = checked
                                ? [...(field.value || []), size.id]
                                : (field.value || []).filter((id) => id !== size.id);
                              field.onChange(newValue);
                            }}
                          />
                          <label
                            htmlFor={size.id}
                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                          >
                            {size.size_code} - {size.display_name}
                          </label>
                        </div>
                      ))}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="display_order"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    <Trans i18nKey="admin:transportModeMappings.displayOrder" />
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      {...field}
                      onChange={(e) => field.onChange(parseInt(e.target.value) || 0)}
                    />
                  </FormControl>
                  <FormDescription>
                    <Trans i18nKey="admin:transportModeMappings.displayOrderDescription" />
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={onClose}>
                <Trans i18nKey="common:cancel" />
              </Button>
              <Button
                type="submit"
                disabled={createMutation.isPending || updateMutation.isPending}
              >
                {isEditing ? (
                  <Trans i18nKey="common:update" />
                ) : (
                  <Trans i18nKey="common:create" />
                )}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}