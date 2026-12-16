'use client';

import { useEffect, useState } from 'react';
import { Check, ChevronRight, ChevronLeft, Zap, Building2, Rocket } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import { cn } from '@kit/ui/cn';
import { Trans } from '@kit/ui/trans';

interface PricingTier {
  id: string;
  tier_name: string;
  display_name: string;
  monthly_price: number;
  annual_price: number;
  included_users: number;
  included_monthly_invoices: number;
  included_customer_accounts: number;
  included_lane_pairs: number;
  included_storage_gb: number;
  features: any;
  sort_order: number;
  tagline?: string;
}

interface PricingStepProps {
  initialData: any;
  onComplete: (data: any) => void;
  onBack: () => void;
  isLoading: boolean;
  accountId?: string;
}

const TIER_ICONS = {
  starter: Zap,
  professional: Building2,
  enterprise_standard: Rocket,
  enterprise: Rocket,
};

const TIER_COLORS = {
  starter: 'border-blue-500 bg-blue-50 dark:bg-blue-950/30',
  professional: 'border-purple-500 bg-purple-50 dark:bg-purple-950/30',
  enterprise_standard: 'border-orange-500 bg-orange-50 dark:bg-orange-950/30',
  enterprise: 'border-red-500 bg-red-50 dark:bg-red-950/30',
};

export function PricingStep({
  initialData,
  onComplete,
  onBack,
  isLoading
}: PricingStepProps) {
  const [pricingTiers, setPricingTiers] = useState<PricingTier[]>([]);
  const [selectedTierId, setSelectedTierId] = useState<string>(initialData.pricing_tier_id || '');
  const [loadingTiers, setLoadingTiers] = useState(true);
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annually'>('monthly');

  useEffect(() => {
    async function fetchPricingTiers() {
      try {
        const response = await fetch('/api/pricing-tiers?type=lsp');
        if (response.ok) {
          const data = await response.json();
          setPricingTiers(data);
          // Auto-select the first tier if none selected
          if (!selectedTierId && data.length > 0) {
            setSelectedTierId(data[0].id);
          }
        }
      } catch (error) {
        console.error('Error fetching pricing tiers:', error);
      } finally {
        setLoadingTiers(false);
      }
    }
    fetchPricingTiers();
  }, [selectedTierId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedTierId) {
      onComplete({ 
        pricing_tier_id: selectedTierId,
        billing_period: billingPeriod 
      });
    }
  };

  if (loadingTiers) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Billing Period Toggle */}
      <div className="flex justify-center mb-8">
        <div className="inline-flex items-center rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => setBillingPeriod('monthly')}
            className={cn(
              "px-4 py-2 text-sm font-medium rounded-md transition-all",
              billingPeriod === 'monthly'
                ? "bg-background shadow-sm"
                : "text-muted-foreground"
            )}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBillingPeriod('annually')}
            className={cn(
              "px-4 py-2 text-sm font-medium rounded-md transition-all",
              billingPeriod === 'annually'
                ? "bg-background shadow-sm"
                : "text-muted-foreground"
            )}
          >
            Annually
            <Badge variant="secondary" className="ml-2">
              Save 15%
            </Badge>
          </button>
        </div>
      </div>

      {/* Pricing Tiers */}
      <div className="grid gap-6 lg:grid-cols-3">
        {pricingTiers.map((tier) => {
          const Icon = TIER_ICONS[tier.tier_name as keyof typeof TIER_ICONS] || Zap;
          const isSelected = selectedTierId === tier.id;
          const price = billingPeriod === 'monthly' ? tier.monthly_price : tier.annual_price;
          const monthlyEquivalent = billingPeriod === 'annually' 
            ? Math.round(tier.annual_price / 12) 
            : tier.monthly_price;

          return (
            <div
              key={tier.id}
              onClick={() => setSelectedTierId(tier.id)}
              className={cn(
                "relative rounded-xl border-2 p-6 cursor-pointer transition-all hover:shadow-lg",
                isSelected
                  ? TIER_COLORS[tier.tier_name as keyof typeof TIER_COLORS] || 'border-primary bg-accent'
                  : "border-muted hover:border-muted-foreground/50"
              )}
            >
              {/* Selected indicator */}
              {isSelected && (
                <div className="absolute -top-3 -right-3 w-8 h-8 bg-primary rounded-full flex items-center justify-center">
                  <Check className="h-4 w-4 text-primary-foreground" />
                </div>
              )}

              {/* Tier Header */}
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-primary/10 mb-4">
                  <Icon className="h-6 w-6 text-primary" />
                </div>
                <h3 className="text-xl font-bold mb-2">{tier.display_name}</h3>
                {tier.tagline && (
                  <p className="text-sm text-muted-foreground">{tier.tagline}</p>
                )}
              </div>

              {/* Pricing */}
              <div className="text-center mb-6">
                <div className="flex items-baseline justify-center gap-1">
                  <span className="text-3xl font-bold">${monthlyEquivalent}</span>
                  <span className="text-muted-foreground">/month</span>
                </div>
                {billingPeriod === 'annually' && (
                  <p className="text-sm text-muted-foreground mt-1">
                    ${price} billed annually
                  </p>
                )}
              </div>

              {/* Features */}
              <ul className="space-y-3 mb-6">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                  <span className="text-sm">
                    <strong>{tier.included_users}</strong> team members
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                  <span className="text-sm">
                    <strong>{tier.included_monthly_invoices}</strong> invoices/month
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                  <span className="text-sm">
                    <strong>{tier.included_customer_accounts}</strong> customer accounts
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                  <span className="text-sm">
                    <strong>{tier.included_lane_pairs}</strong> active lanes
                  </span>
                </li>
                {tier.included_storage_gb && (
                  <li className="flex items-start gap-2">
                    <Check className="h-4 w-4 text-green-600 mt-0.5 flex-shrink-0" />
                    <span className="text-sm">
                      <strong>{tier.included_storage_gb}GB</strong> document storage
                    </span>
                  </li>
                )}
              </ul>

              {/* Select Button */}
              <Button
                type="button"
                variant={isSelected ? "default" : "outline"}
                className="w-full"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedTierId(tier.id);
                }}
              >
                {isSelected ? 'Selected' : 'Select Plan'}
              </Button>
            </div>
          );
        })}
      </div>

      {/* Additional Info */}
      <div className="bg-muted/50 rounded-lg p-4 text-sm text-muted-foreground">
        <p className="font-medium mb-2">All plans include:</p>
        <ul className="grid grid-cols-2 gap-2">
          <li>• Real-time shipment tracking</li>
          <li>• API access</li>
          <li>• Email support</li>
          <li>• SSL encryption</li>
          <li>• Daily backups</li>
          <li>• 99.9% uptime SLA</li>
        </ul>
      </div>

      {/* Navigation Buttons */}
      <div className="flex justify-between pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={onBack}
          disabled={isLoading}
        >
          <ChevronLeft className="mr-2 h-4 w-4" />
          Back
        </Button>
        <Button 
          type="submit" 
          disabled={!selectedTierId || isLoading}
        >
          {isLoading ? (
            <>
              <Spinner className="mr-2 h-4 w-4" />
              Processing...
            </>
          ) : (
            <>
              Continue
              <ChevronRight className="ml-2 h-4 w-4" />
            </>
          )}
        </Button>
      </div>
    </form>
  );
}