'use client';

import { useCallback, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Pencil } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Label } from '@kit/ui/label';
import { Textarea } from '@kit/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';

import { LocationSearchSelect } from '../../../rate-cards/_components/location-search-select';
import { editShipmentAction } from '../_lib/server/shipment-detail-actions';
import { assignShipmentCounterpartyAction } from '../../_lib/server/shipment-link-actions';

// Sentinel for the "Unassigned" option (Radix Select disallows an empty value).
const UNASSIGNED = '__unassigned__';

interface CounterpartyOption {
  relationshipId: string;
  counterpartyName: string;
  role: 'lsp' | 'customer';
}

// Stable reference (module-level) so LocationSearchSelect doesn't re-fetch each render.
const PORT_AIRPORT_TYPES = ['PORT', 'AIRPORT'];

const STATUS_OPTIONS = [
  { value: 'created', label: 'Created' },
  { value: 'booked', label: 'Booked' },
  { value: 'in_transit', label: 'In Transit' },
  { value: 'arrived', label: 'Arrived' },
  { value: 'customs', label: 'Customs' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'completed', label: 'Completed' },
] as const;

type ShipmentStatus = (typeof STATUS_OPTIONS)[number]['value'];

interface EditShipmentDialogProps {
  shipmentId: string;
  accountId: string;
  currentOrigin: string | null;
  currentDestination: string | null;
  currentOriginCode: string | null;
  currentDestinationCode: string | null;
  currentNotes: string | null;
  currentStatus: string;
  // "Assigned To" — the counterparty (LSP/customer) this shipment is shared with,
  // and the relationships this account can pick from.
  counterparties: CounterpartyOption[];
  currentVendorRelationshipId: string | null;
  // The LSP that accepted a PO for this shipment (shown in the notes). When set,
  // the shipment can only be assigned to this LSP.
  assignmentLockedLspName?: string | null;
  // True only once the shipment IS that accepted LSP — the dropdown is then
  // disabled (can't reassign away). Accepted-but-unassigned is NOT locked.
  assignmentIsLocked?: boolean;
  // True when the shipment has a matched PO with no LSP assignment yet — the
  // user is guided to assign the PO to an LSP first.
  assignmentNeedsPoAssignment?: boolean;
}

