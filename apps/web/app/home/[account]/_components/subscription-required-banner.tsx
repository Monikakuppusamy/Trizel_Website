import { AlertCircle, CreditCard } from 'lucide-react';
import Link from 'next/link';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { SubscriptionStatus } from '~/lib/server/subscription-status';

interface SubscriptionRequiredBannerProps {
  status: SubscriptionStatus;
  message: string;
  accountSlug: string;
  isFullPage?: boolean;
}

export function SubscriptionRequiredBanner({
  status,
  message,
  accountSlug,
  isFullPage = false
}: SubscriptionRequiredBannerProps) {
  const statusConfig = {
    pending_activation: {
      title: 'Subscription Pending Activation',
      variant: 'warning' as const,
      badgeVariant: 'outline' as const,
      icon: CreditCard,
      action: 'Complete Payment'
    },
    pending_approval: {
      title: 'Subscription Pending Approval',
      variant: 'default' as const,
      badgeVariant: 'secondary' as const,
      icon: AlertCircle,
      action: 'View Status'
    },
    rejected: {
      title: 'Subscription Request Rejected',
      variant: 'destructive' as const,
      badgeVariant: 'destructive' as const,
      icon: AlertCircle,
      action: 'Contact Support'
    },
    none: {
      title: 'No Active Subscription',
      variant: 'default' as const,
      badgeVariant: 'secondary' as const,
      icon: CreditCard,
      action: 'Subscribe Now'
    },
    cancelled: {
      title: 'Subscription Cancelled',
      variant: 'destructive' as const,
      badgeVariant: 'destructive' as const,
      icon: AlertCircle,
      action: 'Reactivate'
    }
  };

  const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.none;
  const Icon = config.icon;

  if (isFullPage) {
    return (
      <div className="flex items-center justify-center min-h-[400px] p-8">
        <Card className="max-w-lg w-full">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Icon className="h-5 w-5" />
                {config.title}
              </CardTitle>
              <Badge variant={config.badgeVariant}>
                {status.replace('_', ' ').toUpperCase()}
              </Badge>
            </div>
            <CardDescription>{message}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <p className="text-sm text-muted-foreground">
                To access all features including rate card management, customer management, 
                and team collaboration, you need an active subscription.
              </p>
              <div className="flex justify-end">
                <Button asChild>
                  <Link href={`/home/${accountSlug}/billing`}>
                    {config.action}
                  </Link>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <Alert variant={config.variant} className="mb-6">
      <Icon className="h-4 w-4" />
      <AlertTitle>{config.title}</AlertTitle>
      <AlertDescription className="mt-2">
        <div className="flex items-center justify-between">
          <span>{message}</span>
          <Button variant="outline" size="sm" asChild className="ml-4">
            <Link href={`/home/${accountSlug}/billing`}>
              {config.action}
            </Link>
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}