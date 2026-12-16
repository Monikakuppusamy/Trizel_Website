'use client';

import { useState, useTransition } from 'react';
import { Check, X } from 'lucide-react';
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogHeader, 
  DialogTitle,
  DialogFooter,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { Trans } from '@kit/ui/trans';
import { toast } from '@kit/ui/sonner';
import { createSubscriptionRequest } from '../_lib/server/subscription-request-actions';

interface PricingTier {
  id: string;
  tier_name: string;
  display_name: string;
  monthly_price: number;
  annual_price: number;
  description: string;
  included_users: number;
  included_monthly_invoices: number;
  included_customer_accounts?: number;
  included_lane_pairs?: number;
  included_lsp_connections?: number;
  features: Record<string, any>;
}

interface ChangePlanDialogProps {
  isOpen: boolean;
  onClose: () => void;
  currentPlan?: {
    tier_name: string;
    display_name: string;
    interval: 'month' | 'year';
  };
  availablePlans: PricingTier[];
  accountId: string;
  accountSlug: string;
  accountType: string;
}

export function ChangePlanDialog({
  isOpen,
  onClose,
  currentPlan,
  availablePlans,
  accountId,
  accountSlug,
  accountType,
}: ChangePlanDialogProps) {
  const [selectedPlan, setSelectedPlan] = useState<string>('');
  const [billingInterval, setBillingInterval] = useState<'month' | 'year'>(
    currentPlan?.interval || 'month'
  );
  const [isPending, startTransition] = useTransition();

  const handleSubmit = () => {
    if (!selectedPlan) return;

    const plan = availablePlans.find(p => p.tier_name === selectedPlan);
    if (!plan) return;

    startTransition(async () => {
      try {
        const result = await createSubscriptionRequest({
          slug: accountSlug,
          productId: plan.tier_name,
          planId: `${plan.tier_name}-${billingInterval}ly`,
          accountId,
        });

        if (result.success) {
          toast.success('Plan change request submitted', {
            description: result.message,
          });
          onClose();
        } else {
          toast.error('Failed to submit request', {
            description: result.message,
          });
        }
      } catch (error) {
        console.error('Error submitting plan change:', error);
        toast.error('Failed to submit plan change request');
      }
    });
  };

  const getFeatureLabel = (key: string): string => {
    const labels: Record<string, string> = {
      api_access: 'API Access',
      custom_branding: 'Custom Branding',
      priority_support: 'Priority Support',
      advanced_analytics: 'Advanced Analytics',
      webhook_integrations: 'Webhook Integrations',
      sso_saml: 'SSO/SAML',
      dedicated_account_manager: 'Dedicated Account Manager',
      sla_guarantee: 'SLA Guarantee',
    };
    return labels[key] || key.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            <Trans i18nKey="billing:changePlan.title" />
          </DialogTitle>
          <DialogDescription>
            <Trans i18nKey="billing:changePlan.description" />
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          {/* Billing Interval Toggle */}
          <div className="flex items-center justify-center gap-4">
            <Label 
              className={billingInterval === 'month' ? 'font-semibold' : ''}
            >
              Monthly
            </Label>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setBillingInterval(billingInterval === 'month' ? 'year' : 'month')}
            >
              {billingInterval === 'month' ? 'Switch to Annual' : 'Switch to Monthly'}
            </Button>
            <Label 
              className={billingInterval === 'year' ? 'font-semibold' : ''}
            >
              Annual
              <Badge variant="secondary" className="ml-2">Save 15%</Badge>
            </Label>
          </div>

          <Separator />

          {/* Plan Selection */}
          <RadioGroup
            value={selectedPlan}
            onValueChange={setSelectedPlan}
            className="space-y-4"
          >
            {availablePlans.map((plan) => {
              const isCurrentPlan = currentPlan?.tier_name === plan.tier_name;
              const price = billingInterval === 'month' 
                ? plan.monthly_price 
                : plan.annual_price;

              return (
                <div
                  key={plan.id}
                  className={`relative rounded-lg border p-6 ${
                    selectedPlan === plan.tier_name 
                      ? 'border-primary bg-primary/5' 
                      : 'border-border'
                  } ${isCurrentPlan ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between">
                    <div className="flex items-start gap-3">
                      <RadioGroupItem 
                        value={plan.tier_name} 
                        id={plan.tier_name}
                        disabled={isCurrentPlan}
                      />
                      <div className="flex-1">
                        <Label 
                          htmlFor={plan.tier_name} 
                          className="text-lg font-semibold cursor-pointer"
                        >
                          {plan.display_name}
                          {isCurrentPlan && (
                            <Badge variant="secondary" className="ml-2">
                              Current Plan
                            </Badge>
                          )}
                        </Label>
                        <p className="text-sm text-muted-foreground mt-1">
                          {plan.description}
                        </p>

                        {/* Plan Limits */}
                        <div className="grid grid-cols-2 gap-4 mt-4">
                          <div>
                            <p className="text-sm font-medium">Included:</p>
                            <ul className="text-sm text-muted-foreground space-y-1 mt-1">
                              <li>{plan.included_users} users</li>
                              <li>{plan.included_monthly_invoices} invoices/month</li>
                              {accountType === 'lsp' && plan.included_customer_accounts && (
                                <li>{plan.included_customer_accounts} customer accounts</li>
                              )}
                              {accountType === 'lsp' && plan.included_lane_pairs && (
                                <li>{plan.included_lane_pairs} lane pairs</li>
                              )}
                              {accountType === 'shipper' && plan.included_lsp_connections && (
                                <li>{plan.included_lsp_connections} LSP connections</li>
                              )}
                            </ul>
                          </div>

                          {/* Features */}
                          <div>
                            <p className="text-sm font-medium">Features:</p>
                            <ul className="text-sm space-y-1 mt-1">
                              {Object.entries(plan.features).map(([key, value]) => (
                                <li key={key} className="flex items-center gap-1">
                                  {value ? (
                                    <Check className="h-3 w-3 text-green-600" />
                                  ) : (
                                    <X className="h-3 w-3 text-muted-foreground" />
                                  )}
                                  <span className={value ? '' : 'text-muted-foreground'}>
                                    {getFeatureLabel(key)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Price */}
                    <div className="text-right">
                      <p className="text-2xl font-bold">
                        ${price}
                        <span className="text-sm font-normal text-muted-foreground">
                          /{billingInterval}
                        </span>
                      </p>
                      {billingInterval === 'year' && (
                        <p className="text-sm text-muted-foreground">
                          ${(price / 12).toFixed(2)}/month
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </RadioGroup>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button 
            onClick={handleSubmit} 
            disabled={!selectedPlan || isPending}
          >
            {isPending ? 'Submitting...' : 'Request Plan Change'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}