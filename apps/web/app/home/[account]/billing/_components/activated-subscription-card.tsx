import { CheckCircledIcon, CalendarIcon } from '@radix-ui/react-icons';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';

interface ActivatedSubscriptionCardProps {
  request: {
    id: string;
    status: string;
    requested_at: string;
    plan_interval: 'month' | 'year';
    reviewed_at: string | null;
    activated_at: string | null;
    subscription_id: string | null;
    metadata: {
      planName: string;
      price: number;
      planId?: string;
      activation_notes?: string;
    };
    pricing_tier?: {
      display_name: string;
      monthly_price: number;
      annual_price: number;
    };
  };
}

export function ActivatedSubscriptionCard({ request }: ActivatedSubscriptionCardProps) {
  const interval = request.plan_interval === 'month' ? 'month' : 'year';
  const intervalText = request.plan_interval === 'month' ? 'Monthly' : 'Annual';
  const planName = request.pricing_tier?.display_name || request.metadata.planName;
  const price = request.plan_interval === 'month' 
    ? (request.pricing_tier?.monthly_price || request.metadata.price)
    : (request.pricing_tier?.annual_price || request.metadata.price);
  
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>Active Subscription</CardTitle>
          <Badge variant="default" className="bg-green-500">
            <CheckCircledIcon className="h-3 w-3 mr-1" />
            Active
          </Badge>
        </div>
        <CardDescription>
          Your subscription is active and billing has been set up
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-sm text-muted-foreground">Plan</p>
            <p className="font-medium">{planName} ({intervalText})</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Price</p>
            <p className="font-medium">${price.toLocaleString()}/{interval}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Activated On</p>
            <p className="font-medium">
              {request.activated_at 
                ? new Date(request.activated_at).toLocaleDateString()
                : 'Recently activated'}
            </p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Subscription ID</p>
            <p className="font-medium text-sm font-mono">
              {request.subscription_id || 'Processing...'}
            </p>
          </div>
        </div>
        
        <Alert className="bg-green-50 dark:bg-green-950 border-green-200 dark:border-green-800">
          <CheckCircledIcon className="h-4 w-4 text-green-600 dark:text-green-400" />
          <AlertTitle className="text-green-800 dark:text-green-200">Subscription Active</AlertTitle>
          <AlertDescription className="text-green-700 dark:text-green-300">
            <ul className="mt-2 space-y-1 text-sm">
              <li>• You now have full access to all {planName} features</li>
              <li>• Your next billing date is {getNextBillingDate(request.activated_at, interval)}</li>
              <li>• You can manage your subscription settings from this page</li>
              <li>• For billing inquiries, please contact our support team</li>
            </ul>
          </AlertDescription>
        </Alert>

        {request.metadata.activation_notes && (
          <div className="pt-2 border-t">
            <p className="text-sm text-muted-foreground">Activation Notes</p>
            <p className="text-sm mt-1">{request.metadata.activation_notes}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function getNextBillingDate(activatedAt: string | null, interval: 'month' | 'year'): string {
  if (!activatedAt) return 'in one ' + interval;
  
  const activationDate = new Date(activatedAt);
  const nextBillingDate = new Date(activationDate);
  
  if (interval === 'month') {
    nextBillingDate.setMonth(nextBillingDate.getMonth() + 1);
  } else {
    nextBillingDate.setFullYear(nextBillingDate.getFullYear() + 1);
  }
  
  return nextBillingDate.toLocaleDateString();
}