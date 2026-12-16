'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle, XCircle, Eye, Clock, Building2, User } from 'lucide-react';
import { format } from 'date-fns';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Textarea } from '@kit/ui/textarea';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Skeleton } from '@kit/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

import { processRateCardApprovalByIdAction } from '../_lib/server/rate-card-vendor-actions';

interface PendingApproval {
  id: string;
  rate_card_id: string;
  approver_email: string;
  approver_name?: string;
  approval_role?: string;
  approval_sequence: number;
  is_final_approver: boolean;
  approval_status: string;
  created_at: string;
  // True only for the approver the row names, by user id: the one person who can decide it in the app.
  can_decide_in_app?: boolean;
  rate_card?: {
    id: string;
    rate_card_name: string;
    effective_from: string;
    effective_to: string;
    base_currency: string;
    vendor_name?: string;
    vendor_account_id?: string;
    partner_relationship_id?: string;
    vendor_relationship?: {
      vendor_name: string;
      vendor_code: string;
      shipper_account?: {
        name: string;
        slug: string;
      };
    };
    partner_relationship?: {
      id: string;
      partner_code: string;
      partner_user_id: string;
      partner_account?: {
        id: string;
        name: string;
        email: string;
      };
    };
    vendor_account?: {
      id: string;
      name: string;
      account_type: string;
    };
  };
}

interface PendingApprovalsListProps {
  approvals: PendingApproval[];
  accountSlug: string;
  userEmail: string;
  hasApprovePermission?: boolean;
}

