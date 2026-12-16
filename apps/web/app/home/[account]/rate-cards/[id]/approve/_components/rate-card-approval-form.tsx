'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { 
  ThumbsUp, 
  ThumbsDown, 
  MessageSquare, 
  AlertCircle,
  Building2,
  Calendar,
  DollarSign,
  Package,
  MapPin,
  FileText,
  Send
} from 'lucide-react';
import { toast } from '@kit/ui/sonner';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Separator } from '@kit/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Spinner } from '@kit/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import { processRateCardApprovalByIdAction } from '../../../_lib/server/rate-card-vendor-actions';
import { formatDate, formatCurrency } from '~/lib/utils/date-format';

interface RateCardApprovalFormProps {
  rateCard: any;
  approval: any;
  vendorInfo: any;
  accountSlug: string;
}

export function RateCardApprovalForm({
  rateCard,
  approval,
  vendorInfo,
  accountSlug
}: RateCardApprovalFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [comments, setComments] = useState('');
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);

  const handleApproval = (approvalAction: 'approve' | 'reject') => {
    setAction(approvalAction);
    
    if (approvalAction === 'reject' && !comments.trim()) {
      toast.error('Please provide comments when rejecting a rate card');
      return;
    }

    startTransition(async () => {
      try {
        const result = await processRateCardApprovalByIdAction({
          approval_id: approval.id,
          action: approvalAction,
          comments: comments.trim() || undefined
        });

        if (result.success) {
          toast.success(
            approvalAction === 'approve' 
              ? 'Rate card approved successfully' 
              : 'Rate card rejected'
          );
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

  if (!approval.canApprove) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Approval Pending</CardTitle>
        </CardHeader>
        <CardContent>
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              This rate card is awaiting approval from previous approvers in the chain.
              You will be notified when it&apos;s your turn to review.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div>
              <CardTitle className="text-2xl">Rate Card Approval</CardTitle>
              <CardDescription>
                Review and approve the rate card submitted by {vendorInfo?.vendor_name}
              </CardDescription>
            </div>
            <Badge variant="secondary" className="text-lg px-4 py-2">
              {approval.is_final_approver ? 'Final Approval' : `Step ${approval.approval_sequence}`}
            </Badge>
          </div>
        </CardHeader>
      </Card>

      {/* Vendor Info */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Vendor Information
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="text-muted-foreground">Vendor Name</Label>
              <p className="font-medium">{vendorInfo?.vendor_name}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Vendor Code</Label>
              <p className="font-medium">{vendorInfo?.vendor_code || 'N/A'}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Contact Email</Label>
              <p className="font-medium">{vendorInfo?.vendor_account?.email || 'N/A'}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Relationship Status</Label>
              <Badge variant={vendorInfo?.vendor_status === 'active' ? 'default' : 'secondary'}>
                {vendorInfo?.vendor_status}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Rate Card Details */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Rate Card Details</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Basic Info */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <Label className="text-muted-foreground">Rate Card Name</Label>
              <p className="font-medium">{rateCard.rate_card_name}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Rate Card ID</Label>
              <p className="font-medium">{rateCard.rate_card_id}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Base Currency</Label>
              <Badge variant="outline">
                <DollarSign className="mr-1 h-3 w-3" />
                {rateCard.base_currency}
              </Badge>
            </div>
            <div>
              <Label className="text-muted-foreground">Carrier</Label>
              <p className="font-medium">{rateCard.carrier?.carrier_name || 'N/A'}</p>
            </div>
            <div>
              <Label className="text-muted-foreground">Effective From</Label>
              <p className="font-medium flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(rateCard.effective_from)}
              </p>
            </div>
            <div>
              <Label className="text-muted-foreground">Effective To</Label>
              <p className="font-medium flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {rateCard.effective_to ? formatDate(rateCard.effective_to) : 'Ongoing'}
              </p>
            </div>
          </div>

          {rateCard.comments && (
            <div>
              <Label className="text-muted-foreground">Comments</Label>
              <p className="text-sm mt-1">{rateCard.comments}</p>
            </div>
          )}

          <Separator />

          {/* Lane Pairs */}
          <div>
            <h4 className="font-medium mb-4 flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              Lane Pairs ({rateCard.lane_pairs?.length || 0})
            </h4>
            
            <Tabs defaultValue="0" className="w-full">
              <TabsList className="grid w-full" style={{
                gridTemplateColumns: `repeat(${Math.min(rateCard.lane_pairs?.length || 1, 5)}, 1fr)`
              }}>
                {rateCard.lane_pairs?.map((lanePair: any, index: number) => (
                  <TabsTrigger key={index} value={index.toString()}>
                    Lane {index + 1}
                  </TabsTrigger>
                ))}
              </TabsList>
              
              {rateCard.lane_pairs?.map((lanePair: any, index: number) => (
                <TabsContent key={index} value={index.toString()} className="mt-4">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">
                        {lanePair.port_of_loading_code} → {lanePair.port_of_discharge_code}
                      </CardTitle>
                      <CardDescription>
                        {lanePair.service_type?.service_type} • 
                        {lanePair.container_type?.container_type} 
                        {lanePair.container_size?.container_size}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {/* Lane Details */}
                      <div className="grid gap-4 sm:grid-cols-2 mb-6">
                        <div>
                          <Label className="text-muted-foreground">Transit Time</Label>
                          <p className="font-medium">
                            {lanePair.transit_time_days ? `${lanePair.transit_time_days} days` : 'N/A'}
                          </p>
                        </div>
                        <div>
                          <Label className="text-muted-foreground">Frequency</Label>
                          <p className="font-medium">{lanePair.frequency || 'N/A'}</p>
                        </div>
                      </div>

                      {/* Charges Table */}
                      {lanePair.charges && lanePair.charges.length > 0 && (
                        <div>
                          <Label className="text-muted-foreground mb-2 block">Charges</Label>
                          <div className="border rounded-lg overflow-hidden">
                            <Table>
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Charge Name</TableHead>
                                  <TableHead>Segment</TableHead>
                                  <TableHead className="text-right">Amount</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {lanePair.charges.map((charge: any, chargeIndex: number) => (
                                  <TableRow key={chargeIndex}>
                                    <TableCell>{charge.charge_name}</TableCell>
                                    <TableCell>
                                      <Badge variant="outline">{charge.charge_segment}</Badge>
                                    </TableCell>
                                    <TableCell className="text-right font-medium">
                                      {formatCurrency(charge.charge_amount, charge.charge_currency)}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>
              ))}
            </Tabs>
          </div>
        </CardContent>
      </Card>

      {/* Approval Actions */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Approval Decision
          </CardTitle>
          {approval.is_final_approver && (
            <CardDescription>
              As the final approver, your decision will complete the approval process.
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="comments">
              Comments {action === 'reject' && <span className="text-red-500">*</span>}
            </Label>
            <Textarea
              id="comments"
              placeholder="Add any comments or feedback..."
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              className="mt-2 min-h-[100px]"
            />
            {action === 'reject' && !comments.trim() && (
              <p className="text-sm text-red-500 mt-1">
                Comments are required when rejecting a rate card
              </p>
            )}
          </div>

          <div className="flex gap-3 justify-end">
            <Button
              variant="outline"
              onClick={() => router.push(`/home/${accountSlug}/rate-cards`)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => handleApproval('reject')}
              disabled={isPending}
            >
              {isPending && action === 'reject' ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Rejecting...
                </>
              ) : (
                <>
                  <ThumbsDown className="mr-2 h-4 w-4" />
                  Reject
                </>
              )}
            </Button>
            <Button
              onClick={() => handleApproval('approve')}
              disabled={isPending}
            >
              {isPending && action === 'approve' ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Approving...
                </>
              ) : (
                <>
                  <ThumbsUp className="mr-2 h-4 w-4" />
                  Approve
                </>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}