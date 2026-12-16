import { CheckCircledIcon, ClockIcon } from '@radix-ui/react-icons';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';

interface ApprovedSubscriptionCardProps {
  request: {
    id: string;
    status: string;
    requested_at: string;
    plan_interval: 'month' | 'year';
    reviewed_at: string | null;
    metadata: {
      planName: string;
      price: number;
      planId?: string;
    };
    pricing_tier?: {
      display_name: string;
      monthly_price: number;
      annual_price: number;
    };
  };
}

export function ApprovedSubscriptionCard({ request }: ApprovedSubscriptionCardProps) {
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
            Approved
          </Badge>
        </div>
        <CardDescription>
          Your subscription has been approved and will be processed by our billing team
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
            <p className="text-sm text-muted-foreground">Approved On</p>
            <p className="font-medium">
              {request.reviewed_at 
                ? new Date(request.reviewed_at).toLocaleDateString()
                : 'Recently approved'}
            </p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Status</p>
            <div className="flex items-center gap-2">
              <ClockIcon className="h-4 w-4 text-orange-500" />
              <p className="font-medium text-sm">Pending Activation</p>
            </div>
          </div>
        </div>
        
        <Alert>
          <CheckCircledIcon className="h-4 w-4" />
          <AlertTitle>Next Steps</AlertTitle>
          <AlertDescription>
            <ul className="mt-2 space-y-1 text-sm">
              <li>• Our billing team will process your subscription within 24-48 hours</li>
              <li>• You&apos;ll receive an email confirmation once your subscription is active</li>
              <li>• Your billing cycle will start from the activation date</li>
              <li>• For immediate assistance, please contact support</li>
            </ul>
          </AlertDescription>
        </Alert>
      </CardContent>
    </Card>
  );
}