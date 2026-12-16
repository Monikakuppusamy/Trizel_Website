'use client';

import { useState, useTransition } from 'react';
import { CheckCircle, XCircle, FileText, DollarSign } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';

// Removed processApprovalResponseAction import - now using API route

interface ApprovalRequest {
  id: string;
  approval_type: string;
  approval_context: {
    invoice_number?: string;
    total_amount?: number;
    discrepancy_amount?: number;
    current_status?: string;
    new_status?: string;
    discrepancy_id?: string;
    line_item_description?: string;
    resolution_details?: {
      type?: string;
      resolution_type?: string;
      amount?: number;
      notes?: string;
    };
  };
  message?: string;
  magic_token: string;
  invoice: {
    id: string;
    invoice_number: string;
    total_amount: number;
    currency: {
      code: string;
      symbol: string;
    };
  };
}

interface ApprovalResponseFormProps {
  approvalRequest: ApprovalRequest;
}

export function ApprovalResponseForm({ approvalRequest }: ApprovalResponseFormProps) {
  const [responseNotes, setResponseNotes] = useState('');
  const [isPending, startTransition] = useTransition();
  const [hasResponded, setHasResponded] = useState(false);
  const [response, setResponse] = useState<'approved' | 'rejected' | null>(null);

  const handleResponse = (approved: boolean) => {
    startTransition(async () => {
      try {
        const response = await fetch('/api/approve', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            token: approvalRequest.magic_token,
            approved,
            responseNotes,
          }),
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error || 'Failed to process approval');
        }

        setHasResponded(true);
        setResponse(approved ? 'approved' : 'rejected');
        toast.success(`Successfully ${approved ? 'approved' : 'rejected'} the request`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to process your response. Please try again.');
        console.error('Error processing approval:', error);
      }
    });
  };

  const getApprovalTypeLabel = () => {
    switch (approvalRequest.approval_type) {
      case 'discrepancy_resolution':
        return 'Discrepancy Resolution';
      case 'invoice_approval':
        return 'Invoice Approval';
      case 'status_change':
        return 'Status Change';
      default:
        return 'Approval';
    }
  };

  const formatCurrency = (amount: number) => {
    return `${approvalRequest.invoice.currency.symbol}${amount.toFixed(2)}`;
  };

  if (hasResponded) {
    return (
      <Card className="max-w-md w-full">
        <CardHeader className="text-center">
          {response === 'approved' ? (
            <CheckCircle className="h-16 w-16 text-green-500 mx-auto mb-4" />
          ) : (
            <XCircle className="h-16 w-16 text-red-500 mx-auto mb-4" />
          )}
          <CardTitle>Response Submitted</CardTitle>
          <CardDescription>
            You have successfully {response} this request.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-center">
          <p className="text-sm text-muted-foreground">
            Thank you for your response. The requester has been notified.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="max-w-2xl w-full">
      <CardHeader>
        <div className="flex items-center gap-2 mb-2">
          <FileText className="h-5 w-5" />
          <Badge variant="outline">{getApprovalTypeLabel()}</Badge>
        </div>
        <CardTitle>Approval Request</CardTitle>
        <CardDescription>
          Invoice #{approvalRequest.invoice.invoice_number}
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-6">
        {/* Invoice Details */}
        <div className="rounded-lg border p-4 space-y-2">
          <h3 className="font-medium flex items-center gap-2">
            <DollarSign className="h-4 w-4" />
            Invoice Details
          </h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-muted-foreground">Invoice Number</p>
              <p className="font-medium">{approvalRequest.invoice.invoice_number}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Total Amount</p>
              <p className="font-medium">{formatCurrency(approvalRequest.invoice.total_amount)}</p>
            </div>
          </div>
        </div>

        {/* Approval Context */}
        <div className="rounded-lg bg-muted p-4 space-y-2">
          <h3 className="font-medium">Request Details</h3>
          
          {approvalRequest.message && (
            <div className="mb-3">
              <p className="text-sm text-muted-foreground">Message from requester:</p>
              <p className="text-sm italic">{approvalRequest.message}</p>
            </div>
          )}

          <div className="text-sm space-y-1">
            {approvalRequest.approval_type === 'discrepancy_resolution' && (
              <>
                <p>
                  <span className="text-muted-foreground">Discrepancy Amount:</span>{' '}
                  <span className="font-medium">
                    {formatCurrency(approvalRequest.approval_context.discrepancy_amount || 0)}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">Resolution Type:</span>{' '}
                  <span className="font-medium">
                    {approvalRequest.approval_context.resolution_details?.resolution_type?.replace('_', ' ') || 'N/A'}
                  </span>
                </p>
                {approvalRequest.approval_context.resolution_details?.notes && (
                  <p>
                    <span className="text-muted-foreground">Resolution Notes:</span>{' '}
                    <span className="font-medium">
                      {approvalRequest.approval_context.resolution_details.notes}
                    </span>
                  </p>
                )}
              </>
            )}
            
            {approvalRequest.approval_type === 'invoice_approval' && (
              <>
                <p>
                  <span className="text-muted-foreground">Current Status:</span>{' '}
                  <span className="font-medium capitalize">
                    {approvalRequest.approval_context.current_status || 'N/A'}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">New Status:</span>{' '}
                  <span className="font-medium capitalize">
                    {approvalRequest.approval_context.new_status || 'N/A'}
                  </span>
                </p>
              </>
            )}
            
            {approvalRequest.approval_type === 'status_change' && (
              <>
                <p>
                  <span className="text-muted-foreground">From:</span>{' '}
                  <span className="font-medium capitalize">
                    {approvalRequest.approval_context.current_status || 'N/A'}
                  </span>
                </p>
                <p>
                  <span className="text-muted-foreground">To:</span>{' '}
                  <span className="font-medium capitalize">
                    {approvalRequest.approval_context.new_status || 'N/A'}
                  </span>
                </p>
                {approvalRequest.message && (
                  <p>
                    <span className="text-muted-foreground">Reason:</span>{' '}
                    <span className="font-medium">
                      {approvalRequest.message}
                    </span>
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        {/* Response Notes */}
        <div className="space-y-2">
          <Label htmlFor="notes">Your Comments (optional)</Label>
          <Textarea
            id="notes"
            placeholder="Add any comments about your decision..."
            value={responseNotes}
            onChange={(e) => setResponseNotes(e.target.value)}
            rows={3}
            disabled={isPending}
          />
        </div>
      </CardContent>

      <CardFooter className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          onClick={() => handleResponse(false)}
          disabled={isPending}
        >
          {isPending ? (
            <Spinner className="h-4 w-4" />
          ) : (
            <>
              <XCircle className="h-4 w-4 mr-2" />
              Reject
            </>
          )}
        </Button>
        <Button
          className="flex-1"
          onClick={() => handleResponse(true)}
          disabled={isPending}
        >
          {isPending ? (
            <Spinner className="h-4 w-4" />
          ) : (
            <>
              <CheckCircle className="h-4 w-4 mr-2" />
              Approve
            </>
          )}
        </Button>
      </CardFooter>
    </Card>
  );
}