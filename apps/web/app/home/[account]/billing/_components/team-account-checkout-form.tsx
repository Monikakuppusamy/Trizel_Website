'use client';

import { useTransition } from 'react';

import { useParams } from 'next/navigation';

import { BillingConfig } from '@kit/billing';
import { PlanPicker } from '@kit/billing-gateway/components';
import { Database } from '~/lib/database.types';
import { useAppEvents } from '@kit/shared/events';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Trans } from '@kit/ui/trans';
import { toast } from '@kit/ui/sonner';

import { createSubscriptionRequest } from '../_lib/server/subscription-request-actions';

export function TeamAccountCheckoutForm(params: {
  accountId: string;
  customerId: string | null | undefined;
  accountType: string | null;
  billingConfig: BillingConfig;
}) {
  const routeParams = useParams();
  const [pending, startTransition] = useTransition();
  const appEvents = useAppEvents();

  // only allow trial if the user is not already a customer
  const canStartTrial = !params.customerId;

  // Otherwise, render the plan picker component
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <Trans i18nKey={'billing:manageTeamPlan'} />
        </CardTitle>

        <CardDescription>
          <Trans i18nKey={'billing:manageTeamPlanDescription'} />
        </CardDescription>
      </CardHeader>

      <CardContent>
        <PlanPicker
          pending={pending}
          config={params.billingConfig}
          canStartTrial={canStartTrial}
          onSubmit={({ planId, productId }) => {
            startTransition(async () => {
              const slug = routeParams.account as string;

              appEvents.emit({
                type: 'checkout.started',
                payload: {
                  planId,
                  account: slug,
                },
              });

              try {
                // Instead of creating a Stripe session, submit for approval
                const result = await createSubscriptionRequest({
                  planId,
                  productId,
                  slug,
                  accountId: params.accountId,
                });

                toast.success(result.message);
                
                // Refresh the page to show the pending request status
                setTimeout(() => {
                  window.location.reload();
                }, 1500); // Give time for the toast to be visible
              } catch (error) {
                toast.error(error instanceof Error ? error.message : 'Failed to submit subscription request');
              }
            });
          }}
        />
      </CardContent>
    </Card>
  );
}
