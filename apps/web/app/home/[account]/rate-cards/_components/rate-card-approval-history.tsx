'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Avatar, AvatarFallback } from '@kit/ui/avatar';
import { ScrollArea } from '@kit/ui/scroll-area';
import { CheckCircle, XCircle, Clock, MessageSquare } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';

interface Approval {
  id: string;
  approver_email: string;
  approver_name: string;
  approval_role: string;
  approval_sequence: number;
  is_final_approver: boolean;
  approval_status: string;
  approved_at: string | null;
  comments: string | null;
  created_at: string;
}

interface Comment {
  id: string;
  user_name: string;
  user_email: string;
  comment_text: string;
  comment_type: string;
  is_internal: boolean;
  created_at: string;
}

interface RateCardApprovalHistoryProps {
  approvals: Approval[];
  comments?: Comment[];
  currentUserEmail?: string;
}

// Safe relative-time formatter. date-fns' formatDistanceToNow throws a
// RangeError ("Invalid time value") on an invalid/missing date — which would
// crash this whole tab into the error boundary. Guard the parse and fall back
// to a neutral label instead.
function formatTimeAgo(value: string | null | undefined): string {
  if (!value) return 'unknown';
  const date = new Date(value);
  if (isNaN(date.getTime())) return 'unknown';
  return formatDistanceToNow(date, { addSuffix: true });
}

export function RateCardApprovalHistory({
  approvals, 
  comments = [],
  currentUserEmail 
}: RateCardApprovalHistoryProps) {
  // Combine approvals and comments into a timeline
  const timelineItems = [
    ...approvals.map(approval => ({
      type: 'approval' as const,
      data: approval,
      timestamp: approval.approved_at || approval.created_at,
    })),
    ...comments.map(comment => ({
      type: 'comment' as const,
      data: comment,
      timestamp: comment.created_at,
    }))
  ].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const getApprovalIcon = (status: string) => {
    switch (status) {
      case 'approved':
        return <CheckCircle className="h-5 w-5 text-green-500" />;
      case 'rejected':
        return <XCircle className="h-5 w-5 text-red-500" />;
      default:
        return <Clock className="h-5 w-5 text-yellow-500" />;
    }
  };

  const getApprovalBadge = (status: string) => {
    switch (status) {
      case 'approved':
        return <Badge variant="success">Approved</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      default:
        return <Badge variant="warning">Pending</Badge>;
    }
  };

  const getInitials = (name: string) => {
    return name
      .split(' ')
      .map(n => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Approval History & Comments</CardTitle>
        <CardDescription>
          Track approval decisions and discussions
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ScrollArea className="h-[400px] pr-4">
          <div className="space-y-4">
            {timelineItems.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                No approval history or comments yet
              </p>
            ) : (
              timelineItems.map((item, index) => {
                if (item.type === 'approval') {
                  const approval = item.data as Approval;
                  return (
                    <div key={`approval-${approval.id}`} className="flex gap-4">
                      <div className="flex-shrink-0 mt-1">
                        {getApprovalIcon(approval.approval_status)}
                      </div>
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium">{approval.approver_name}</span>
                          <span className="text-sm text-muted-foreground">({approval.approver_email})</span>
                          {getApprovalBadge(approval.approval_status)}
                          {approval.is_final_approver && (
                            <Badge variant="secondary">Final Approver</Badge>
                          )}
                        </div>
                        {approval.comments && (
                          <p className="text-sm mt-1 p-3 bg-muted rounded-md">
                            {approval.comments}
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {approval.approved_at ? (
                            <>
                              {approval.approval_status === 'approved' ? 'Approved' : 'Rejected'}{' '}
                              {formatTimeAgo(approval.approved_at)}
                            </>
                          ) : (
                            <>Pending since {formatTimeAgo(approval.created_at)}</>
                          )}
                        </p>
                      </div>
                    </div>
                  );
                } else {
                  const comment = item.data as Comment;
                  return (
                    <div key={`comment-${comment.id}`} className="flex gap-4">
                      <Avatar className="h-8 w-8">
                        <AvatarFallback>{getInitials(comment.user_name)}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{comment.user_name}</span>
                          {comment.comment_type === 'revision_request' && (
                            <Badge variant="outline">
                              <MessageSquare className="mr-1 h-3 w-3" />
                              Revision Request
                            </Badge>
                          )}
                          {comment.is_internal && (
                            <Badge variant="secondary">Internal</Badge>
                          )}
                        </div>
                        <p className="text-sm">{comment.comment_text}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatTimeAgo(comment.created_at)}
                        </p>
                      </div>
                    </div>
                  );
                }
              })
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}