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
import { Textarea } from '@kit/ui/textarea';
import { Switch } from '@kit/ui/switch';
import { toast } from '@kit/ui/sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Separator } from '@kit/ui/separator';
import { formatCurrency } from '~/lib/utils/format';
import { DynamicLimitsEditor } from './dynamic-limits-editor';
import { Database } from '~/lib/database.types';
import { fetchWithCsrf } from '~/lib/csrf';

type PricingTier = Database['public']['Tables']['pricing_tiers']['Row'];

const PricingTierSchema = z.object({
  display_name: z.string().min(1, 'Display name is required'),
  tier_name: z.string().min(1, 'Tier name is required'),
  monthly_price: z.number().min(0, 'Monthly price must be positive'),
  annual_price: z.number().min(0, 'Annual price must be positive'),
  sort_order: z.number().min(0),
  is_active: z.boolean(),
  is_popular: z.boolean(),
  features: z.record(z.union([z.boolean(), z.number()])).optional(),
});

type PricingTierFormData = z.infer<typeof PricingTierSchema>;

interface EditPricingTierDialogProps {
  tier: PricingTier;
  isOpen: boolean;
  onClose: () => void;
}

const defaultFeatures = {
  // Support features
  email_support: false,
  phone_support: false,
  phone_support_247: false,
  priority_support: false,
  dedicated_csm: false,
  dedicated_team: false,
  response_time_hours: false,  // Added from DB
  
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
  custom_reporting: false,  // Added from DB
  unlimited: false,  // Added from DB
  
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

export function EditPricingTierDialog({ tier, isOpen, onClose }: EditPricingTierDialogProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('basic');
  const [dynamicLimits, setDynamicLimits] = useState<any[]>([]);

  // Process features, keeping response_time_hours as numeric
  const processedFeatures = tier?.features ? Object.entries(tier.features).reduce((acc, [key, value]) => {
    if (key === 'response_time_hours') {
      // Keep response_time_hours as numeric
      acc[key] = typeof value === 'number' ? value : 0;
    } else {
      // Convert other features to boolean
      acc[key] = typeof value === 'number' ? value !== 0 : Boolean(value);
    }
    return acc;
  }, {} as Record<string, boolean | number>) : {};

  const form = useForm<PricingTierFormData>({
    resolver: zodResolver(PricingTierSchema),
    defaultValues: {
      display_name: tier?.display_name || '',
      tier_name: tier?.tier_name || '',
      monthly_price: tier?.monthly_price || 0,
      annual_price: tier?.annual_price || 0,
      sort_order: tier?.sort_order || 0,
      is_active: tier?.is_active ?? true,
      is_popular: tier?.is_popular ?? false,
      features: { ...defaultFeatures, ...processedFeatures },
    },
  });

  const mutation = useMutation({
    mutationFn: async (data: PricingTierFormData) => {
      console.log('Mutation function called!');
      console.log('Starting update with data:', data);
      console.log('Tier ID:', tier.id);
      console.log('Dynamic limits:', dynamicLimits);
      
      // Update the pricing tier
      const tierResponse = await fetchWithCsrf(`/api/admin/pricing-tiers/${tier.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      
      if (!tierResponse.ok) {
        const errorText = await tierResponse.text();
        console.error('Tier update failed:', errorText);
        throw new Error('Failed to update pricing tier');
      }
      
      const updatedTier = await tierResponse.json();
      console.log('Tier updated successfully:', updatedTier);
      
      // Then update the dynamic limits if they've been changed
      if (dynamicLimits.length > 0) {
        console.log('Updating limits with:', dynamicLimits);
        const limitsResponse = await fetchWithCsrf(`/api/admin/pricing-tiers/${tier.id}/limits`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ limits: dynamicLimits }),
        });
        
        if (!limitsResponse.ok) {
          const errorText = await limitsResponse.text();
          console.error('Limits update failed:', errorText);
          throw new Error('Failed to update limits');
        }
        console.log('Limits updated successfully');
      }
      
      return updatedTier;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pricing-tiers'] });
      toast.success('Pricing tier updated successfully');
      onClose();
    },
    onError: (error) => {
      console.error('Mutation error:', error);
      toast.error(`Failed to update pricing tier: ${error.message}`);
    },
  });

  const handleSubmit = () => {
    console.log('handleSubmit called');
    console.log('Form values:', form.getValues());
    console.log('Form is valid:', form.formState.isValid);
    console.log('Form errors before submit:', form.formState.errors);
    
    form.handleSubmit(
      (data) => {
        console.log('Form validation passed, data:', data);
        console.log('Calling mutation.mutate...');
        mutation.mutate(data);
      },
      (errors) => {
        console.error('Form validation failed:', errors);
      }
    )();
  };

  if (!tier) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Pricing Tier: {tier.display_name}</DialogTitle>
          <DialogDescription>
            Update the pricing tier details and features.
          </DialogDescription>
        </DialogHeader>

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
                  <Label htmlFor="tier_name">Tier Name</Label>
                  <Input
                    id="tier_name"
                    {...form.register('tier_name')}
                    placeholder="e.g., shipper_professional"
                  />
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
                    {...form.register('monthly_price', { valueAsNumber: true })}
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
                tierId={tier.id}
                accountType={tier.account_type}
                onChange={setDynamicLimits}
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
                  
                  {/* Special handling for response_time_hours */}
                  <div className="col-span-2 space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="response_time_enabled" className="text-sm">
                        Response Time SLA
                      </Label>
                      <Switch
                        id="response_time_enabled"
                        checked={!!form.watch('features.response_time_hours') && form.watch('features.response_time_hours') !== 0}
                        onCheckedChange={(value) => {
                          form.setValue('features.response_time_hours' as any, value ? 24 : 0);
                        }}
                      />
                    </div>
                    {Number(form.watch('features.response_time_hours')) > 0 && (
                      <div className="flex items-center gap-2 ml-4">
                        <Input
                          type="number"
                          min="1"
                          max="168"
                          value={Number(form.watch('features.response_time_hours')) || 24}
                          onChange={(e) => form.setValue('features.response_time_hours' as any, parseInt(e.target.value) || 24)}
                          className="w-20"
                        />
                        <span className="text-sm text-muted-foreground">hours</span>
                      </div>
                    )}
                  </div>
                </div>

                <Separator />

                <h4 className="font-medium">Platform Features</h4>
                <div className="grid grid-cols-2 gap-4">
                  {['basic_dashboard', 'standard_reporting', 'advanced_reporting', 'advanced_analytics', 'api_access', 'full_api_access', 'bulk_processing', 'custom_integrations', 'custom_reporting', 'unlimited'].map((feature) => (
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

                {tier.account_type === 'shipper' && (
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
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button 
              type="button" 
              onClick={(e) => {
                console.log('Button clicked!');
                e.preventDefault();
                handleSubmit();
              }} 
              disabled={mutation.isPending}
            >
              {mutation.isPending ? 'Updating...' : 'Update Tier'}
            </Button>
          </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}