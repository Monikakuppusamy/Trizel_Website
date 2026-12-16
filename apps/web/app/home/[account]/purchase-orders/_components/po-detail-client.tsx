'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';

import type {
  LinkedShipment,
  PoAuditLogEntry,
  PoUploadHistoryEntry,
} from '../_lib/po-schemas';
import type { PoForReview, PoLineItemForReview } from '../_lib/server/po-queries';
import type { PoAssignmentSummary } from '../_lib/server/po-assignment-queries';
import { PoAssignmentSection } from './po-assignment-section';
import { PoAuditTrail } from './po-audit-trail';
import { PoLinkedShipments } from './po-linked-shipments';
import { PoLineItemsSection } from './po-line-items-section';
import { PoStatusDropdown } from './po-status-dropdown';
import { PoTypeBadge } from './po-status-badge';
import { PoUploadHistory } from './po-upload-history';

interface PoDetailClientProps {
  po: PoForReview;
  lineItems: PoLineItemForReview[];
  linkedShipments: LinkedShipment[];
  auditLog: PoAuditLogEntry[];
  uploadHistory: PoUploadHistoryEntry[];
  assignment: PoAssignmentSummary | null;
  accountId: string;
  accountSlug: string;
}

export function PoDetailClient({ po, lineItems, linkedShipments, auditLog, uploadHistory, assignment, accountId, accountSlug }: PoDetailClientProps) {
  return (
    <div className="flex flex-col gap-6">
      {/* Section 1 — PO Summary Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg font-semibold">{po.po_number}</CardTitle>
          <CardDescription>
            {po.store_name ?? 'No store'} — {po.country ?? 'No country'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <p className="text-sm text-muted-foreground">Status</p>
              <PoStatusDropdown
                status={po.status as 'draft' | 'active' | 'shipped' | 'closed'}
                purchaseOrderId={po.id}
                accountId={accountId}
              />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Type</p>
              <PoTypeBadge poType={po.po_type} />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Revision</p>
              <p className="text-sm">{po.revision}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">File</p>
              <p className="truncate text-sm">{po.raw_file_name ?? '—'}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Section 2 — LSP Assignment */}
      <PoAssignmentSection
        assignment={assignment}
        purchaseOrderId={po.id}
        accountSlug={accountSlug}
      />

      {/* Section 3 — Linked Shipments */}
      <PoLinkedShipments
        linkedShipments={linkedShipments}
        purchaseOrderId={po.id}
        accountId={accountId}
        accountSlug={accountSlug}
      />

      {/* Section 3 — Line Items */}
      <PoLineItemsSection lineItems={lineItems} currency={po.currency} />

      {/* Section 4 — Upload History (TRZ-61) */}
      <PoUploadHistory entries={uploadHistory} />

      {/* Section 5 — Audit Trail */}
      <PoAuditTrail entries={auditLog} />
    </div>
  );
}
