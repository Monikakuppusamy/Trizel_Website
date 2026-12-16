'use client';

import { Badge } from '@kit/ui/badge';

import type { PoAssignmentStatus } from '../_lib/server/po-assignment-schemas';

const VARIANTS: Record<
  PoAssignmentStatus,
  'secondary' | 'default' | 'success' | 'outline' | 'destructive'
> = {
  pending: 'default',
  accepted: 'success',
  declined: 'destructive',
  cancelled: 'outline',
};

const LABELS: Record<PoAssignmentStatus, string> = {
  pending: 'Awaiting LSP',
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

export function PoAssignmentStatusBadge({
  status,
}: {
  status: PoAssignmentStatus;
}) {
  return (
    <Badge variant={VARIANTS[status]} data-test="po-assignment-status-badge">
      {LABELS[status]}
    </Badge>
  );
}