export function PendingApprovalsList({
  approvals,
  accountSlug,
  userEmail,
  hasApprovePermission = false,
}: PendingApprovalsListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedApproval, setSelectedApproval] = useState<PendingApproval | null>(null);
  const [action, setAction] = useState<'approve' | 'reject' | null>(null);
  const [comments, setComments] = useState('');

  if (!approvals || approvals.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Pending Approvals</CardTitle>
          <CardDescription>No rate cards pending approval</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const handleQuickAction = (approval: PendingApproval, actionType: 'approve' | 'reject') => {
    setSelectedApproval(approval);
    setAction(actionType);
    setComments('');
  };

  const handleConfirmAction = async () => {
    if (!selectedApproval || !action) return;

    startTransition(async () => {
      try {
        const result = await processRateCardApprovalByIdAction({
          approval_id: selectedApproval.id,
          action,
          comments: comments || undefined,
        });

        if (result.success) {
          toast.success(
            action === 'approve'
              ? 'Rate card approved successfully'
              : 'Rate card rejected'
          );
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to process approval');
        }
      } catch (error) {
        console.error('Error processing approval:', error);
        toast.error('An unexpected error occurred');
      } finally {
        setSelectedApproval(null);
        setAction(null);
        setComments('');
      }
    });
  };

  const getVendorName = (approval: PendingApproval) => {
    // First check if vendor_name is directly available from the view
    if ((approval as any).vendor_name) {
      return (approval as any).vendor_name;
    }
    
    // Check if this is a partner rate card
    if (approval.rate_card?.partner_relationship) {
      // Try to get partner account name first
      if (approval.rate_card.partner_relationship.partner_account?.name) {
        return approval.rate_card.partner_relationship.partner_account.name;
      }
      // Fall back to partner code
      if (approval.rate_card.partner_relationship.partner_code) {
        return approval.rate_card.partner_relationship.partner_code;
      }
    }
    // First check if we have vendor_account data (most reliable)
    if (approval.rate_card?.vendor_account?.name) {
      return approval.rate_card.vendor_account.name;
    }
    // Then check vendor_relationship
    if (approval.rate_card?.vendor_relationship?.vendor_name) {
      return approval.rate_card.vendor_relationship.vendor_name;
    }
    // Then check the vendor_name field
    if (approval.rate_card?.vendor_name) {
      return approval.rate_card.vendor_name;
    }
    // If we have vendor_account_id but no name, show a placeholder
    if (approval.rate_card?.vendor_account_id) {
      return `Vendor (${approval.rate_card.vendor_account_id.slice(0, 8)}...)`;
    }
    return 'Unknown Vendor';
  };

  const isAssignedToUser = (approval: PendingApproval) => {
    return approval.approver_email?.toLowerCase() === userEmail.toLowerCase();
  };

  // Decisions are made in the app by the named approver only. An approver named by email alone (no
  // account when the card was submitted) is told to use the emailed link; everyone else (a manager
  // looking at the account's list) sees Review only.
  const canDecideInApp = (approval: PendingApproval) =>
    approval.can_decide_in_app === true;
  const needsEmailedLink = (approval: PendingApproval) =>
    isAssignedToUser(approval) && !canDecideInApp(approval);

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Pending Approvals</CardTitle>
          <CardDescription>
            {hasApprovePermission
              ? 'All pending rate card approvals for your organization'
              : 'Rate cards awaiting your approval'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="relative overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rate Card</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Validity Period</TableHead>
                  <TableHead>Currency</TableHead>
                  <TableHead>Assigned To</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {approvals.map((approval) => (
                  <TableRow key={approval.id}>
                    <TableCell className="font-medium">
                      <Link
                        href={`/home/${accountSlug}/rate-cards/${approval.rate_card?.id || approval.rate_card_id}`}
                        className="hover:underline text-blue-600 hover:text-blue-800"
                      >
                        {approval.rate_card?.rate_card_name || (approval as any).rate_card_name || 'Unknown'}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {approval.rate_card?.vendor_account?.account_type === 'lsp' ? (
                          <Building2 className="h-4 w-4 text-muted-foreground" />
                        ) : (
                          <User className="h-4 w-4 text-muted-foreground" />
                        )}
                        <span>{getVendorName(approval)}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {approval.rate_card?.effective_from && approval.rate_card?.effective_to ? (
                        <span className="text-sm">
                          {format(parseDateFromDatabase(approval.rate_card.effective_from) || new Date(), 'MMM d, yyyy')} -{' '}
                          {format(parseDateFromDatabase(approval.rate_card.effective_to) || new Date(), 'MMM d, yyyy')}
                        </span>
                      ) : (
                        '-'
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {approval.rate_card?.base_currency || '-'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {isAssignedToUser(approval) ? (
                          <Badge variant="default">You</Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground">
                            {approval.approver_name || approval.approver_email}
                          </span>
                        )}
                        {approval.is_final_approver && (
                          <Badge variant="outline" className="text-xs">
                            Final
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1 text-sm text-muted-foreground">
                        <Clock className="h-3 w-3" />
                        {format(new Date(approval.created_at), 'MMM d, yyyy')}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        {canDecideInApp(approval) && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleQuickAction(approval, 'approve')}
                                  disabled={isPending}
                                >
                                  <CheckCircle className="h-4 w-4 text-green-600" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Quick Approve</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        {canDecideInApp(approval) && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleQuickAction(approval, 'reject')}
                                  disabled={isPending}
                                >
                                  <XCircle className="h-4 w-4 text-red-600" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>
                                <p>Quick Reject</p>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                        {needsEmailedLink(approval) && (
                          <span className="max-w-48 text-right text-xs text-muted-foreground">
                            Use the link in your approval email to decide this one.
                          </span>
                        )}
                        <Link
                          href={`/home/${accountSlug}/rate-cards/${approval.rate_card?.id || approval.rate_card_id}`}
                        >
                          <Button size="sm" variant="outline">
                            <Eye className="mr-2 h-4 w-4" />
                            Review
                          </Button>
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

        </CardContent>
      </Card>

      {/* Quick Action Dialog */}
      <Dialog open={!!selectedApproval && !!action} onOpenChange={() => {
        setSelectedApproval(null);
        setAction(null);
        setComments('');
      }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {action === 'approve' ? 'Approve' : 'Reject'} Rate Card
            </DialogTitle>
            <DialogDescription>
              {selectedApproval?.rate_card?.rate_card_name} from{' '}
              {selectedApproval && getVendorName(selectedApproval)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div>
              <Label htmlFor="comments">
                Comments {action === 'reject' ? '(Required)' : '(Optional)'}
              </Label>
              <Textarea
                id="comments"
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder={
                  action === 'approve'
                    ? 'Add any comments about your approval...'
                    : 'Please provide a reason for rejection...'
                }
                className="mt-2"
                rows={4}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setSelectedApproval(null);
                setAction(null);
                setComments('');
              }}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              variant={action === 'approve' ? 'default' : 'destructive'}
              onClick={handleConfirmAction}
              disabled={
                isPending || (action === 'reject' && !comments.trim())
              }
            >
              {isPending ? 'Processing...' : action === 'approve' ? 'Approve' : 'Reject'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PendingApprovalsListSkeleton() {
  return (
    <Card>
      <CardHeader>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-64 mt-2" />
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}