'use client';

import { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchWithCsrf } from '~/lib/csrf';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';
import { Loader2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';

const createOverageRuleSchema = z.object({
  resource_type: z.string().min(1, 'Please select a resource type'),
  pricing_tier_id: z.string().optional(),
  from_quantity: z.number().min(0, 'From quantity must be 0 or greater'),
  to_quantity: z.number().optional().nullable(),
  price_per_unit: z.number().min(0, 'Price must be 0 or greater'),
});

type CreateOverageRuleForm = z.infer<typeof createOverageRuleSchema>;

interface CreateOverageRuleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRule?: any;
}

export function CreateOverageRuleDialog({
  open,
  onOpenChange,
  editingRule,
}: CreateOverageRuleDialogProps) {
  const queryClient = useQueryClient();
  const [selectedAccountType, setSelectedAccountType] = useState<'lsp' | 'shipper'>('lsp');

  // Fetch available limit definitions
  const { data: limitDefinitions, isLoading: isLoadingLimits } = useQuery({
    queryKey: ['pricing-limit-definitions'],
    queryFn: async () => {
      const response = await fetchWithCsrf('/api/admin/pricing-limits');
      if (!response.ok) throw new Error('Failed to fetch limit definitions');
      return response.json();
    },
    enabled: open,
  });

  // Fetch pricing tiers for tier-specific rules
  const { data: pricingTiers, isLoading: isLoadingTiers } = useQuery({
    queryKey: ['pricing-tiers', selectedAccountType],
    queryFn: async () => {
      const response = await fetchWithCsrf(`/api/admin/pricing-tiers?type=${selectedAccountType}`);
      if (!response.ok) throw new Error('Failed to fetch pricing tiers');
      return response.json();
    },
    enabled: open,
  });

  const form = useForm<CreateOverageRuleForm>({
    resolver: zodResolver(createOverageRuleSchema),
    defaultValues: {
      resource_type: '',
      pricing_tier_id: undefined,
      from_quantity: 0,
      to_quantity: null,
      price_per_unit: 0,
    },
  });

  // Update form when editing
  useEffect(() => {
    if (editingRule) {
      form.reset({
        resource_type: editingRule.resource_type,
        pricing_tier_id: editingRule.pricing_tier_id || undefined,
        from_quantity: editingRule.from_quantity,
        to_quantity: editingRule.to_quantity,
        price_per_unit: editingRule.price_per_unit,
      });
    }
  }, [editingRule, form]);

  const createMutation = useMutation({
    mutationFn: async (data: CreateOverageRuleForm) => {
      const url = editingRule
        ? `/api/admin/overage-rules/${editingRule.id}`
        : '/api/admin/overage-rules';
      const method = editingRule ? 'PATCH' : 'POST';

      const response = await fetchWithCsrf(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to save overage rule');
      }

      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['overage-rules'] });
      toast.success(editingRule ? 'Overage rule updated' : 'Overage rule created');
      form.reset();
      onOpenChange(false);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const handleSubmit = (data: CreateOverageRuleForm) => {
    // Convert "all" back to undefined for the API
    const submitData = {
      ...data,
      pricing_tier_id: data.pricing_tier_id === 'all' ? undefined : data.pricing_tier_id,
    };
    createMutation.mutate(submitData);
  };

  // Filter limit definitions based on selected account type
  const filteredLimits = limitDefinitions?.filter((def: any) => 
    def.account_types.includes(selectedAccountType) || def.account_types.includes('both')
  ) || [];

  // Get selected resource type details
  const selectedResource = form.watch('resource_type');
  const resourceDetails = limitDefinitions?.find((def: any) => def.limit_key === selectedResource);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>
            {editingRule ? 'Edit Overage Rule' : 'Create Overage Rule'}
          </DialogTitle>
          <DialogDescription>
            Configure pricing for resource usage that exceeds plan limits
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <Tabs value={selectedAccountType} onValueChange={(v) => setSelectedAccountType(v as 'lsp' | 'shipper')}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="lsp">LSP Resources</TabsTrigger>
                <TabsTrigger value="shipper">Shipper Resources</TabsTrigger>
              </TabsList>

              <TabsContent value={selectedAccountType} className="space-y-4 mt-4">
                <FormField
                  control={form.control}
                  name="resource_type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Resource Type</FormLabel>
                      <Select
                        disabled={isLoadingLimits || editingRule}
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Select a resource type" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {filteredLimits.map((def: any) => (
                            <SelectItem key={def.limit_key} value={def.limit_key}>
                              {def.display_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {resourceDetails && (
                        <FormDescription>
                          {resourceDetails.description}
                        </FormDescription>
                      )}
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="pricing_tier_id"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Pricing Tier (Optional)</FormLabel>
                      <Select
                        disabled={isLoadingTiers}
                        onValueChange={field.onChange}
                        value={field.value || 'all'}
                      >
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue placeholder="Apply to all tiers" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="all">All Tiers</SelectItem>
                          {pricingTiers?.map((tier: any) => (
                            <SelectItem key={tier.id} value={tier.id}>
                              {tier.display_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormDescription>
                        Select a specific tier or apply to all tiers
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <div className="grid grid-cols-2 gap-4">
                  <FormField
                    control={form.control}
                    name="from_quantity"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>From Quantity</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="0"
                            {...field}
                            onChange={(e) => field.onChange(Number(e.target.value))}
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="to_quantity"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>To Quantity (Optional)</FormLabel>
                        <FormControl>
                          <Input
                            type="number"
                            placeholder="Unlimited"
                            {...field}
                            value={field.value || ''}
                            onChange={(e) => {
                              const value = e.target.value;
                              field.onChange(value ? Number(value) : null);
                            }}
                          />
                        </FormControl>
                        <FormDescription>
                          Leave empty for unlimited
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <FormField
                  control={form.control}
                  name="price_per_unit"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Price per {resourceDetails?.unit_name || 'Unit'} (USD)
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          {...field}
                          onChange={(e) => field.onChange(Number(e.target.value))}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </TabsContent>
            </Tabs>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                {editingRule ? 'Update' : 'Create'} Rule
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}