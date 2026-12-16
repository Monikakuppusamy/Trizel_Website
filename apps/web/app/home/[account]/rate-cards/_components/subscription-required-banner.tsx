import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';
import Link from 'next/link';
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';

interface SubscriptionRequiredBannerProps {
  accountSlug: string;
}

export function SubscriptionRequiredBanner({ accountSlug }: SubscriptionRequiredBannerProps) {
  return (
    <Alert variant="warning" className="mb-6">
      <ExclamationTriangleIcon className="h-4 w-4" />
      <AlertTitle>
        <Trans i18nKey="teams:subscription.required.title" />
      </AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <p>
          <Trans i18nKey="teams:subscription.required.description" />
        </p>
        <div className="mt-2">
          <Button asChild variant="default" size="sm">
            <Link href={`/home/${accountSlug}/billing`}>
              <Trans i18nKey="teams:subscription.required.action" />
            </Link>
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}