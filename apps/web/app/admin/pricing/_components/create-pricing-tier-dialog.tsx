'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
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
import { Switch } from '@kit/ui/switch';
import { toast } from '@kit/ui/sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Separator } from '@kit/ui/separator';
import { formatCurrency } from '~/lib/utils/format';
import { DynamicLimitsEditor } from './dynamic-limits-editor';
import { fetchWithCsrf } from '~/lib/csrf';

const PricingTierSchema = z.object({
  account_type: z.enum(['lsp', 'shipper']),
  display_name: z.string().min(1, 'Display name is required'),
  tier_name: z.string().optional(),
  monthly_price: z.number().min(0, 'Monthly price must be positive'),
  annual_price: z.number().min(0, 'Annual price must be positive'),
  sort_order: z.number().min(0),
  is_active: z.boolean(),
  is_popular: z.boolean(),
  features: z.record(z.boolean()).optional(),
  dynamicLimits: z.array(z.object({
    limit_key: z.string(),
    display_name: z.string(),
    limit_value: z.number(),
    unit_name: z.string(),
    has_overage_pricing: z.boolean(),
  })).optional(),
});

type PricingTierFormData = z.infer<typeof PricingTierSchema>;

interface CreatePricingTierDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountType: 'lsp' | 'shipper';
}

const defaultFeatures = {
  // Support features
  email_support: false,
  phone_support: false,
  phone_support_247: false,
  priority_support: false,
  dedicated_csm: false,
  dedicated_team: false,
  
  // Platform features
  basic_dashboard: false,
  standard_reporting: false,
  advanced_reporting: false,
  advanced_analytics: false,
  api_access: false,
  full_api_access: false,
  bulk_processing: false,
  custom_integrations: false,
  custom_workflows: false,
  custom_development: false,
  white_labeling: false,
  dedicated_infrastructure: false,
  on_premise_deployment: false,
  sla_guarantees: false,
  
  // Shipper specific
  invoice_validation: false,
  cost_optimization: false,
  spend_analytics: false,
  advanced_spend_analytics: false,
  predictive_insights: false,
  custom_dashboards: false,
  erp_integrations: false,
  enterprise_sso: false,
  compliance_reporting: false,
};

