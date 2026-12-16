'use client';

import { useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Pencil, CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Calendar } from '@kit/ui/calendar';
import { Card, CardContent } from '@kit/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Popover, PopoverContent, PopoverTrigger } from '@kit/ui/popover';
import { Spinner } from '@kit/ui/spinner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Textarea } from '@kit/ui/textarea';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
import type { ContainerDetail as ContainerDetailType } from '../../../_lib/server/container-queries';
import {
  updateContainerMilestoneAction,
  fetchContainerEtaHistoryAction,
  type EtaHistoryEntry,
} from '../_lib/server/container-detail-actions';
import { DocumentsSection, type DocumentRow } from '../../../[shipmentId]/_components/documents-section';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

interface ContainerDetailProps {
  container: ContainerDetailType;
  accountId: string;
  accountSlug: string;
  canEditMilestones: boolean;
  containerDocuments: DocumentRow[];
  hblDocuments: DocumentRow[];
}

interface MilestoneItem {
  key: string;
  label: string;
  date: string | null;
  phase: 'origin' | 'in_transit' | 'final_mile';
  status: 'complete' | 'pending';
  inherited: boolean;
}

// ----------------------------------------------------------------
// Status helpers
// ----------------------------------------------------------------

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

// ----------------------------------------------------------------
// Date helpers
// ----------------------------------------------------------------

