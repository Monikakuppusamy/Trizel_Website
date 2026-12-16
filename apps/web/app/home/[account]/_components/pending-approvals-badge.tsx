import { Badge } from '@kit/ui/badge';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getPendingApprovals } from '../rate-cards/_lib/server/rate-card-vendor-actions';

interface PendingApprovalsBadgeProps {
  accountId: string;
}

export async function PendingApprovalsBadge({ accountId }: PendingApprovalsBadgeProps) {
  const client = getSupabaseServerClient();
  const { data: { user } } = await client.auth.getUser();
  
  if (!user?.email) return null;
  
  let pendingApprovals;

  try {
    pendingApprovals = await getPendingApprovals(user.email, accountId);
  } catch (error) {
    console.error('Error fetching pending approvals:', error);
    return null;
  }

  if (pendingApprovals.length === 0) return null;

  return (
    <Badge
      variant="destructive"
      className="ml-auto h-5 px-1.5 text-xs"
    >
      {pendingApprovals.length}
    </Badge>
  );
}