import Link from 'next/link';

import { ArrowRight, Truck } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import type { PoAssignmentSummary } from '../_lib/server/po-assignment-queries';
import { PoAssignmentStatusBadge } from './po-assignment-status-badge';

interface PoAssignmentSectionProps {
  assignment: PoAssignmentSummary | null;
  purchaseOrderId: string;
  accountSlug: string;
}

export function PoAssignmentSection({
  assignment,
  purchaseOrderId,
  accountSlug,
}: PoAssignmentSectionProps) {
  const isActive =
    assignment && ['pending', 'accepted'].includes(assignment.status);

  const assignHref = `/home/${accountSlug}/purchase-orders/${purchaseOrderId}/assign-vendor`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Truck className="h-4 w-4 text-muted-foreground" />
          LSP Assignment
        </CardTitle>
        <CardDescription>
          Assign this purchase order to a logistics provider and compare rates,
          transit time and charges.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        {assignment ? (
          <div className="flex items-center gap-3">
            <PoAssignmentStatusBadge status={assignment.status} />
            <span className="text-sm">
              {isActive ? 'Assigned to ' : 'Last assigned to '}
              <span className="font-medium">
                {assignment.lsp_name ?? 'an LSP'}
              </span>
            </span>
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">
            Not yet assigned to an LSP.
          </span>
        )}

        <Button asChild variant={isActive ? 'outline' : 'default'} size="sm">
          <Link href={assignHref} data-test="assign-po-to-lsp-link">
            {isActive ? 'View / change' : 'Assign to LSP'}
            <ArrowRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