function formatMilestoneDate(dateStr: string | null): string {
  if (!dateStr) return 'Pending';
  const [year, month, day] = dateStr.split('-').map(Number);
  const d = new Date(year!, month! - 1, day!);
  return d.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatTimestamp(iso: string): string {
  if (!iso) return '--';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '--';
  return d.toLocaleString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '--';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function parseISODateToLocal(dateStr: string | null): Date | undefined {
  if (!dateStr) return undefined;
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day);
}

function dateToISOString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// ----------------------------------------------------------------
// Phase config for container milestone stepper
// ----------------------------------------------------------------

type Phase = 'origin' | 'in_transit' | 'final_mile';

const PHASE_CONFIG: Record<Phase, { label: string; headerClass: string }> = {
  origin: {
    label: 'Origin',
    headerClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  in_transit: {
    label: 'In Transit',
    headerClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  final_mile: {
    label: 'Destination',
    headerClass: 'bg-green-50 text-green-800 border-green-200',
  },
};

const PHASE_ORDER: Phase[] = ['origin', 'in_transit', 'final_mile'];

// ----------------------------------------------------------------
// Build milestones array from container data
// ----------------------------------------------------------------

function buildMilestones(container: ContainerDetailType): MilestoneItem[] {
  const items: MilestoneItem[] = [];

  // Origin phase -- physical container milestones (editable)
  items.push({
    key: 'empty_pickup_date',
    label: 'Empty Pickup',
    date: container.empty_pickup_date,
    phase: 'origin',
    status: container.empty_pickup_date ? 'complete' : 'pending',
    inherited: false,
  });
  items.push({
    key: 'container_loading_date',
    label: 'Container Loading',
    date: container.container_loading_date,
    phase: 'origin',
    status: container.container_loading_date ? 'complete' : 'pending',
    inherited: false,
  });
  items.push({
    key: 'gate_in_date',
    label: 'Gate-In to Port',
    date: container.gate_in_date,
    phase: 'origin',
    status: container.gate_in_date ? 'complete' : 'pending',
    inherited: false,
  });

  // In Transit phase -- inherited from MBL (always inherited when MBL linked)
  const hasMbl = !!container.parent_mbl;
  items.push({
    key: 'etd',
    label: 'ETD',
    date: hasMbl ? (container.parent_mbl?.etd ?? null) : null,
    phase: 'in_transit',
    status: hasMbl && container.parent_mbl?.etd ? 'complete' : 'pending',
    inherited: hasMbl,
  });
  items.push({
    key: 'atd',
    label: 'ATD',
    date: hasMbl ? (container.parent_mbl?.atd ?? null) : null,
    phase: 'in_transit',
    status: hasMbl && container.parent_mbl?.atd ? 'complete' : 'pending',
    inherited: hasMbl,
  });

  // Destination phase -- inherited from parent HBL
  items.push({
    key: 'customs_clearance_date',
    label: 'Customs Clearance',
    date: container.parent_shipment.customs_clearance_date,
    phase: 'final_mile',
    status: container.parent_shipment.customs_clearance_date ? 'complete' : 'pending',
    inherited: true,
  });
  items.push({
    key: 'target_delivery_date',
    label: 'Target Delivery',
    date: container.parent_shipment.target_delivery_date,
    phase: 'final_mile',
    status: container.parent_shipment.target_delivery_date ? 'complete' : 'pending',
    inherited: true,
  });
  items.push({
    key: 'actual_delivery_date',
    label: 'Actual Delivery',
    date: container.parent_shipment.actual_delivery_date,
    phase: 'final_mile',
    status: container.parent_shipment.actual_delivery_date ? 'complete' : 'pending',
    inherited: true,
  });
  items.push({
    key: 'empty_return_date',
    label: 'Empty Return',
    date: container.parent_shipment.empty_return_date,
    phase: 'final_mile',
    status: container.parent_shipment.empty_return_date ? 'complete' : 'pending',
    inherited: true,
  });

  return items;
}

// ----------------------------------------------------------------
// Container Milestone Edit Dialog
// ----------------------------------------------------------------

interface ContainerMilestoneEditDialogProps {
  containerId: string;
  accountId: string;
  milestoneKey: string;
  milestoneLabel: string;
  currentValue: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ContainerMilestoneEditDialog({
  containerId,
  accountId,
  milestoneKey,
  milestoneLabel,
  currentValue,
  open,
  onOpenChange,
}: ContainerMilestoneEditDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    parseISODateToLocal(currentValue),
  );
  const [reason, setReason] = useState('');
  const [calendarOpen, setCalendarOpen] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setSelectedDate(parseISODateToLocal(currentValue));
      setReason('');
      setCalendarOpen(false);
    }
    onOpenChange(nextOpen);
  };

  const selectedDateISO = selectedDate ? dateToISOString(selectedDate) : null;
  const dateChanged = selectedDateISO !== null && selectedDateISO !== currentValue;
  const canSave = dateChanged && reason.length >= 10;

  const handleSave = () => {
    if (!canSave || !selectedDateISO) return;

    startTransition(async () => {
      try {
        await updateContainerMilestoneAction({
          accountId,
          containerId,
          field: milestoneKey as 'empty_pickup_date' | 'container_loading_date' | 'gate_in_date',
          newValue: selectedDateISO,
          reason,
        });

        toast.success('Milestone updated');
        onOpenChange(false);
        router.refresh();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to update milestone';
        toast.error(message);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent data-test="container-milestone-edit-dialog">
        <DialogHeader>
          <DialogTitle>Edit {milestoneLabel}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1">
            <p className="text-sm font-medium">Current Date</p>
            <p className="text-muted-foreground text-sm">
              {currentValue ? formatMilestoneDate(currentValue) : 'Not set'}
            </p>
          </div>

          <div className="space-y-1">
            <p className="text-sm font-medium">New Date</p>
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    'w-full justify-start text-left font-normal',
                    !selectedDate && 'text-muted-foreground',
                  )}
                  disabled={isPending}
                  data-test="container-milestone-date-picker"
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {selectedDate ? (
                    format(selectedDate, 'dd MMM yyyy')
                  ) : (
                    <span>Pick a date</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={selectedDate}
                  onSelect={(date) => {
                    setSelectedDate(date);
                    setCalendarOpen(false);
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-1">
            <p className="text-sm font-medium">Reason for Change</p>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why is this date changing? (min 10 characters)"
              disabled={isPending}
              rows={3}
              data-test="container-milestone-reason-input"
            />
            <p
              className={cn(
                'text-xs',
                reason.length >= 10 ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              {reason.length}/10 characters
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={!canSave || isPending}
            data-test="container-milestone-save-btn"
          >
            {isPending ? 'Saving...' : 'Save'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ----------------------------------------------------------------
// Main Component
// ----------------------------------------------------------------

export function ContainerDetail({
  container,
  accountId,
  accountSlug,
  canEditMilestones,
  containerDocuments,
  hblDocuments,
}: ContainerDetailProps) {
  const milestones = buildMilestones(container);
  const statusVariant = STATUS_VARIANTS[container.parent_shipment.status] ?? 'outline';
  const [editingMilestone, setEditingMilestone] = useState<{
    key: string;
    label: string;
    date: string | null;
  } | null>(null);

  // ETA history state
  const [etaEntries, setEtaEntries] = useState<EtaHistoryEntry[]>([]);
  const [etaLoading, setEtaLoading] = useState(true);
  const [, startTransition] = useTransition();

  useEffect(() => {
    setEtaLoading(true);
    startTransition(async () => {
      try {
        const result = await fetchContainerEtaHistoryAction({
          shipmentId: container.shipment_id,
          accountId,
        });
        setEtaEntries(result);
      } catch {
        // Silently handle — empty state shown
      } finally {
        setEtaLoading(false);
      }
    });
  }, [container.shipment_id, accountId]);

  // Group milestones by phase
  const grouped = PHASE_ORDER.reduce<Record<Phase, MilestoneItem[]>>(
    (acc, phase) => {
      acc[phase] = milestones.filter((m) => m.phase === phase);
      return acc;
    },
    { origin: [], in_transit: [], final_mile: [] },
  );

  const parentHblLabel = container.parent_shipment.shipment_number || container.parent_shipment.po_number;

  return (
    <div className="space-y-6" data-test="container-detail">
      {/* ---- Header Card ---- */}
      <Card className="border bg-card">
        <CardContent className="pt-6">
          {/* Row 1: Container number, type badge, status pill */}
          <div className="mb-4 flex flex-wrap items-start gap-3">
            <div className="flex items-center gap-3">
              <p className="text-2xl font-bold text-white" data-test="container-number">
                {container.container_number}
              </p>
              {container.container_type && (
                <Badge variant="outline" className="border text-sm text-gray-300">
                  {container.container_type}
                </Badge>
              )}
            </div>
            <div className="ml-auto">
              <Badge
                variant={statusVariant}
                className={cn('text-sm', statusVariant === 'destructive' && 'font-semibold')}
              >
                {formatStatus(container.parent_shipment.status)}
              </Badge>
            </div>
          </div>

          {/* Row 2: Metadata fields */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            {/* Seal # */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Seal #
              </p>
              <p className="text-sm text-gray-300">
                {container.seal_number || '--'}
              </p>
            </div>

            {/* Parent HBL */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Parent HBL
              </p>
              <Link
                href={`/home/${accountSlug}/shipments/${container.shipment_id}`}
                className="text-sm text-blue-400 underline hover:text-blue-300"
                data-test="parent-hbl-link"
              >
                {parentHblLabel}
              </Link>
            </div>

            {/* Parent MBL */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Parent MBL
              </p>
              {container.parent_mbl ? (
                <Link
                  href={`/home/${accountSlug}/shipments/mbl/${container.parent_mbl.id}`}
                  className="font-mono text-sm text-purple-400 underline hover:text-purple-300"
                  data-test="parent-mbl-link"
                >
                  {container.parent_mbl.mbl_number}
                </Link>
              ) : (
                <p className="text-sm text-gray-500">--</p>
              )}
            </div>

            {/* PO */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                PO
              </p>
              <p className="text-sm text-blue-400" data-test="container-po">
                {container.parent_shipment.po_number}
              </p>
            </div>

            {/* Destination */}
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-400">
                Destination
              </p>
              <p className="text-sm text-gray-300">
                {container.parent_shipment.destination_location || '--'}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ---- Milestone Stepper ---- */}
      <div className="space-y-6" data-test="container-milestone-stepper">
        {PHASE_ORDER.map((phase) => {
          const phaseMilestones = grouped[phase];
          if (phaseMilestones.length === 0) return null;

          const config = PHASE_CONFIG[phase];

          return (
            <div key={phase}>
              {/* Phase header badge */}
              <div
                className={cn(
                  'mb-4 inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold',
                  config.headerClass,
                )}
              >
                {config.label} &mdash; {phaseMilestones.length}{' '}
                {phaseMilestones.length === 1 ? 'milestone' : 'milestones'}
              </div>

              {/* Inheritance notes */}
              {phase === 'in_transit' && container.parent_mbl && (
                <p className="text-muted-foreground mt-1 mb-2 text-xs">
                  Vessel milestones inherited from MBL:{' '}
                  <Link
                    href={`/home/${accountSlug}/shipments/mbl/${container.parent_mbl.id}`}
                    className="font-mono text-purple-400 hover:underline"
                  >
                    {container.parent_mbl.mbl_number}
                  </Link>
                </p>
              )}

              {phase === 'final_mile' && (
                <p className="text-muted-foreground mt-1 mb-2 text-xs">
                  Inherited from HBL:{' '}
                  <Link
                    href={`/home/${accountSlug}/shipments/${container.shipment_id}`}
                    className="text-blue-400 hover:underline"
                  >
                    {parentHblLabel}
                  </Link>
                </p>
              )}

              {/* Milestone rows with vertical connecting line */}
              <div className="relative ml-3">
                <div className="absolute left-3 top-0 h-full w-0.5 bg-gray-700" />

                <div className="space-y-0">
                  {phaseMilestones.map((milestone, idx) => {
                    const isLast = idx === phaseMilestones.length - 1;
                    const isComplete = milestone.status === 'complete';

                    return (
                      <div
                        key={milestone.key}
                        className={cn(
                          'relative flex items-center gap-4 py-3',
                          !isLast && 'pb-3',
                        )}
                        data-test={`milestone-${milestone.key}`}
                      >
                        {/* Status dot */}
                        <div className="relative z-10 shrink-0">
                          {isComplete ? (
                            <div className="flex h-7 w-7 items-center justify-center rounded-full bg-green-500">
                              <Check className="h-4 w-4 text-white" strokeWidth={2.5} />
                            </div>
                          ) : (
                            <div className="h-7 w-7 rounded-full border-2 border-gray-600 bg-card" />
                          )}
                        </div>

                        {/* Label */}
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              'text-base font-medium',
                              milestone.inherited ? 'italic text-purple-400' : 'text-gray-200',
                              !isComplete && !milestone.inherited && 'text-gray-500',
                            )}
                          >
                            {milestone.label}
                          </p>
                        </div>

                        {/* Date + edit icon */}
                        <div className="flex shrink-0 items-center gap-2 text-right">
                          {isComplete ? (
                            <p
                              className={cn(
                                'text-sm font-medium',
                                milestone.inherited ? 'italic text-purple-400' : 'text-gray-300',
                              )}
                            >
                              {formatMilestoneDate(milestone.date)}
                            </p>
                          ) : (
                            <p className="text-sm text-gray-500">Pending</p>
                          )}

                          {/* Pencil icon -- only for physical (non-inherited) milestones */}
                          {canEditMilestones && !milestone.inherited && (
                            <button
                              type="button"
                              className="text-gray-400 transition-colors hover:text-gray-200"
                              onClick={() =>
                                setEditingMilestone({
                                  key: milestone.key,
                                  label: milestone.label,
                                  date: milestone.date,
                                })
                              }
                              data-test={`edit-milestone-${milestone.key}`}
                              aria-label={`Edit ${milestone.label}`}
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ---- Container Documents ---- */}
      <DocumentsSection
        documents={containerDocuments}
        accountId={accountId}
        entityId={container.id}
        entityType="container"
        canUpload={true}
      />

      {/* ---- Parent HBL Documents ---- */}
      <div className="mt-2" data-test="parent-hbl-documents-section">
        <p className="text-muted-foreground mb-1 text-xs">
          Parent HBL:{' '}
          <Link
            href={`/home/${accountSlug}/shipments/${container.shipment_id}`}
            className="text-blue-400 hover:text-blue-300 underline"
            data-test="parent-hbl-documents-link"
          >
            {container.parent_shipment.shipment_number ?? container.parent_shipment.po_number}
          </Link>
        </p>
        <DocumentsSection
          documents={hblDocuments}
          accountId={accountId}
          entityId={container.shipment_id}
          entityType="hbl"
          canUpload={false}
        />
      </div>

      {/* ---- ETA Change History ---- */}
      <div data-test="container-eta-history">
        <h3 className="mb-4 text-lg font-semibold text-gray-200">
          ETA Change History
        </h3>

        {etaLoading ? (
          <div className="flex items-center justify-center py-16">
            <Spinner className="h-6 w-6" />
          </div>
        ) : etaEntries.length === 0 ? (
          <div className="text-muted-foreground rounded-lg border border-dashed border p-8 text-center text-sm">
            No ETA/ETD changes recorded yet.
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date Changed</TableHead>
                <TableHead>Field</TableHead>
                <TableHead>Previous Value</TableHead>
                <TableHead>New Value</TableHead>
                <TableHead>Changed By</TableHead>
                <TableHead>Source</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {etaEntries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="whitespace-nowrap text-sm">
                    {formatTimestamp(entry.createdAt)}
                  </TableCell>
                  <TableCell className="text-sm font-semibold">
                    {entry.fieldName.toUpperCase()}
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {entry.isInitial ? (
                      <Badge variant="outline" className="text-xs">
                        Initial
                      </Badge>
                    ) : (
                      formatDate(entry.previousValue)
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{formatDate(entry.newValue)}</TableCell>
                  <TableCell className="text-sm">
                    {entry.changedByName ?? 'Unknown'}
                  </TableCell>
                  <TableCell className="text-sm">
                    {entry.changeSource === 'system' && (
                      <Badge variant="secondary" className="text-xs">
                        System
                      </Badge>
                    )}
                    {entry.changeSource === 'template' && (
                      <Badge variant="outline" className="text-xs">
                        Template
                      </Badge>
                    )}
                    {entry.changeSource === 'manual' && (
                      <span className="text-muted-foreground text-xs">Manual</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>

      {/* ---- Edit Dialog ---- */}
      {editingMilestone && (
        <ContainerMilestoneEditDialog
          containerId={container.id}
          accountId={accountId}
          milestoneKey={editingMilestone.key}
          milestoneLabel={editingMilestone.label}
          currentValue={editingMilestone.date}
          open={!!editingMilestone}
          onOpenChange={(open) => {
            if (!open) setEditingMilestone(null);
          }}
        />
      )}
    </div>
  );
}
