'use client';

import { useState } from 'react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';

import { VALID_STATUS_TRANSITIONS } from '../_lib/po-schemas';
import { PoStatusBadge } from './po-status-badge';
import { PoStatusConfirmDialog } from './po-status-confirm-dialog';

type PoStatus = 'draft' | 'active' | 'shipped' | 'closed';
type PoTransitionStatus = 'active' | 'shipped' | 'closed';

const STATUS_ACTION_LABELS: Record<PoTransitionStatus, string> = {
  active: 'Mark as Active',
  shipped: 'Mark as Shipped',
  closed: 'Mark as Closed',
};

interface PoStatusDropdownProps {
  status: PoStatus;
  purchaseOrderId: string;
  accountId: string;
}

export function PoStatusDropdown({
  status,
  purchaseOrderId,
  accountId,
}: PoStatusDropdownProps) {
  const [pendingStatus, setPendingStatus] = useState<PoTransitionStatus | null>(null);
  const [currentStatus, setCurrentStatus] = useState<PoStatus>(status);

  const validNextStatuses = (VALID_STATUS_TRANSITIONS[currentStatus] ?? []) as PoTransitionStatus[];

  // Closed POs and statuses with no valid transitions show a plain read-only badge
  if (currentStatus === 'closed' || validNextStatuses.length === 0) {
    return <PoStatusBadge status={currentStatus} />;
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="cursor-pointer"
          data-test="po-status-dropdown-trigger"
          asChild
        >
          <span>
            <PoStatusBadge status={currentStatus} />
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {validNextStatuses.map((nextStatus) => (
            <DropdownMenuItem
              key={nextStatus}
              data-test={`po-status-option-${nextStatus}`}
              onSelect={() => setPendingStatus(nextStatus)}
            >
              {STATUS_ACTION_LABELS[nextStatus]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      {pendingStatus !== null && (
        <PoStatusConfirmDialog
          open={pendingStatus !== null}
          onOpenChange={(open) => {
            if (!open) setPendingStatus(null);
          }}
          currentStatus={currentStatus}
          newStatus={pendingStatus}
          purchaseOrderId={purchaseOrderId}
          accountId={accountId}
          onSuccess={(newStatus) => {
            setCurrentStatus(newStatus);
            setPendingStatus(null);
          }}
        />
      )}
    </>
  );
}
