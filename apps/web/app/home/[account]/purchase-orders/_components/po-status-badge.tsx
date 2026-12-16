'use client';

import { Badge } from '@kit/ui/badge';

type PoStatus = 'draft' | 'active' | 'shipped' | 'closed';
type PoType = 'ex_china' | 'local_pick';

const STATUS_VARIANTS: Record<PoStatus, 'secondary' | 'default' | 'success' | 'outline'> = {
  draft: 'secondary',
  active: 'default',
  shipped: 'success',
  closed: 'outline',
};

const STATUS_LABELS: Record<PoStatus, string> = {
  draft: 'Draft',
  active: 'Active',
  shipped: 'Shipped',
  closed: 'Closed',
};

interface PoStatusBadgeProps {
  status: PoStatus;
}

export function PoStatusBadge({ status }: PoStatusBadgeProps) {
  return (
    <Badge variant={STATUS_VARIANTS[status]} data-test="po-status-badge">
      {STATUS_LABELS[status]}
    </Badge>
  );
}

const TYPE_LABELS: Record<PoType, string> = {
  ex_china: 'Ex-China',
  local_pick: 'Local Pick',
};

interface PoTypeBadgeProps {
  poType: PoType;
}

export function PoTypeBadge({ poType }: PoTypeBadgeProps) {
  return (
    <Badge variant="outline" data-test="po-type-badge">
      {TYPE_LABELS[poType]}
    </Badge>
  );
}
