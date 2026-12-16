'use client';

import { useState, useTransition, useEffect } from 'react';
import { CheckIcon, Cross2Icon, ReloadIcon } from '@radix-ui/react-icons';

import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { If } from '@kit/ui/if';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Textarea } from '@kit/ui/textarea';

import { 
  getPendingSubscriptionRequests, 
  getApprovedSubscriptionRequests,
  reviewSubscriptionRequest,
  activateSubscriptionRequest 
} from '~/home/[account]/billing/_lib/server/subscription-request-actions';

interface SubscriptionRequest {
  id: string;
  account: { name: string; slug: string };
  pricing_tier: { display_name: string; monthly_price: number; annual_price: number };
  plan_interval: 'month' | 'year';
  requested_at: string;
  requested_by: string; // User ID instead of requester object
  reviewed_at?: string | null;
  metadata: any;
}

export function SubscriptionRequestsList() {
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [approvedRequests, setApprovedRequests] = useState<SubscriptionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRequest, setSelectedRequest] = useState<SubscriptionRequest | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewAction, setReviewAction] = useState<'approve' | 'reject' | 'activate' | null>(null);
  const [pending, startTransition] = useTransition();

  const loadRequests = async () => {
    try {
      const [pendingData, approvedData] = await Promise.all([
        getPendingSubscriptionRequests({} as any),
        getApprovedSubscriptionRequests({} as any)
      ]);
      setRequests(pendingData as any);
      setApprovedRequests(approvedData as any);
    } catch (error) {
      toast.error('Failed to load subscription requests');
    } finally {
      setLoading(false);
    }
  };

  // Load requests on mount using useEffect instead of useState
  useEffect(() => {
    loadRequests();
  }, []);

  const handleReview = (request: SubscriptionRequest, action: 'approve' | 'reject' | 'activate') => {
    setSelectedRequest(request);
    setReviewAction(action);
    setReviewNotes('');
  };

  const submitReview = () => {
    if (!selectedRequest || !reviewAction) return;

    startTransition(async () => {
      try {
        if (reviewAction === 'activate') {
          await activateSubscriptionRequest({
            requestId: selectedRequest.id,
            subscriptionId: `sub_manual_${Date.now()}`, // Placeholder subscription ID
            notes: reviewNotes,
          });
          toast.success('Subscription activated successfully');
        } else {
          await reviewSubscriptionRequest({
            requestId: selectedRequest.id,
            status: reviewAction === 'approve' ? 'approved' : 'rejected',
            notes: reviewNotes,
          });
          toast.success(`Subscription request ${reviewAction}d`);
        }
        
        // Reload requests
        await loadRequests();
        
        // Close dialog
        setSelectedRequest(null);
        setReviewAction(null);
        setReviewNotes('');
      } catch (error) {
        toast.error('Failed to update subscription request');
      }
    });
  };

  if (loading) {
    return (
      <div className="flex justify-center p-8">
        <Spinner />
      </div>
    );
  }

  if (requests.length === 0 && approvedRequests.length === 0) {
    return (
      <div className="text-center p-8 text-muted-foreground">
        No subscription requests found
      </div>
    );
  }

  return (
    <>
      <div className="space-y-8">
        {/* Pending Requests */}
        {requests.length > 0 && (
          <div className="space-y-4">
            <div className="flex justify-between items-center">
              <h2 className="text-lg font-semibold">Pending Subscription Requests</h2>
              <Button 
                variant="outline" 
                size="sm"
                onClick={() => loadRequests()}
                disabled={loading}
              >
                <ReloadIcon className="h-4 w-4 mr-2" />
                Refresh
              </Button>
            </div>

            <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Account</TableHead>
              <TableHead>Plan</TableHead>
              <TableHead>Price</TableHead>
              <TableHead>Requested By</TableHead>
              <TableHead>Requested At</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.map((request) => {
              const price = request.plan_interval === 'month' 
                ? request.pricing_tier.monthly_price 
                : request.pricing_tier.annual_price;
                
              return (
                <TableRow key={request.id}>
                  <TableCell>
                    <div>
                      <div className="font-medium">{request.account.name}</div>
                      <div className="text-sm text-muted-foreground">
                        {request.account.slug}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div>
                      <div>{request.pricing_tier.display_name}</div>
                      <Badge variant="secondary" className="mt-1">
                        {request.plan_interval === 'month' ? 'Monthly' : 'Annual'}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    ${price.toLocaleString()}/{request.plan_interval === 'month' ? 'mo' : 'yr'}
                  </TableCell>
                  <TableCell>
                    <span className="text-xs text-muted-foreground">User ID: {request.requested_by.slice(0, 8)}...</span>
                  </TableCell>
                  <TableCell>
                    {new Date(request.requested_at).toLocaleDateString()}
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleReview(request, 'approve')}
                        disabled={pending}
                      >
                        <CheckIcon className="h-4 w-4 mr-1" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleReview(request, 'reject')}
                        disabled={pending}
                      >
                        <Cross2Icon className="h-4 w-4 mr-1" />
                        Reject
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
          </div>
        )}

        {/* Approved Requests Awaiting Activation */}
        {approvedRequests.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold">Approved Requests Awaiting Activation</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Price</TableHead>
                  <TableHead>Approved At</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvedRequests.map((request) => {
                  const price = request.plan_interval === 'month' 
                    ? request.pricing_tier.monthly_price 
                    : request.pricing_tier.annual_price;
                    
                  return (
                    <TableRow key={request.id}>
                      <TableCell>
                        <div>
                          <div className="font-medium">{request.account.name}</div>
                          <div className="text-sm text-muted-foreground">
                            {request.account.slug}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div>
                          <div>{request.pricing_tier.display_name}</div>
                          <Badge variant="secondary" className="mt-1">
                            {request.plan_interval === 'month' ? 'Monthly' : 'Annual'}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        ${price.toLocaleString()}/{request.plan_interval === 'month' ? 'mo' : 'yr'}
                      </TableCell>
                      <TableCell>
                        {new Date(request.reviewed_at || request.requested_at).toLocaleDateString()}
                      </TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="default"
                          onClick={() => handleReview(request, 'activate')}
                          disabled={pending}
                        >
                          <CheckIcon className="h-4 w-4 mr-1" />
                          Activate
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <Dialog 
        open={!!selectedRequest} 
        onOpenChange={(open) => {
          if (!open) {
            setSelectedRequest(null);
            setReviewAction(null);
            setReviewNotes('');
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reviewAction === 'approve' ? 'Approve' : reviewAction === 'reject' ? 'Reject' : 'Activate'} Subscription Request
            </DialogTitle>
            <DialogDescription>
              {reviewAction === 'activate' ? (
                <>
                  You are about to activate the subscription for{' '}
                  <strong>{selectedRequest?.account.name}</strong> -{' '}
                  {selectedRequest?.pricing_tier.display_name} plan.
                  This will start the billing cycle.
                </>
              ) : (
                <>
                  You are about to {reviewAction} the subscription request for{' '}
                  <strong>{selectedRequest?.account.name}</strong> -{' '}
                  {selectedRequest?.pricing_tier.display_name} plan.
                </>
              )}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <label htmlFor="notes" className="text-sm font-medium">
                Notes (optional)
              </label>
              <Textarea
                id="notes"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Add any notes about this decision..."
                className="mt-1"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedRequest(null);
                setReviewAction(null);
                setReviewNotes('');
              }}
              disabled={pending}
            >
              Cancel
            </Button>
            <Button
              variant={reviewAction === 'reject' ? 'destructive' : 'default'}
              onClick={submitReview}
              disabled={pending}
            >
              <If condition={pending}>
                <Spinner className="h-4 w-4 mr-2" />
              </If>
              {reviewAction === 'approve' ? 'Approve' : reviewAction === 'reject' ? 'Reject' : 'Activate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}