export function CreatePricingTierDialog({ open, onOpenChange, accountType }: CreatePricingTierDialogProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('basic');

  const form = useForm<PricingTierFormData>({
    resolver: zodResolver(PricingTierSchema),
    defaultValues: {
      account_type: accountType,
      display_name: '',
      tier_name: '',
      monthly_price: 0,
      annual_price: 0,
      sort_order: 0,
      is_active: true,
      is_popular: false,
      features: defaultFeatures,
      dynamicLimits: [],
    },
  });


  // Auto-calculate annual price with 15% discount when monthly price changes
  const monthlyPrice = form.watch('monthly_price');
  const handleMonthlyPriceChange = (value: number) => {
    form.setValue('monthly_price', value);
    if (value > 0) {
      const annualWithDiscount = Math.round(value * 12 * 0.85);
      form.setValue('annual_price', annualWithDiscount);
    }
  };

  const mutation = useMutation({
    mutationFn: async (data: PricingTierFormData) => {
      // First create the pricing tier
      const tierData = {
        ...data,
        dynamicLimits: undefined, // Remove from tier creation
      };
      
      const response = await fetchWithCsrf('/api/admin/pricing-tiers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tierData),
      });
      
      if (!response.ok) {
        throw new Error('Failed to create pricing tier');
      }
      
      const createdTier = await response.json();
      
      // Then create the dynamic limits if any
      if (data.dynamicLimits && data.dynamicLimits.length > 0) {
        const limitsResponse = await fetchWithCsrf(`/api/admin/pricing-tiers/${createdTier.id}/limits`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limits: data.dynamicLimits }),
        });
        
        if (!limitsResponse.ok) {
          console.error('Failed to create limits for tier');
        }
      }
      
      return createdTier;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pricing-tiers'] });
      toast.success('Pricing tier created successfully');
      form.reset();
      onOpenChange(false);
    },
    onError: (error) => {
      toast.error(`Failed to create pricing tier: ${error.message}`);
    },
  });

  const handleSubmit = (data: PricingTierFormData) => {
    // Generate tier_name if not provided
    if (!data.tier_name) {
      const prefix = data.account_type === 'lsp' ? 'lsp_' : 'shipper_';
      data.tier_name = prefix + data.display_name.toLowerCase().replace(/\s+/g, '_');
    }
    
    mutation.mutate(data);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create New Pricing Tier</DialogTitle>
          <DialogDescription>
            Add a new pricing tier for your platform.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(handleSubmit)}>
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="basic">Basic Info</TabsTrigger>
              <TabsTrigger value="limits">Limits & Resources</TabsTrigger>
              <TabsTrigger value="features">Features</TabsTrigger>
            </TabsList>

            <TabsContent value="basic" className="space-y-4 mt-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="display_name">Display Name</Label>
                  <Input
                    id="display_name"
                    {...form.register('display_name')}
                    placeholder="e.g., Professional"
                  />
                  {form.formState.errors.display_name && (
                    <p className="text-sm text-destructive">{form.formState.errors.display_name.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tier_name">Tier Name (Optional)</Label>
                  <Input
                    id="tier_name"
                    {...form.register('tier_name')}
                    placeholder="e.g., shipper_professional"
                  />
                  <p className="text-sm text-muted-foreground">
                    Leave empty to auto-generate
                  </p>
                  {form.formState.errors.tier_name && (
                    <p className="text-sm text-destructive">{form.formState.errors.tier_name.message}</p>
                  )}
                </div>
              </div>

              <Separator />

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="monthly_price">Monthly Price (USD)</Label>
                  <Input
                    id="monthly_price"
                    type="number"
                    value={form.watch('monthly_price')}
                    onChange={(e) => handleMonthlyPriceChange(Number(e.target.value))}
                    placeholder="299"
                  />
                  <p className="text-sm text-muted-foreground">
                    Preview: {formatCurrency(form.watch('monthly_price') || 0)}/month
                  </p>
                  {form.formState.errors.monthly_price && (
                    <p className="text-sm text-destructive">{form.formState.errors.monthly_price.message}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="annual_price">Annual Price (USD)</Label>
                  <Input
                    id="annual_price"
                    type="number"
                    {...form.register('annual_price', { valueAsNumber: true })}
                    placeholder="3048"
                  />
                  <p className="text-sm text-muted-foreground">
                    Preview: {formatCurrency(form.watch('annual_price') || 0)}/year
                    {monthlyPrice > 0 && (
                      <span className="text-green-600 ml-2">
                        (15% discount applied)
                      </span>
                    )}
                  </p>
                  {form.formState.errors.annual_price && (
                    <p className="text-sm text-destructive">{form.formState.errors.annual_price.message}</p>
                  )}
                </div>
              </div>

              <Separator />

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="sort_order">Sort Order</Label>
                  <Input
                    id="sort_order"
                    type="number"
                    {...form.register('sort_order', { valueAsNumber: true })}
                    placeholder="1"
                  />
                  <p className="text-sm text-muted-foreground">
                    Lower numbers appear first
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="is_active">Active</Label>
                    <Switch
                      id="is_active"
                      checked={form.watch('is_active')}
                      onCheckedChange={(value) => form.setValue('is_active', value)}
                    />
                  </div>

                  <div className="flex items-center justify-between">
                    <Label htmlFor="is_popular">Mark as Popular</Label>
                    <Switch
                      id="is_popular"
                      checked={form.watch('is_popular')}
                      onCheckedChange={(value) => form.setValue('is_popular', value)}
                    />
                  </div>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="limits" className="space-y-4 mt-4">
              <DynamicLimitsEditor
                accountType={accountType}
                onChange={(limits) => {
                  // Store limits for submission
                  form.setValue('dynamicLimits', limits);
                }}
              />
            </TabsContent>

            <TabsContent value="features" className="space-y-4 mt-4">
              <div className="space-y-4">
                <h4 className="font-medium">Support Features</h4>
                <div className="grid grid-cols-2 gap-4">
                  {['email_support', 'phone_support', 'phone_support_247', 'priority_support', 'dedicated_csm', 'dedicated_team'].map((feature) => (
                    <div key={feature} className="flex items-center justify-between">
                      <Label htmlFor={feature} className="text-sm">
                        {feature.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
                      </Label>
                      <Switch
                        id={feature}
                        checked={form.watch(`features.${feature}` as any) || false}
                        onCheckedChange={(value) => form.setValue(`features.${feature}` as any, value)}
                      />
                    </div>
                  ))}
                </div>

                <Separator />

                <h4 className="font-medium">Platform Features</h4>
                <div className="grid grid-cols-2 gap-4">
                  {['basic_dashboard', 'standard_reporting', 'advanced_reporting', 'advanced_analytics', 'api_access', 'full_api_access', 'bulk_processing', 'custom_integrations'].map((feature) => (
                    <div key={feature} className="flex items-center justify-between">
                      <Label htmlFor={feature} className="text-sm">
                        {feature.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
                      </Label>
                      <Switch
                        id={feature}
                        checked={form.watch(`features.${feature}` as any) || false}
                        onCheckedChange={(value) => form.setValue(`features.${feature}` as any, value)}
                      />
                    </div>
                  ))}
                </div>

                {accountType === 'shipper' && (
                  <>
                    <Separator />
                    <h4 className="font-medium">Shipper Specific Features</h4>
                    <div className="grid grid-cols-2 gap-4">
                      {['invoice_validation', 'cost_optimization', 'spend_analytics', 'advanced_spend_analytics', 'predictive_insights', 'custom_dashboards', 'erp_integrations', 'enterprise_sso', 'compliance_reporting'].map((feature) => (
                        <div key={feature} className="flex items-center justify-between">
                          <Label htmlFor={feature} className="text-sm">
                            {feature.split('_').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')}
                          </Label>
                          <Switch
                            id={feature}
                            checked={form.watch(`features.${feature}` as any) || false}
                            onCheckedChange={(value) => form.setValue(`features.${feature}` as any, value)}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </TabsContent>
          </Tabs>

          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Creating...' : 'Create Tier'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}