'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

interface SubscriptionCheckWrapperProps {
  hasAccess: boolean;
  accountSlug: string;
  message?: string;
  status?: string;
  children: React.ReactNode;
}

export function SubscriptionCheckWrapper({
  hasAccess,
  accountSlug,
  message,
  status,
  children,
}: SubscriptionCheckWrapperProps) {
  const router = useRouter();

  useEffect(() => {
    if (!hasAccess) {
      const params = new URLSearchParams({
        restricted: 'true',
        status: status || 'none',
        message: message || 'You need an active subscription to access this feature',
      });
      
      router.replace(`/home/${accountSlug}/billing?${params.toString()}`);
    }
  }, [hasAccess, accountSlug, message, status, router]);

  if (!hasAccess) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="text-center">
          <p className="text-muted-foreground">Checking subscription status...</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}