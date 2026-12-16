import { Badge } from '@kit/ui/badge';
import { CheckCircle, XCircle, Clock, FileText, AlertCircle, ShieldAlert } from 'lucide-react';

interface ApprovalMetadata {
  needs_review?: boolean;
  needs_review_reason?: string;
  flagged_at?: string;
}

interface RateCardApprovalBadgeProps {
  approvalStatus: string;
  approvalMetadata?: ApprovalMetadata | null;
}

export function RateCardApprovalBadge({ approvalStatus, approvalMetadata }: RateCardApprovalBadgeProps) {
  // Check if needs review flag is set
  const needsReview = approvalMetadata?.needs_review === true;

  return (
    <div className="flex flex-wrap gap-1">
      {/* Main approval status badge */}
      {renderApprovalStatusBadge(approvalStatus)}

      {/* Needs Review badge */}
      {needsReview && (
        <Badge
          variant="warning"
          className="gap-1 bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-900/30 dark:text-yellow-400 dark:border-yellow-700"
          title={approvalMetadata?.needs_review_reason || 'Flagged for review'}
        >
          <ShieldAlert className="h-3 w-3" />
          Needs Review
        </Badge>
      )}
    </div>
  );
}

function renderApprovalStatusBadge(approvalStatus: string) {
  switch (approvalStatus) {
    case 'approved':
      return (
        <Badge variant="success" className="gap-1">
          <CheckCircle className="h-3 w-3" />
          Approved
        </Badge>
      );
    case 'rejected':
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="h-3 w-3" />
          Rejected
        </Badge>
      );
    case 'under_review':
      return (
        <Badge variant="warning" className="gap-1">
          <Clock className="h-3 w-3" />
          Under Review
        </Badge>
      );
    case 'submitted':
      return (
        <Badge variant="secondary" className="gap-1">
          <AlertCircle className="h-3 w-3" />
          Submitted
        </Badge>
      );
    case 'draft':
    default:
      return (
        <Badge variant="outline" className="gap-1">
          <FileText className="h-3 w-3" />
          Draft
        </Badge>
      );
  }
}