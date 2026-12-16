'use client';

import { useState, useTransition } from 'react';
import { CheckCircle, XCircle, MessageSquare } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Badge } from '@kit/ui/badge';

import { processApprovalResponseAction } from '../../_lib/server/approval-actions';

interface ApprovalActionBarProps {
  approvalRequest: any;
  invoiceNumber: string;
  onComplete?: () => void;
}

export function ApprovalActionBar({ 
  approvalRequest, 
  invoiceNumber,
  onComplete 
}: ApprovalActionBarProps) {
  const [responseNotes, setResponseNotes] = useState('');
  const [showNotesField, setShowNotesField] = useState(false);
  const [isPending, startTransition] = useTransition();

  const handleResponse = async (approved: boolean) => {
    startTransition(async () => {
      try {
        await processApprovalResponseAction({
          approvalId: approvalRequest.id,
          approved,
          responseNotes: responseNotes || undefined,
        });

        toast.success(
          approved 
            ? 'Invoice approval granted' 
            : 'Invoice approval rejected'
        );

        // Reload the page to show updated status
        if (onComplete) {
          onComplete();
        } else {
          window.location.reload();
        }
      } catch (error) {
        toast.error('Failed to process approval response');
        console.error('Error processing approval:', error);
      }
    });
  };

  const getApprovalTypeLabel = () => {
    switch (approvalRequest.approval_type) {
      case 'discrepancy_resolution':
        return 'Discrepancy Resolution Request';
      case 'invoice_approval':
        return 'Invoice Approval Request';
      case 'status_change':
        return 'Status Change Request';
      default:
        return 'Approval Request';
    }
  };

  const getApprovalContext = () => {
    const context = approvalRequest.approval_context || {};
    
    if (approvalRequest.approval_type === 'discrepancy_resolution') {
      return (
        <div className="text-sm space-y-1">
          <p>Discrepancy Amount: <span className="font-medium">${context.discrepancy_amount?.toFixed(2) || '0.00'}</span></p>
          <p>Resolution Type: <span className="font-medium">{context.resolution_type || 'N/A'}</span></p>
        </div>
      );
    }
    
    if (approvalRequest.approval_type === 'invoice_approval') {
      return (
        <div className="text-sm space-y-1">
          <p>Invoice Total: <span className="font-medium">${context.total_amount?.toFixed(2) || '0.00'}</span></p>
          <p>Status Change: <span className="font-medium">{context.current_status || 'N/A'} → {context.new_status || 'N/A'}</span></p>
        </div>
      );
    }
    
    return null;
  };

  return (
    <Card className="w-full bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
      <CardContent className="pt-6">
        <div className="space-y-4">
          <div className="flex items-start justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-semibold">{getApprovalTypeLabel()}</h3>
                <Badge variant="secondary">Pending Your Approval</Badge>
              </div>
              
              <p className="text-sm text-muted-foreground">
                You have been requested to approve invoice <span className="font-medium">{invoiceNumber}</span>
              </p>
              
              {approvalRequest.message && (
                <div className="mt-2 p-3 bg-white dark:bg-slate-900 rounded-lg border">
                  <p className="text-sm italic">&quot;{approvalRequest.message}&quot;</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    - Requested by {approvalRequest.requester?.raw_user_meta_data?.full_name || approvalRequest.requester?.email || 'Team Member'}
                  </p>
                </div>
              )}
              
              {getApprovalContext()}
            </div>
          </div>

          {showNotesField && (
            <div className="space-y-2">
              <Label htmlFor="response-notes">Add a note (optional)</Label>
              <Textarea
                id="response-notes"
                placeholder="Provide additional context for your decision..."
                value={responseNotes}
                onChange={(e) => setResponseNotes(e.target.value)}
                rows={3}
                disabled={isPending}
              />
            </div>
          )}

          <div className="flex items-center gap-3">
            <Button
              onClick={() => handleResponse(true)}
              disabled={isPending}
              className="flex-1"
            >
              {isPending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Processing...
                </>
              ) : (
                <>
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Approve
                </>
              )}
            </Button>
            
            <Button
              onClick={() => handleResponse(false)}
              variant="destructive"
              disabled={isPending}
              className="flex-1"
            >
              {isPending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Processing...
                </>
              ) : (
                <>
                  <XCircle className="mr-2 h-4 w-4" />
                  Reject
                </>
              )}
            </Button>
            
            <Button
              onClick={() => setShowNotesField(!showNotesField)}
              variant="outline"
              size="icon"
              disabled={isPending}
            >
              <MessageSquare className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}