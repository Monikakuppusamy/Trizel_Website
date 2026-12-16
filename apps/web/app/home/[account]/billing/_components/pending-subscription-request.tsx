'use client';

import { CheckCircledIcon } from '@radix-ui/react-icons';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Trans } from '@kit/ui/trans';
import { Button } from '@kit/ui/button';
import Link from 'next/link';
import { useParams } from 'next/navigation';

interface PendingSubscriptionRequestProps {
  request: {
    id: string;
    status: string;
    requested_at: string;
    plan_interval: 'month' | 'year';
    metadata: {
      planName: string;
      price: number;
      planId?: string;
    };
  };
}

export function PendingSubscriptionRequest({ request }: PendingSubscriptionRequestProps) {
  const params = useParams();
  const account = params.account as string;
  const interval = request.plan_interval === 'month' ? 'month' : 'year';
  const intervalText = request.plan_interval === 'month' ? 'monthly' : 'yearly';
  
  return (
    <Alert>
      <CheckCircledIcon className="h-4 w-4" />
      <AlertTitle>
        Subscription Request Pending
      </AlertTitle>
      <AlertDescription>
        <p>
          You have submitted a request for the <strong>{request.metadata.planName}</strong> plan 
          (${request.metadata.price.toLocaleString()}/{interval}) on {new Date(request.requested_at).toLocaleDateString()}.
        </p>
        <p className="mt-2">
          Your {intervalText} subscription request is currently under review. You will be notified once it&apos;s approved.
        </p>
        <div className="mt-4 flex items-center gap-4">
          <Button asChild size="sm" variant="outline">
            <Link href={`/home/${account}/subscription-status`}>
              View Request Status
            </Link>
          </Button>
          <span className="text-sm text-muted-foreground">
            Track all your subscription requests and history
          </span>
        </div>
      </AlertDescription>
    </Alert>
  );
}