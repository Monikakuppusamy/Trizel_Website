'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Check } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { formatPricingDisplay } from '../_lib/pricing-calculations';

interface PricingTier {
  id: string;
  name: string;
  description: string;
  price_monthly: number | null;
  price_yearly: number | null;
  features: string[];
  is_custom: boolean;
  recommended?: boolean;
  most_popular?: boolean;
  cta_text: string;
  variant?: string;
  stripe_product_id?: string | null;
}

interface PricingCardProps {
  tier: PricingTier;
  isAuthenticated?: boolean;
  userRole?: string;
}

export function PricingCard({ tier, isAuthenticated = false, userRole }: PricingCardProps) {
  const router = useRouter();
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'yearly'>('monthly');

  const price = billingPeriod === 'monthly' ? tier.price_monthly : tier.price_yearly;
  const isCustom = tier.is_custom || price === null;

  const handleCTAClick = () => {
    if (isCustom && !tier.stripe_product_id) {
      return; // Disabled for custom pricing
    }

    if (isAuthenticated) {
      router.push(`/home/billing?plan=${tier.stripe_product_id}`);
    } else {
      router.push(`/auth/sign-up?plan=${tier.stripe_product_id}`);
    }
  };

  const calculateSavings = () => {
    if (!tier.price_monthly || !tier.price_yearly) return 0;
    return (tier.price_monthly * 12) - tier.price_yearly;
  };

  return (
    <Card
      data-test="pricing-card"
      className={cn(
        'relative h-full',
        tier.variant === 'popular' && 'border-primary',
        tier.most_popular && 'shadow-lg'
      )}
    >
      {tier.recommended && (
        <Badge className="absolute -top-3 left-1/2 -translate-x-1/2">
          Recommended
        </Badge>
      )}
      {tier.most_popular && (
        <Badge variant="secondary" className="absolute -top-3 right-4">
          Most Popular
        </Badge>
      )}

      <CardHeader>
        <CardTitle>{tier.name}</CardTitle>
        <CardDescription>{tier.description}</CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {!isCustom && (
          <div className="space-y-4">
            <div className="flex space-x-2 bg-muted p-1 rounded-md">
              <button
                className={cn(
                  'flex-1 py-1 px-3 rounded text-sm font-medium transition-colors',
                  billingPeriod === 'monthly'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                onClick={() => setBillingPeriod('monthly')}
              >
                Monthly
              </button>
              <button
                className={cn(
                  'flex-1 py-1 px-3 rounded text-sm font-medium transition-colors',
                  billingPeriod === 'yearly'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                onClick={() => setBillingPeriod('yearly')}
              >
                Yearly
              </button>
            </div>

            <div className="text-center">
              <div className="text-4xl font-bold">
                {formatPricingDisplay(price)}
              </div>
              <div className="text-sm text-muted-foreground">
                /{billingPeriod === 'monthly' ? 'month' : 'year'}
              </div>
              {billingPeriod === 'yearly' && calculateSavings() > 0 && (
                <div className="text-sm text-green-600 mt-1">
                  Save ${calculateSavings()}
                </div>
              )}
            </div>
          </div>
        )}

        {isCustom && (
          <div className="text-center py-8">
            <div className="text-2xl font-semibold text-muted-foreground">
              Contact Sales
            </div>
          </div>
        )}

        <ul className="space-y-3">
          {tier.features.map((feature, index) => (
            <li key={index} className="flex items-start gap-2">
              <Check className="h-5 w-5 text-primary shrink-0 mt-0.5" />
              <span className="text-sm">{feature}</span>
            </li>
          ))}
        </ul>
      </CardContent>

      <CardFooter>
        <Button
          className="w-full"
          size="lg"
          variant={tier.variant === 'popular' ? 'default' : 'outline'}
          onClick={handleCTAClick}
          disabled={isCustom && !tier.stripe_product_id}
        >
          {tier.cta_text}
        </Button>
      </CardFooter>
    </Card>
  );
}