'use client';

import { useState } from 'react';
import { CurrentSubscriptionCard } from '@kit/billing-gateway/components';
import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';
import { ChangePlanDialog } from './change-plan-dialog';
import type { Tables } from '@kit/supabase/database';
import type { PlanSchema, ProductSchema } from '@kit/billing';

interface EnhancedSubscriptionCardProps {
  subscription: Tables<'subscriptions'> & {
    items: Tables<'subscription_items'>[];
  };
  product: ProductSchema;
  plan: ReturnType<(typeof PlanSchema)['parse']>;
  accountId: string;
  accountSlug: string;
  accountType: string;
  availablePlans: any[];
  canManageBilling: boolean;
}

export function EnhancedSubscriptionCard({
  subscription,
  product,
  plan,
  accountId,
  accountSlug,
  accountType,
  availablePlans,
  canManageBilling,
}: EnhancedSubscriptionCardProps) {
  const [showChangePlanDialog, setShowChangePlanDialog] = useState(false);

  const currentPlanInfo = {
    tier_name: product.id,
    display_name: product.name,
    interval: subscription.items[0]?.interval as 'month' | 'year',
  };

  return (
    <>
      <div className="space-y-4">
        <CurrentSubscriptionCard
          subscription={subscription}
          product={product}
          plan={plan}
        />
        
        {canManageBilling && !subscription.cancel_at_period_end && (
          <div className="flex justify-end">
            <Button
              variant="outline"
              onClick={() => setShowChangePlanDialog(true)}
            >
              <Trans i18nKey="billing:changePlan" />
            </Button>
          </div>
        )}
      </div>

      <ChangePlanDialog
        isOpen={showChangePlanDialog}
        onClose={() => setShowChangePlanDialog(false)}
        currentPlan={currentPlanInfo}
        availablePlans={availablePlans}
        accountId={accountId}
        accountSlug={accountSlug}
        accountType={accountType}
      />
    </>
  );
}