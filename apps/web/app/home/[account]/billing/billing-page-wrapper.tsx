import { Suspense } from 'react';
import { Spinner } from '@kit/ui/spinner';
import TeamAccountBillingPageContent from './page';

interface BillingPageWrapperProps {
  params: Promise<{ account: string }>;
}

function LoadingFallback() {
  return (
    <div className="flex h-96 items-center justify-center">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

export default function BillingPageWrapper({ params }: BillingPageWrapperProps) {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <TeamAccountBillingPageContent params={params} />
    </Suspense>
  );
}