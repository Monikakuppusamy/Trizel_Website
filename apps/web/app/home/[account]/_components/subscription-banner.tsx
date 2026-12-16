import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';
import Link from 'next/link';
import { Trans } from '@kit/ui/trans';

interface SubscriptionBannerProps {
  accountSlug: string;
  message?: string;
  showBillingLink?: boolean;
}

export function SubscriptionBanner({
  accountSlug,
  message = 'You need an active subscription to access all features',
  showBillingLink = true,
}: SubscriptionBannerProps) {
  return (
    <Alert variant="warning" className="mb-6">
      <ExclamationTriangleIcon className="h-4 w-4" />
      <AlertTitle>
        <Trans i18nKey="teams:subscription.required.title" />
      </AlertTitle>
      <AlertDescription className="space-y-2">
        <p>{message}</p>
        {showBillingLink && (
          <div className="mt-2">
            <Button asChild size="sm">
              <Link href={`/home/${accountSlug}/billing`}>
                <Trans i18nKey="teams:subscription.required.viewPlans" />
              </Link>
            </Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}