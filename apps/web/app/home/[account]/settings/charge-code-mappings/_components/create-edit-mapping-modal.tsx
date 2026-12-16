
'use client';

import { useEffect, useMemo, useCallback } from 'react';
import { useForm } from 'react-hook-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';

import { fetchWithCsrf } from '~/lib/csrf';

const MappingSchema = z.object({
  vendor_charge_code: z.string().min(1, 'Vendor charge code is required'),
  trizel_charge_code_id: z.string().uuid('Trizel charge code is required'),
});

interface ChargeCodeMapping {
  id: string;
  vendor_charge_code: string;
  trizel_charge_code: {
    id: string;
    charge_code: string;
    description: string;
  };
}

interface CreateEditMappingModalProps {
  isOpen: boolean;
  setIsOpen: (isOpen: boolean) => void;
  mapping: ChargeCodeMapping | null;
  accountId: string;
}

export function CreateEditMappingModal({
  isOpen,
  setIsOpen,
  mapping,
  accountId,
}: CreateEditMappingModalProps) {
  const queryClient = useQueryClient();
  const isEditing = !!mapping;

  const form = useForm<z.infer<typeof MappingSchema>>({
    resolver: zodResolver(MappingSchema),
    defaultValues: {
      vendor_charge_code: mapping?.vendor_charge_code || '',
      trizel_charge_code_id: mapping?.trizel_charge_code?.id || '',
    },
  });

  useEffect(() => {
    if (mapping) {
      form.reset({
        vendor_charge_code: mapping.vendor_charge_code,
        trizel_charge_code_id: mapping.trizel_charge_code.id,
      });
    } else {
      form.reset({
        vendor_charge_code: '',
        trizel_charge_code_id: '',
      });
    }
  }, [mapping, form]);

  const { data: trizelChargeCodes, isLoading: isLoadingTrizelChargeCodes } = useQuery({
    queryKey: ['trizel-charge-codes'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/charge-codes');
      if (!response.ok) {
        throw new Error('Failed to fetch Trizel charge codes');
      }
      return response.json();
    },
  });

  const createMappingMutation = useMutation({
    mutationFn: async (values: z.infer<typeof MappingSchema>) => {
      const response = await fetchWithCsrf('/api/vendor/charge-code-mappings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...values, account_id: accountId }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to create mapping');
      }
      return response.json();
    },
    onSuccess: () => {
      toast.success('Charge code mapping created successfully.');
      queryClient.invalidateQueries({ queryKey: ['charge-code-mappings', accountId] });
      setIsOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to create mapping.');
    },
  });

  const updateMappingMutation = useMutation({
    mutationFn: async (values: z.infer<typeof MappingSchema>) => {
      const response = await fetchWithCsrf(`/api/vendor/charge-code-mappings?mapping_id=${mapping?.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(values),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Failed to update mapping');
      }
      return response.json();
    },
    onSuccess: () => {
      toast.success('Charge code mapping updated successfully.');
      queryClient.invalidateQueries({ queryKey: ['charge-code-mappings', accountId] });
      setIsOpen(false);
    },
    onError: (error: any) => {
      toast.error(error.message || 'Failed to update mapping.');
    },
  });

  const onSubmit = useCallback(
    (values: z.infer<typeof MappingSchema>) => {
      if (isEditing) {
        updateMappingMutation.mutate(values);
      } else {
        createMappingMutation.mutate(values);
      }
    },
    [isEditing, createMappingMutation, updateMappingMutation]
  );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogContent className="sm:max-w-lg overflow-hidden">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Mapping' : 'Add New Mapping'}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 overflow-hidden">
            <FormField
              control={form.control}
              name="vendor_charge_code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Vendor Charge Code</FormLabel>
                  <FormControl>
                    <Input {...field} disabled={isEditing} className="w-full" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="trizel_charge_code_id"
              render={({ field }) => (
                <FormItem className="overflow-hidden">
                  <FormLabel>Trizel Charge Code</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger className="w-full overflow-hidden">
                        <SelectValue placeholder="Select a Trizel charge code" className="truncate" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent position="popper" className="w-[var(--radix-select-trigger-width)] max-h-80">
                      {isLoadingTrizelChargeCodes ? (
                        <SelectItem value="" disabled>Loading...</SelectItem>
                      ) : (
                        trizelChargeCodes?.map((code: { id: string; charge_code: string; description: string }) => (
                          <SelectItem key={code.id} value={code.id} className="whitespace-normal py-2">
                            <span className="font-medium">{code.charge_code}</span>
                            <span className="text-muted-foreground"> - {code.description}</span>
                          </SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />
            <Button type="submit" disabled={createMappingMutation.isPending || updateMappingMutation.isPending}>
              {isEditing ? 'Update Mapping' : 'Add Mapping'}
            </Button>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
