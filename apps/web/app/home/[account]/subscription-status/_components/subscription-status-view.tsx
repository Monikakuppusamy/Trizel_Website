import { use } from 'react';

import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@kit/ui/table';
import { Button } from '@kit/ui/button';
import { 
  CheckCircle, 
  XCircle, 
  Clock, 
  Ban,
  DollarSign,
  Calendar,
  User
} from 'lucide-react';

import { getSubscriptionRequests } from '../_lib/server/get-subscription-requests';
import { CancelRequestButton } from './cancel-request-button';
import { formatDistanceToNow } from 'date-fns';

interface SubscriptionStatusViewProps {
  accountSlug: string;
}

export async function SubscriptionStatusView({ 
  accountSlug 
}: SubscriptionStatusViewProps) {
  const { getTeamAccountBySlug } = await import('~/lib/server/team-accounts/queries');
  const { data: account } = await getTeamAccountBySlug(accountSlug);

  if (!account) {
    return <div>Account not found</div>;
  }

  const requests = await getSubscriptionRequests(account.id);

  // Separate requests by status
  const pendingRequests = requests.filter(r => r.status === 'pending');
  const completedRequests = requests.filter(r => r.status !== 'pending');

  return (
    <div className="space-y-6">
      {/* Pending Requests */}
      <If condition={pendingRequests.length > 0}>
        <Card>
          <CardHeader>
            <CardTitle>
              <Trans i18nKey="teams:subscription.status.pendingRequests" />
            </CardTitle>
            <CardDescription>
              <Trans i18nKey="teams:subscription.status.pendingDescription" />
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {pendingRequests.map((request) => (
                <RequestCard 
                  key={request.id} 
                  request={request}
                  showCancel={true}
                />
              ))}
            </div>
          </CardContent>
        </Card>
      </If>

      {/* Request History */}
      <Card>
        <CardHeader>
          <CardTitle>
            <Trans i18nKey="teams:subscription.status.requestHistory" />
          </CardTitle>
          <CardDescription>
            <Trans i18nKey="teams:subscription.status.historyDescription" />
          </CardDescription>
        </CardHeader>
        <CardContent>
          <If condition={completedRequests.length > 0} fallback={
            <p className="text-muted-foreground text-center py-8">
              <Trans i18nKey="teams:subscription.status.noHistory" />
            </p>
          }>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <Trans i18nKey="teams:subscription.status.plan" />
                    </TableHead>
                    <TableHead>
                      <Trans i18nKey="teams:subscription.status.requestedBy" />
                    </TableHead>
                    <TableHead>
                      <Trans i18nKey="teams:subscription.status.requestDate" />
                    </TableHead>
                    <TableHead>
                      <Trans i18nKey="teams:subscription.status.status" />
                    </TableHead>
                    <TableHead>
                      <Trans i18nKey="teams:subscription.status.reviewedBy" />
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {completedRequests.map((request) => (
                    <TableRow key={request.id}>
                      <TableCell className="font-medium">
                        {request.pricing_tier?.display_name || request.pricing_tier?.tier_name}
                        <span className="text-muted-foreground text-sm ml-2">
                          ({request.plan_interval === 'month' ? 'Monthly' : 'Annual'})
                        </span>
                      </TableCell>
                      <TableCell>
                        {request.requester?.email}
                      </TableCell>
                      <TableCell>
                        {new Date((request as any).requested_at as string).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={(request.status || '') as any} />
                      </TableCell>
                      <TableCell>
                        <If condition={request.reviewer}>
                          <div className="text-sm">
                            <div>{request.reviewer?.email}</div>
                            <If condition={request.reviewed_at}>
                              <div className="text-muted-foreground">
                                {new Date(request.reviewed_at!).toLocaleDateString()}
                              </div>
                            </If>
                          </div>
                        </If>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </If>
        </CardContent>
      </Card>
    </div>
  );
}

function RequestCard({ 
  request, 
  showCancel = false 
}: { 
  request: any;
  showCancel?: boolean;
}) {
  const planPrice = request.plan_interval === 'month' 
    ? request.pricing_tier?.monthly_price 
    : request.pricing_tier?.annual_price;

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-start justify-between">
          <div className="space-y-3 flex-1">
            <div className="flex items-center gap-3">
              <h3 className="text-lg font-semibold">
                {request.pricing_tier?.display_name || request.pricing_tier?.tier_name}
              </h3>
              <StatusBadge status={request.status} />
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">
                  ${planPrice}/{request.plan_interval === 'month' ? 'mo' : 'yr'}
                </span>
              </div>
              
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">
                  Requested by {request.requester?.email}
                </span>
              </div>
              
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span className="text-muted-foreground">
                  {formatDistanceToNow(new Date(request.requested_at), { addSuffix: true })}
                </span>
              </div>
            </div>

            <If condition={request.review_notes}>
              <div className="mt-3 p-3 bg-muted rounded-md">
                <p className="text-sm font-medium mb-1">
                  <Trans i18nKey="teams:subscription.status.reviewNotes" />:
                </p>
                <p className="text-sm text-muted-foreground">{request.review_notes}</p>
              </div>
            </If>
          </div>

          <If condition={showCancel && request.status === 'pending'}>
            <CancelRequestButton requestId={request.id} />
          </If>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const config = {
    pending: {
      label: <Trans i18nKey="teams:subscription.status.pending" />,
      icon: Clock,
      variant: 'warning' as const,
    },
    approved: {
      label: <Trans i18nKey="teams:subscription.status.approved" />,
      icon: CheckCircle,
      variant: 'success' as const,
    },
    rejected: {
      label: <Trans i18nKey="teams:subscription.status.rejected" />,
      icon: XCircle,
      variant: 'destructive' as const,
    },
    cancelled: {
      label: <Trans i18nKey="teams:subscription.status.cancelled" />,
      icon: Ban,
      variant: 'secondary' as const,
    },
  };

  const { label, icon: Icon, variant } = config[status as keyof typeof config] || config.pending;

  return (
    <Badge variant={variant} className="gap-1">
      <Icon className="h-3 w-3" />
      {label}
    </Badge>
  );
}