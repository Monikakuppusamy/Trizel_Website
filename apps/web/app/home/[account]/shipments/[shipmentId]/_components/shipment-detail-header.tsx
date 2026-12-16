'use client';

import type { ReactNode } from 'react';

import { Ban } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import type { ShipmentDetail, ContainerItem } from '../_lib/server/shipment-detail-queries';
import { ContainerSection } from './container-section';
import { EditShipmentDialog } from './edit-shipment-dialog';
import { PoLinkStatusPill } from '../../_components/po-link-status-pill';
import { formatLastUpdated } from '../../_lib/shipment-utils';

// Status badge variant mapping — matches shipment-table.tsx pattern
const STATUS_VARIANTS: Record<string, 'default' | 'destructive' | 'secondary' | 'outline'> = {
  created: 'default',
  booked: 'default',
  in_transit: 'secondary',
  arrived: 'secondary',
  customs: 'secondary',
  last_mile: 'secondary',
  delivered: 'outline',
  completed: 'outline',
  cancelled: 'destructive',
};

function formatStatus(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  return new Date(dateStr + 'T00:00:00').toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

const LABEL_CLASS =
  'text-[11px] font-medium uppercase tracking-wide text-muted-foreground';

/** A labelled metadata cell — keeps every field aligned on the header grid. */
function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <p className={LABEL_CLASS}>{label}</p>
      <div className="text-sm font-medium text-foreground">{children}</div>
    </div>
  );
}

/** Muted placeholder for empty values. */
function Empty() {
  return <span className="font-normal text-muted-foreground">—</span>;
}

interface ShipmentDetailHeaderProps {
  shipment: ShipmentDetail;
  containers: ContainerItem[];
  accountId: string;
  canEdit: boolean;
  accountSlug: string;
  // The LSP/counterparty this shipment is assigned to (Model 2). Auto-set from
  // the PO → LSP flow on upload, and manually editable via the Edit dialog.
  assignedTo?: { name: string; role: 'lsp' | 'customer' } | null;
  // Options + current value for editing "Assigned To" in the Edit dialog.
  counterparties?: {
    relationshipId: string;
    counterpartyName: string;
    role: 'lsp' | 'customer';
  }[];
  currentVendorRelationshipId?: string | null;
  // The LSP that accepted a PO for this shipment (drives the "accepted" notes).
  assignmentLockedLspName?: string | null;
  // True only once the shipment IS that accepted LSP — the field is then locked.
  assignmentIsLocked?: boolean;
  // True when there's a matched PO not yet assigned to an LSP — the user is told
  // to assign the PO to an LSP first.
  assignmentNeedsPoAssignment?: boolean;
  // Admin/owner may remove a container (stricter than rename, which uses canEdit).
  canDeleteContainers?: boolean;
}

