'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Badge } from '@kit/ui/badge';
import { Calendar, Package2, Truck } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import { processRateCardApprovalAction } from '~/home/[account]/rate-cards/_lib/server/rate-card-vendor-actions';

interface RateCardApprovalFormProps {
  approvalRequest: {
    id: string;
    approval_token: string;
    approver_name: string;
    approval_role: string;
    approval_sequence: number;
    is_final_approver: boolean;
    rate_card: {
      id: string;
      rate_card_name: string;
      effective_from: string;
      effective_to: string;
      base_currency: string;
      vendor_name?: string;
      vendor_relationship?: {
        vendor_name: string;
        vendor_code: string;
        shipper_account: {
          name: string;
        };
      };
      vendor_account?: {
        name: string;
        account_type: string;
      };
    };
  };
}

export function RateCardApprovalForm({ approvalRequest }: RateCardApprovalFormProps) {
  const router = useRouter();
  const [comments, setComments] = useState('');
  const [isPending, startTransition] = useTransition();

  const handleApproval = async (action: 'approve' | 'reject') => {
    startTransition(async () => {
      try {
        const result = await processRateCardApprovalAction({
          approval_token: approvalRequest.approval_token,
          action,
          comments: comments || undefined,
        });

        if (result.success) {
          toast.success(
            action === 'approve' 
              ? 'Rate card approved successfully' 
              : 'Rate card rejected'
          );
          
          // Redirect to success page or refresh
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

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="max-w-2xl w-full">
      <Card>
        <CardHeader>
          <CardTitle>Rate Card Approval Request</CardTitle>
          <CardDescription>
            Review and approve or reject this rate card
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Rate Card Details */}
          <div className="space-y-4">
            <div className="bg-blue-50 dark:bg-blue-950/30 rounded-lg p-4 space-y-3">
              <h3 className="font-semibold text-lg">{approvalRequest.rate_card.rate_card_name}</h3>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <Truck className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">Vendor:</span>
                  <span className="font-medium">
                    {approvalRequest.rate_card.vendor_relationship?.vendor_name || 
                     approvalRequest.rate_card.vendor_account?.name ||
                     approvalRequest.rate_card.vendor_name ||
                     'Unknown Vendor'}
                  </span>
                </div>
                
                <div className="flex items-center gap-2">
                  <Package2 className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">Customer:</span>
                  <span className="font-medium">
                    {approvalRequest.rate_card.vendor_relationship?.shipper_account?.name || 
                     'Direct Customer'}
                  </span>
                </div>
                
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">Valid From:</span>
                  <span className="font-medium">{formatDate(approvalRequest.rate_card.effective_from)}</span>
                </div>
                
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <span className="text-muted-foreground">Valid To:</span>
                  <span className="font-medium">{formatDate(approvalRequest.rate_card.effective_to)}</span>
                </div>
              </div>
              
              <div className="flex items-center gap-2 pt-2">
                <Badge variant="secondary">{approvalRequest.rate_card.base_currency}</Badge>
                {approvalRequest.rate_card.vendor_relationship?.vendor_code && (
                  <Badge variant="outline">Vendor Code: {approvalRequest.rate_card.vendor_relationship.vendor_code}</Badge>
                )}
                {approvalRequest.rate_card.vendor_account?.account_type === 'lsp' && (
                  <Badge variant="outline">LSP Account</Badge>
                )}
              </div>
            </div>
          </div>

          {/* Approver Info */}
          <div className="border-t pt-4">
            <p className="text-sm text-muted-foreground mb-2">
              You are approving as:
            </p>
            <div className="flex items-center gap-2">
              <span className="font-medium">{approvalRequest.approver_name}</span>
              <Badge variant="secondary">{approvalRequest.approval_role}</Badge>
              {approvalRequest.is_final_approver && (
                <Badge variant="default">Final Approver</Badge>
              )}
            </div>
          </div>

          {/* Comments */}
          <div className="space-y-2">
            <Label htmlFor="comments">Comments (Optional)</Label>
            <Textarea
              id="comments"
              placeholder="Add any comments about your decision..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              rows={4}
              disabled={isPending}
            />
          </div>

          {/* Action Buttons */}
          <div className="flex gap-3 pt-4">
            <Button
              onClick={() => handleApproval('approve')}
              disabled={isPending}
              className="flex-1"
            >
              Approve Rate Card
            </Button>
            <Button
              onClick={() => handleApproval('reject')}
              disabled={isPending}
              variant="destructive"
              className="flex-1"
            >
              Reject Rate Card
            </Button>
          </div>

          {/* View Full Details Link */}
          <div className="text-center pt-2">
            <a
              href={`/approve/rate-card/${approvalRequest.rate_card.id}?token=${approvalRequest.approval_token}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-primary hover:underline"
            >
              View full rate card details →
            </a>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}