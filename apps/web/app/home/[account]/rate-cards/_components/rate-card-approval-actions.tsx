'use client';

import { useState, useTransition } from 'react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import { Check, X, MessageSquare } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import { processRateCardApprovalByIdAction } from '../_lib/server/rate-card-vendor-actions';
import { useRouter } from 'next/navigation';
import { RateCardReviewDialog } from './rate-card-review-dialog';

interface RateCardApprovalActionsProps {
  rateCardId: string;
  accountId: string;
  approvals: Array<{
    id: string;
    // Whether the signed-in user may decide this row in the app. Set on the server: the approver's user id never reaches the browser.
    can_decide_in_app?: boolean;
    approver_email: string;
    approval_status: string;
    approval_sequence: number;
    is_final_approver: boolean;
    created_at?: string;
  }>;
  currentUserEmail: string;
  approvalStatus: string;
}

export function RateCardApprovalActions({ 
  rateCardId,
  accountId,
  approvals,
  currentUserEmail,
  approvalStatus,
}: RateCardApprovalActionsProps) {
  const router = useRouter();
  const [comments, setComments] = useState('');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [currentAction, setCurrentAction] = useState<'approve' | 'reject' | null>(null);
  const [isPending, startTransition] = useTransition();
  
  // Find if there are any pending approvals
  const pendingApprovals = approvals.filter(a => a.approval_status === 'pending');
  
  // The current user's LIVE approval rows: pending, and the newest first when a card that was submitted
  // again keeps decided rows of earlier rounds for the same email (those are history, never the user's row).
  const newestFirst = (a: (typeof approvals)[number], b: (typeof approvals)[number]) =>
    b.approval_sequence - a.approval_sequence ||
    (b.created_at ?? '').localeCompare(a.created_at ?? '');

  // Only the approver the row names (by user id) can decide it in the app: the server action checks the
  // same thing, and holding rate_cards.approve on the account is not enough. The server says which rows
  // are the user's (can_decide_in_app); the browser never holds the approvers' user ids.
  const userApproval = approvals
    .filter(a => a.approval_status === 'pending' && a.can_decide_in_app === true)
    .sort(newestFirst)[0];

  // A row that names this person by email only (an approver who had no account when the card was
  // submitted) cannot be decided in the app. Say so, and point to the emailed link, instead of showing
  // buttons that would only fail.
  const emailOnlyApproval = !userApproval
    ? approvals
        .filter(a =>
          a.approval_status === 'pending' &&
          !a.can_decide_in_app &&
          !!currentUserEmail &&
          a.approver_email?.toLowerCase() === currentUserEmail.toLowerCase())
        .sort(newestFirst)[0]
    : undefined;

  if (!userApproval && !emailOnlyApproval) {
    return null;
  }

  const handleAction = (action: 'approve' | 'reject') => {
    setCurrentAction(action);
    setDialogOpen(true);
  };

  const handleSubmit = () => {
    if (!currentAction || !userApproval) return;

    // The user's own approval row
    const approvalToUse = userApproval;

    startTransition(async () => {
      try {
        const result = await processRateCardApprovalByIdAction({
          approval_id: approvalToUse.id,
          action: currentAction,
          comments: comments || undefined,
        });

        if (result.success) {
          toast.success(
            currentAction === 'approve' 
              ? 'Rate card approved successfully' 
              : 'Rate card rejected'
          );
          setDialogOpen(false);
          setComments('');
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to process approval');
        }
      } catch (error) {
        console.error('Error processing approval:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };

  // Only show if rate card is pending approval, submitted or under review
  if (approvalStatus !== 'pending_approval' && approvalStatus !== 'submitted' && approvalStatus !== 'under_review') {
    return null;
  }

  if (!userApproval) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Approval Required</CardTitle>
          <CardDescription>
            This rate card is waiting for your decision. Please use the link in the approval email
            you were sent to approve or reject it. It cannot be decided from this screen.
          </CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Approval Required</CardTitle>
        <CardDescription>
          This rate card requires your approval. You are approver #{userApproval.approval_sequence}
          {userApproval.is_final_approver && ' (Final Approver)'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center gap-2">
          <Badge variant="warning">Pending Approval</Badge>
          {pendingApprovals.length > 0 && (
            <span className="text-sm text-muted-foreground">
              ({pendingApprovals.length} approver{pendingApprovals.length > 1 ? 's' : ''} pending)
            </span>
          )}
        </div>
        
        <div className="flex gap-3">
          <RateCardReviewDialog
            rateCardId={rateCardId}
            accountId={accountId}
            trigger={
              <Button variant="outline" disabled={isPending}>
                <MessageSquare className="mr-2 h-4 w-4" />
                Review
              </Button>
            }
          />
          
          <Button
            onClick={() => handleAction('approve')}
            disabled={isPending}
            className="flex-1"
          >
            <Check className="mr-2 h-4 w-4" />
            Approve
          </Button>
          
          <Button
            onClick={() => handleAction('reject')}
            disabled={isPending}
            variant="destructive"
            className="flex-1"
          >
            <X className="mr-2 h-4 w-4" />
            Reject
          </Button>
        </div>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {currentAction === 'approve' ? 'Approve' : 'Reject'} Rate Card
              </DialogTitle>
              <DialogDescription>
                Please provide your comments for this {currentAction === 'approve' ? 'approval' : 'rejection'}.
              </DialogDescription>
            </DialogHeader>
            
            <div className="space-y-4 py-4">
              <div className="space-y-2">
                <Label htmlFor="comments">
                  Comments {currentAction === 'reject' ? '(Required)' : '(Optional)'}
                </Label>
                <Textarea
                  id="comments"
                  placeholder={
                    currentAction === 'approve' 
                      ? "Add any comments about your approval..."
                      : "Please explain why you are rejecting this rate card..."
                  }
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  rows={4}
                  disabled={isPending}
                />
              </div>
            </div>
            
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setDialogOpen(false)}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={isPending || (currentAction === 'reject' && !comments)}
                variant={currentAction === 'approve' ? 'default' : 'destructive'}
              >
                {currentAction === 'approve' ? 'Confirm Approval' : 'Confirm Rejection'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}