export function EditShipmentDialog({
  shipmentId,
  accountId,
  currentOriginCode,
  currentDestinationCode,
  currentNotes,
  currentStatus,
  counterparties,
  currentVendorRelationshipId,
  assignmentLockedLspName = null,
  assignmentIsLocked = false,
  assignmentNeedsPoAssignment = false,
}: EditShipmentDialogProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const [originCode, setOriginCode] = useState(currentOriginCode ?? '');
  const [destinationCode, setDestinationCode] = useState(
    currentDestinationCode ?? '',
  );
  const [notes, setNotes] = useState(currentNotes ?? '');
  const [status, setStatus] = useState(currentStatus);
  const [vendorRelationshipId, setVendorRelationshipId] = useState(
    currentVendorRelationshipId ?? UNASSIGNED,
  );

  // Reset form when dialog opens
  const handleOpenChange = useCallback(
    (newOpen: boolean) => {
      if (newOpen) {
        setOriginCode(currentOriginCode ?? '');
        setDestinationCode(currentDestinationCode ?? '');
        setNotes(currentNotes ?? '');
        setStatus(currentStatus);
        setVendorRelationshipId(currentVendorRelationshipId ?? UNASSIGNED);
      }
      setOpen(newOpen);
    },
    [
      currentOriginCode,
      currentDestinationCode,
      currentNotes,
      currentStatus,
      currentVendorRelationshipId,
    ],
  );

  const handleSave = useCallback(() => {
    startTransition(async () => {
      try {
        // Only send a port code when it actually changed (set to a new port, or
        // cleared from a previously-set one) so legacy free-text names aren't wiped.
        const originChanged = originCode !== (currentOriginCode ?? '');
        const destinationChanged =
          destinationCode !== (currentDestinationCode ?? '');

        await editShipmentAction({
          shipmentId,
          accountId,
          ...(originChanged ? { originLocationCode: originCode } : {}),
          ...(destinationChanged
            ? { destinationLocationCode: destinationCode }
            : {}),
          notes: notes || undefined,
          status: status as ShipmentStatus,
        });

        // "Assigned To" — only call the assignment action when it actually
        // changed (UNASSIGNED sentinel maps to null = clear the link).
        const nextVendorRelationshipId =
          vendorRelationshipId === UNASSIGNED ? null : vendorRelationshipId;
        if (nextVendorRelationshipId !== (currentVendorRelationshipId ?? null)) {
          const res = await assignShipmentCounterpartyAction({
            accountId,
            shipmentId,
            vendorRelationshipId: nextVendorRelationshipId,
          });
          // The action returns { success, error } (e.g. the accepted-PO lock).
          if (res && !res.success) {
            toast.error(res.error ?? 'Failed to update Assigned To');
            return; // keep the dialog open so the user sees why
          }
        }

        toast.success('Shipment updated');
        setOpen(false);
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to update shipment',
        );
      }
    });
  }, [
    shipmentId,
    accountId,
    originCode,
    destinationCode,
    currentOriginCode,
    currentDestinationCode,
    notes,
    status,
    vendorRelationshipId,
    currentVendorRelationshipId,
    router,
  ]);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" data-test="edit-shipment-btn">
          <Pencil className="mr-1.5 h-3.5 w-3.5" />
          Edit
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-md" data-test="edit-shipment-dialog">
        <DialogHeader>
          <DialogTitle>Edit Shipment</DialogTitle>
          <DialogDescription>
            Update shipment origin, destination, notes, or status.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Origin Port — searchable picker (ports + airports), stores code + name */}
          <div className="space-y-2">
            <Label>Origin Port</Label>
            <LocationSearchSelect
              value={originCode}
              onChange={setOriginCode}
              locationTypes={PORT_AIRPORT_TYPES}
              placeholder="Search port or airport…"
              accountId={accountId}
            />
          </div>

          {/* Destination Port — searchable picker */}
          <div className="space-y-2">
            <Label>Destination Port</Label>
            <LocationSearchSelect
              value={destinationCode}
              onChange={setDestinationCode}
              locationTypes={PORT_AIRPORT_TYPES}
              placeholder="Search port or airport…"
              accountId={accountId}
            />
          </div>

          {/* Status */}
          <div className="space-y-2">
            <Label htmlFor="edit-status">Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger id="edit-status" data-test="edit-status-select">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Assigned To — the LSP/customer this shipment is shared with */}
          <div className="space-y-2">
            <Label htmlFor="edit-assigned-to">Assigned To</Label>
            <Select
              value={vendorRelationshipId}
              onValueChange={setVendorRelationshipId}
              disabled={assignmentIsLocked}
            >
              <SelectTrigger
                id="edit-assigned-to"
                data-test="edit-assigned-to-select"
              >
                <SelectValue placeholder="Unassigned" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
                {counterparties.map((c) => (
                  <SelectItem key={c.relationshipId} value={c.relationshipId}>
                    {c.counterpartyName}
                    {c.role === 'lsp' ? ' (LSP)' : ' (Customer)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {assignmentLockedLspName ? (
              <p className="text-muted-foreground text-xs">
                {assignmentIsLocked
                  ? `This shipment's PO has been accepted by ${assignmentLockedLspName}, so it can't be reassigned to another LSP.`
                  : `This shipment's PO has been accepted by ${assignmentLockedLspName}. You can assign this shipment to ${assignmentLockedLspName}.`}
              </p>
            ) : assignmentNeedsPoAssignment ? (
              <p className="text-muted-foreground text-xs">
                This shipment&apos;s PO isn&apos;t assigned to an LSP yet. Assign
                the PO to an LSP first, then you can assign the LSP here.
              </p>
            ) : null}
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="edit-notes">Notes</Label>
            <Textarea
              id="edit-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional notes about this shipment"
              rows={3}
              data-test="edit-notes-input"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={isPending}
            data-test="edit-shipment-save-btn"
          >
            {isPending ? 'Saving...' : 'Save Changes'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
