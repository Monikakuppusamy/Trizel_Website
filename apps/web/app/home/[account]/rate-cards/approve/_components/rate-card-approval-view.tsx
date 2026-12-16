'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { 
  CheckCircle, 
  XCircle, 
  Calendar, 
  DollarSign, 
  MapPin,
  Building2,
  AlertCircle,
  MessageSquare,
  FileText
} from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Textarea } from '@kit/ui/textarea';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Separator } from '@kit/ui/separator';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/cn';

import { formatDate } from '~/lib/utils/date-format';
import { processRateCardApprovalAction } from '../../_lib/server/rate-card-vendor-actions';

interface RateCardApprovalViewProps {
  accountSlug: string;
  approvalData: {
    approval: {
      id: string;
      rate_card_id: string;
      approver_email: string;
      approver_name: string;
      approval_role: string;
      approval_sequence: number;
      is_final_approver: boolean;
    };
    rate_card: {
      id: string;
      name: string;
      vendor_name: string;
      effective_from: string;
      effective_to: string;
      base_currency: string;
      lane_count: number;
    };
  };
  token: string;
}

export function RateCardApprovalView({ 
  accountSlug, 
  approvalData, 
  token 
}: RateCardApprovalViewProps) {
  const [comments, setComments] = useState('');
  const [showComments, setShowComments] = useState(false);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  
  const { approval, rate_card } = approvalData;
  
  const handleApproval = (action: 'approve' | 'reject') => {
    if (action === 'reject' && !comments.trim()) {
      toast.error('Please provide a reason for rejection');
      setShowComments(true);
      return;
    }
    
    startTransition(async () => {
      try {
        const result = await processRateCardApprovalAction({
          approval_token: token,
          action,
          comments: comments || undefined
        });
        
        if (result.success) {
          toast.success(
            action === 'approve' 
              ? 'Rate card approved successfully' 
              : 'Rate card rejected'
          );
          
          // Redirect to rate cards page
          router.push(`/home/${accountSlug}/rate-cards`);
        } else {
          toast.error(result.error || 'Failed to process approval');
        }
      } catch (error) {
        console.error('Error processing approval:', error);
        toast.error('An unexpected error occurred');
      }
    });
  };
  
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Rate Card Approval Request</CardTitle>
              <CardDescription>
                You have been requested to review this rate card as {approval.approval_role}
              </CardDescription>
            </div>
            <Badge variant="outline" className="text-lg px-4 py-2">
              Step {approval.approval_sequence}
              {approval.is_final_approver && ' (Final)'}
            </Badge>
          </div>
        </CardHeader>
      </Card>
      
      {/* Rate Card Details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            {rate_card.name}
          </CardTitle>
          <CardDescription>
            Submitted by {rate_card.vendor_name}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Vendor</p>
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{rate_card.vendor_name}</p>
              </div>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Validity Period</p>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <p className="text-sm">
                  {formatDate(rate_card.effective_from)} - {formatDate(rate_card.effective_to)}
                </p>
              </div>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Currency</p>
              <div className="flex items-center gap-2">
                <DollarSign className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{rate_card.base_currency}</p>
              </div>
            </div>
            
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Lane Coverage</p>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground" />
                <p className="font-medium">{rate_card.lane_count} lanes</p>
              </div>
            </div>
          </div>
          
          <Separator />
          
          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <AlertCircle className="h-4 w-4" />
            <p>
              View the full rate card details{' '}
              <a 
                href={`/home/${accountSlug}/rate-cards/${rate_card.id}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                here
              </a>
            </p>
          </div>
        </CardContent>
      </Card>
      
      {/* Comments Section */}
      {showComments && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MessageSquare className="h-5 w-5" />
              Comments
            </CardTitle>
            <CardDescription>
              Provide feedback or reason for your decision
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Textarea
              placeholder="Enter your comments..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              rows={4}
              className="resize-none"
            />
          </CardContent>
        </Card>
      )}
      
      {/* Action Buttons */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              onClick={() => setShowComments(!showComments)}
            >
              <MessageSquare className="mr-2 h-4 w-4" />
              {showComments ? 'Hide' : 'Add'} Comments
            </Button>
            
            <div className="flex gap-3">
              <Button
                variant="destructive"
                onClick={() => handleApproval('reject')}
                disabled={isPending}
              >
                <XCircle className="mr-2 h-4 w-4" />
                Reject
              </Button>
              
              <Button
                variant="default"
                onClick={() => handleApproval('approve')}
                disabled={isPending}
                className="bg-green-600 hover:bg-green-700"
              >
                <CheckCircle className="mr-2 h-4 w-4" />
                Approve
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
      
      {/* Warning for final approval */}
      {approval.is_final_approver && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            You are the final approver. Once approved, this rate card will become active 
            based on its effective dates.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}