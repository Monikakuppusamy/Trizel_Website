'use client';

import { useState, useTransition } from 'react';
import { Clock, CheckCircle, XCircle, User, Mail, ChevronDown, ChevronUp, X } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/utils';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { formatDateTime } from '~/lib/utils/date-format';
import { toast } from '@kit/ui/sonner';
import { cancelApprovalRequestAction } from '../../_lib/server/approval-actions';
import { useUser } from '@kit/supabase/hooks/use-user';

interface ApprovalRequest {
  id: string;
  approver_email: string;
  approver_name?: string;
  is_team_member: boolean;
  approval_type: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled';
  requested_at: string;
  requested_by?: string;
  responded_at?: string;
  response_notes?: string;
  message?: string;
  approval_context: any;
}

interface PendingApprovalsProps {
  approvals: ApprovalRequest[];
  accountId: string;
  className?: string;
  onApprovalCancelled?: () => void;
}

export function PendingApprovals({ approvals, accountId, className, onApprovalCancelled }: PendingApprovalsProps) {
  const [isOpen, setIsOpen] = useState(true);
  const [isPending, startTransition] = useTransition();
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const { data: currentUser } = useUser();

  const pendingApprovals = approvals.filter(a => a.status === 'pending');
  const respondedApprovals = approvals.filter(a => a.status !== 'pending');

  if (approvals.length === 0) {
    return null;
  }

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'pending':
        return <Clock className="h-4 w-4 text-yellow-500" />;
      case 'approved':
        return <CheckCircle className="h-4 w-4 text-green-500" />;
      case 'rejected':
        return <XCircle className="h-4 w-4 text-red-500" />;
      case 'expired':
        return <Clock className="h-4 w-4 text-gray-500" />;
      case 'cancelled':
        return <XCircle className="h-4 w-4 text-gray-500" />;
      default:
        return null;
    }
  };

  const getApprovalTypeLabel = (type: string) => {
    switch (type) {
      case 'discrepancy_resolution':
        return 'Discrepancy Resolution';
      case 'invoice_approval':
        return 'Invoice Approval';
      case 'status_change':
        return 'Status Change';
      default:
        return type;
    }
  };

  const handleCancelApproval = (approvalId: string) => {
    setCancellingId(approvalId);
    startTransition(async () => {
      try {
        await cancelApprovalRequestAction({
          approvalId,
          accountId,
        });
        toast.success('Approval request cancelled');
        onApprovalCancelled?.();
      } catch (error) {
        toast.error('Failed to cancel approval request');
        console.error('Error cancelling approval:', error);
      } finally {
        setCancellingId(null);
      }
    });
  };

  return (
    <Card className={cn("w-full", className)}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg">
            Approval Requests
            {pendingApprovals.length > 0 && (
              <Badge variant="secondary" className="ml-2">
                {pendingApprovals.length} pending
              </Badge>
            )}
          </CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <Collapsible open={isOpen} onOpenChange={setIsOpen}>
          <CollapsibleTrigger asChild>
            <Button variant="ghost" className="w-full justify-between p-0 h-auto hover:bg-transparent">
              <span className="text-sm text-muted-foreground">
                {pendingApprovals.length > 0 
                  ? `${pendingApprovals.length} approval${pendingApprovals.length > 1 ? 's' : ''} pending`
                  : 'All approvals completed'
                }
              </span>
              {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </CollapsibleTrigger>
          
          <CollapsibleContent className="space-y-3 mt-4">
            {/* Pending Approvals */}
            {pendingApprovals.map((approval) => (
              <div
                key={approval.id}
                className="flex items-start gap-3 p-3 rounded-lg border bg-yellow-50 dark:bg-yellow-950/20"
              >
                {getStatusIcon(approval.status)}
                <div className="flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      {approval.is_team_member ? (
                        <User className="h-3 w-3" />
                      ) : (
                        <Mail className="h-3 w-3" />
                      )}
                      <span className="font-medium text-sm">
                        {approval.approver_name || approval.approver_email}
                      </span>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {getApprovalTypeLabel(approval.approval_type)}
                    </Badge>
                  </div>
                  
                  {approval.message && (
                    <p className="text-sm text-muted-foreground">{approval.message}</p>
                  )}
                  
                  <p className="text-xs text-muted-foreground">
                    Requested {formatDateTime(approval.requested_at)}
                  </p>
                </div>
                
                {/* Cancel button - only show if user has permission */}
                {currentUser && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 hover:bg-red-100 dark:hover:bg-red-950"
                    onClick={() => handleCancelApproval(approval.id)}
                    disabled={isPending && cancellingId === approval.id}
                    title="Cancel approval request"
                  >
                    <X className="h-4 w-4 text-muted-foreground hover:text-red-600" />
                  </Button>
                )}
              </div>
            ))}

            {/* Responded Approvals */}
            {respondedApprovals.length > 0 && (
              <>
                {pendingApprovals.length > 0 && (
                  <div className="border-t pt-3 mt-3" />
                )}
                
                <div className="space-y-3">
                  <p className="text-sm font-medium text-muted-foreground">Completed</p>
                  {respondedApprovals.map((approval) => (
                    <div
                      key={approval.id}
                      className={cn(
                        "flex items-start gap-3 p-3 rounded-lg border",
                        approval.status === 'approved' && "bg-green-50 dark:bg-green-950/20",
                        approval.status === 'rejected' && "bg-red-50 dark:bg-red-950/20",
                        approval.status === 'expired' && "bg-gray-50 dark:bg-gray-950/20",
                        approval.status === 'cancelled' && "bg-gray-50 dark:bg-gray-950/20"
                      )}
                    >
                      {getStatusIcon(approval.status)}
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1">
                            {approval.is_team_member ? (
                              <User className="h-3 w-3" />
                            ) : (
                              <Mail className="h-3 w-3" />
                            )}
                            <span className="font-medium text-sm">
                              {approval.approver_name || approval.approver_email}
                            </span>
                          </div>
                          <Badge 
                            variant={
                              approval.status === 'approved' ? 'default' : 
                              approval.status === 'rejected' ? 'destructive' :
                              'secondary'
                            }
                            className="text-xs"
                          >
                            {approval.status}
                          </Badge>
                        </div>
                        
                        {approval.response_notes && (
                          <p className="text-sm text-muted-foreground">
                            &quot;{approval.response_notes}&quot;
                          </p>
                        )}
                        
                        <p className="text-xs text-muted-foreground">
                          {approval.responded_at 
                            ? `Responded ${formatDateTime(approval.responded_at)}`
                            : `Expired ${formatDateTime(approval.requested_at)}`
                          }
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CollapsibleContent>
        </Collapsible>
      </CardContent>
    </Card>
  );
}