'use client';

import { useState, useEffect } from 'react';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { ExclamationTriangleIcon } from '@radix-ui/react-icons';
import { CustomerUsageDashboard } from '../../usage/_components/customer-usage-dashboard';

interface DelayedCustomerUsageDashboardProps {
  accountSlug: string;
  delay?: number;
}

export function DelayedCustomerUsageDashboard({ 
  accountSlug, 
  delay = 1500 
}: DelayedCustomerUsageDashboardProps) {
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
        <AlertTitle>Detailed Usage Data Error</AlertTitle>
        <AlertDescription>
          There was an error loading detailed usage data. Please refresh the page or contact support.
        </AlertDescription>
      </Alert>
    );
  }

  if (!shouldRender) {
    return <div>Loading detailed usage data...</div>;
  }

  return <CustomerUsageDashboard accountSlug={accountSlug} />;
}