export function ShipmentDetailHeader({
  shipment,
  containers,
  accountId,
  canEdit,
  assignedTo,
  counterparties = [],
  currentVendorRelationshipId = null,
  assignmentLockedLspName = null,
  assignmentIsLocked = false,
  assignmentNeedsPoAssignment = false,
  canDeleteContainers = false,
}: ShipmentDetailHeaderProps) {
  const statusVariant = STATUS_VARIANTS[shipment.status] ?? 'outline';
  const isCancelled = shipment.status === 'cancelled';

  // lane_origin / lane_destination are joined-in extras, not base columns.
  const extra = shipment as unknown as {
    lane_origin?: string | null;
    lane_destination?: string | null;
  };
  // origin_location is now a real per-shipment column (set on create/edit);
  // fall back to the lane extra for any future joined value.
  const origin = shipment.origin_location ?? extra.lane_origin ?? null;
  const destination = shipment.destination_location ?? extra.lane_destination ?? null;
  // Show "Name (CODE)" when a port code is set; otherwise just the name.
  const withCode = (name: string | null, code: string | null) =>
    name ? (code ? `${name} (${code})` : name) : null;
  const originDisplay = withCode(origin, shipment.origin_location_code);
  const destinationDisplay = withCode(destination, shipment.destination_location_code);
  const hasPoNumber = shipment.po_link_status === 'matched' || Boolean(shipment.po_number);

  return (
    <Card className="border bg-card" data-test="shipment-detail-header">
      <CardContent className="pt-6">
        {/* Identity row: PO number + shipment #, with status + edit on the right */}
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <div className="space-y-1">
              <p className={LABEL_CLASS}>PO Number</p>
              {hasPoNumber ? (
                <p className="text-2xl font-bold leading-tight text-foreground">
                  {shipment.po_number}
                </p>
              ) : (
                <PoLinkStatusPill
                  status={shipment.po_link_status}
                  rawPoReference={shipment.raw_po_reference}
                />
              )}
            </div>

            {shipment.shipment_number && (
              <div className="space-y-1 border-l border-border pl-5">
                <p className={LABEL_CLASS}>Shipment #</p>
                <p className="font-mono text-base font-semibold text-foreground">
                  {shipment.shipment_number}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex items-center gap-2">
              <Badge
                variant={statusVariant}
                className={cn('text-sm', statusVariant === 'destructive' && 'font-semibold')}
              >
                {formatStatus(shipment.status)}
              </Badge>
              {canEdit && (
                <EditShipmentDialog
                  shipmentId={shipment.id}
                  accountId={accountId}
                  currentOrigin={shipment.origin_location}
                  currentDestination={shipment.destination_location}
                  currentOriginCode={shipment.origin_location_code}
                  currentDestinationCode={shipment.destination_location_code}
                  currentNotes={shipment.notes}
                  currentStatus={shipment.status}
                  counterparties={counterparties}
                  currentVendorRelationshipId={currentVendorRelationshipId}
                  assignmentLockedLspName={assignmentLockedLspName}
                  assignmentIsLocked={assignmentIsLocked}
                  assignmentNeedsPoAssignment={assignmentNeedsPoAssignment}
                />
              )}
            </div>

            {/* Maintained by the shipments_update_last_modified trigger. */}
            <p
              className="text-muted-foreground text-xs"
              data-test="shipment-last-updated"
            >
              Last update on: {formatLastUpdated(shipment.last_modified)}
            </p>
          </div>
        </div>

        {/* Cancelled (voided) shipments are read-only for everyone (Section 6). */}
        {isCancelled && (
          <div
            className="mt-4 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            data-test="shipment-cancelled-notice"
          >
            <Ban className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              This shipment has been cancelled and is read-only. Editing is disabled
              for all parties.
            </span>
          </div>
        )}

        {/* Metadata grid — aligned label/value cells */}
        <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-border pt-5 sm:grid-cols-3 lg:grid-cols-4">
          <Field label="Origin Port">{originDisplay ?? <Empty />}</Field>

          <Field label="Destination Port">{destinationDisplay ?? <Empty />}</Field>

          <Field label="Order Date">
            {shipment.order_placement_date ? (
              formatDate(shipment.order_placement_date)
            ) : (
              <Empty />
            )}
          </Field>

          <Field label="Current ETA">
            {shipment.eta ? formatDate(shipment.eta) : <Empty />}
          </Field>

          <Field label="Containers">
            <Badge variant="outline" className="font-normal">
              {shipment.container_count}{' '}
              {shipment.container_count === 1 ? 'container' : 'containers'}
            </Badge>
          </Field>

          <Field label="Assigned To">
            {assignedTo ? (
              <span className="inline-flex items-center gap-1.5">
                <span className="truncate">{assignedTo.name}</span>
                <Badge
                  variant="secondary"
                  className="shrink-0 px-1.5 py-0 text-[10px] font-medium uppercase tracking-wide"
                >
                  {assignedTo.role === 'lsp' ? 'LSP' : 'Customer'}
                </Badge>
              </span>
            ) : (
              <span className="font-normal text-muted-foreground">Unassigned</span>
            )}
          </Field>

          <Field label="Parent MBL">
            {shipment.mbl_number ? (
              // Plain text for now (no link). font-mono matches the Shipment #
              // code styling; colour/size/weight inherited from Field.
              <span className="font-mono" data-test="parent-mbl">
                {shipment.mbl_number}
              </span>
            ) : (
              <Empty />
            )}
          </Field>
        </div>

        {/* Notes */}
        {shipment.notes && (
          <div className="mt-5 space-y-1 border-t border-border pt-5">
            <p className={LABEL_CLASS}>Notes</p>
            <p className="text-sm text-muted-foreground">{shipment.notes}</p>
          </div>
        )}

        {/* Container section — collapsible list with rename/remove for managers */}
        <div className="mt-5 border-t border-border pt-5">
          <ContainerSection
            containers={containers}
            accountId={accountId}
            shipmentId={shipment.id}
            canEdit={canEdit}
            canDelete={canDeleteContainers}
          />
        </div>
      </CardContent>
    </Card>
  );
}
