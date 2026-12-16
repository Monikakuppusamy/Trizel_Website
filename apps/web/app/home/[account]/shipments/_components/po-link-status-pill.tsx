'use client';

import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/utils';
import type { Database } from '~/lib/database.types';

type ShipmentPoLinkStatus = Database['public']['Enums']['shipment_po_link_status'];

interface PoLinkStatusPillProps {
  status: ShipmentPoLinkStatus;
  rawPoReference?: string | null;
  className?: string;
}

export function PoLinkStatusPill({
  status,
  rawPoReference,
  className,
}: PoLinkStatusPillProps) {
  if (status === 'matched') return null;

  if (status === 'no_po') {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium bg-gray-200 text-gray-800 dark:bg-gray-600 dark:text-gray-100',
          className,
        )}
        data-test="po-link-pill-no-po"
      >
        No PO
      </span>
    );
  }

  // status === 'unmatched'
  return (
    <span className="inline-flex items-center" data-test="po-link-pill-unmatched">
      <Badge variant="warning" className={className}>
        Unmatched
      </Badge>
      {rawPoReference ? (
        <span className="ml-2 font-mono text-xs text-muted-foreground">
          {rawPoReference}
        </span>
      ) : null}
    </span>
  );
}
