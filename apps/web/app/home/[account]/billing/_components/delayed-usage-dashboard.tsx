'use client';

import { useState, useEffect } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { UsageDashboard } from './usage-dashboard';

interface DelayedUsageDashboardProps {
  accountId: string;
  delay?: number;
}

export function DelayedUsageDashboard({ accountId, delay = 1000 }: DelayedUsageDashboardProps) {
  const [shouldRender, setShouldRender] = useState(false);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShouldRender(true);
    }, delay);

    return () => clearTimeout(timer);
  }, [delay]);

  if (hasError) {
    return (
      <Alert variant="destructive">
        <ExclamationTriangleIcon className="h-4 w-4" />
        <AlertTitle>Usage Data Error</AlertTitle>
        <AlertDescription>
          There was an error loading usage data. Please refresh the page or contact support.
        </AlertDescription>
      </Alert>
    );
  }

  if (!shouldRender) {
    return <div>Loading usage data...</div>;
  }

  return <UsageDashboard accountId={accountId} />;
}