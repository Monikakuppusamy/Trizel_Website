'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, ChevronRight } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';

import {
  getMblStatusDisplay,
  formatVesselMilestone,
} from '~/home/[account]/shipments/_lib/shipment-utils';
import type { MasterBillDetail } from '~/home/[account]/shipments/_lib/server/mbl-queries';

// Status badge variant mapping for HBL statuses
const STATUS_VARIANTS: Record<
  string,
  'default' | 'destructive' | 'secondary' | 'outline'
> = {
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

const VESSEL_MILESTONES = [
  { key: 'etd', label: 'Estimated Time of Departure', field: 'etd' as const },
  { key: 'atd', label: 'Actual Time of Departure', field: 'atd' as const },
  { key: 'eta', label: 'Estimated Time of Arrival', field: 'eta' as const },
  { key: 'ata', label: 'Actual Time of Arrival', field: 'ata' as const },
] as const;

// Phase styling for the vessel stepper header badge
const PHASE_STYLES: Record<string, string> = {
  pending: 'bg-blue-100 text-blue-800 border-blue-300',
  departed: 'bg-blue-100 text-blue-800 border-blue-300',
  in_transit: 'bg-amber-50 text-amber-800 border-amber-200',
  arrived: 'bg-green-50 text-green-800 border-green-200',
  closed: 'bg-green-50 text-green-800 border-green-200',
};

interface MblDetailProps {
  mbl: MasterBillDetail;
  accountSlug: string;
}

export function MblDetail({ mbl, accountSlug }: MblDetailProps) {
  const router = useRouter();
  const statusDisplay = getMblStatusDisplay(mbl.status);

  // Compute unique PO count from linked HBLs
  const uniquePoCount = new Set(
    mbl.linked_hbls.map((h) => h.po_number).filter(Boolean),
  ).size;

  return (
    <div className="space-y-6">
      {/* MBL Header Card */}
      <Card className="border bg-card" data-test="mbl-header">
        <CardContent className="pt-6">
          {/* Row 1: MBL number + status badge */}
          <div className="mb-4 flex items-start justify-between">
            <h1 className="font-mono text-2xl font-bold text-white">
              {mbl.mbl_number}
            </h1>
            <Badge variant={statusDisplay.variant} className="text-sm">
              {statusDisplay.label}
            </Badge>
          </div>

          {/* Row 2: Metadata */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <MetadataItem label="Carrier" value={mbl.carrier ?? '--'} />
            <MetadataItem label="Vessel" value={mbl.vessel ?? '--'} />
            <MetadataItem label="Voyage" value={mbl.voyage ?? '--'} />
            <MetadataItem label="Route" value={mbl.route ?? '--'} />

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                HBLs
              </p>
              <span className="mt-0.5 inline-block rounded bg-blue-500/20 px-2 py-0.5 text-sm font-medium text-blue-400">
                {mbl.linked_hbls.length}
              </span>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                Containers
              </p>
              <span className="mt-0.5 inline-block rounded bg-orange-500/20 px-2 py-0.5 text-sm font-medium text-orange-400">
                {mbl.linked_containers.length}
              </span>
            </div>

            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
                POs
              </p>
              <span className="mt-0.5 inline-block rounded bg-green-500/20 px-2 py-0.5 text-sm font-medium text-green-400">
                {uniquePoCount}
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Vessel Milestone Stepper */}
      <Card data-test="vessel-milestones">
        <CardContent className="pt-6">
          {/* Phase label badge */}
          <div
            className={cn(
              'mb-6 inline-flex items-center rounded-full border px-3 py-1 text-sm font-semibold',
              PHASE_STYLES[mbl.status] ?? 'bg-gray-100 text-gray-800 border-gray-300',
            )}
          >
            {statusDisplay.label}
          </div>

          {/* Vertical stepper */}
          <div className="relative ml-3">
            {/* Vertical connecting line */}
            <div className="absolute left-3 top-0 h-full w-0.5 bg-gray-200" />

            <div className="space-y-0">
              {VESSEL_MILESTONES.map((milestone) => {
                const dateValue = mbl[milestone.field] as string | null;
                const isComplete = dateValue !== null;

                return (
                  <div
                    key={milestone.key}
                    className="relative flex items-center gap-4 py-3"
                    data-test={`milestone-${milestone.key}`}
                  >
                    {/* Status dot */}
                    <div className="relative z-10 shrink-0">
                      {isComplete ? (
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-green-500">
                          <Check
                            className="h-4 w-4 text-white"
                            strokeWidth={2.5}
                          />
                        </div>
                      ) : (
                        <div className="h-7 w-7 rounded-full border-2 border-gray-300 bg-white" />
                      )}
                    </div>

                    {/* Label */}
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          'text-base font-medium',
                          !isComplete && 'text-muted-foreground',
                        )}
                      >
                        {milestone.label}
                      </p>
                    </div>

                    {/* Date */}
                    <div className="shrink-0 text-right">
                      {isComplete ? (
                        <p className="text-sm font-medium text-gray-700">
                          {formatVesselMilestone(dateValue)}
                        </p>
                      ) : (
                        <p className="text-muted-foreground text-sm">
                          Pending
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* House Bills of Lading Section */}
      <Card data-test="hbl-list">
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center gap-3">
            <h2 className="text-lg font-semibold">House Bills of Lading</h2>
            <span className="inline-block rounded bg-blue-500/20 px-2 py-0.5 text-sm font-medium text-blue-400">
              {mbl.linked_hbls.length}
            </span>
          </div>

          {mbl.linked_hbls.length === 0 ? (
            <div className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
              No House Bills linked to this Master Bill
            </div>
          ) : (
            <div className="divide-y">
              {mbl.linked_hbls.map((hbl) => {
                const hblContainerCount = mbl.linked_containers.filter(
                  (c) => c.shipment_id === hbl.id,
                ).length;
                const statusVariant = STATUS_VARIANTS[hbl.status] ?? 'outline';

                return (
                  <Link
                    key={hbl.id}
                    href={`/home/${accountSlug}/shipments/${hbl.id}`}
                    className={cn(
                      'flex items-center gap-4 px-2 py-3 transition-colors hover:bg-accent/50',
                      hbl.is_at_risk && 'bg-red-500/5',
                    )}
                    data-test={`hbl-row-${hbl.id}`}
                  >
                    {/* HBL badge */}
                    <span className="rounded bg-blue-500/20 px-2 py-0.5 text-xs font-medium text-blue-400">
                      HBL
                    </span>

                    {/* HBL number */}
                    <span className="min-w-0 flex-1 truncate font-mono text-sm text-blue-400">
                      {hbl.shipment_number ?? hbl.po_number}
                    </span>

                    {/* Container count */}
                    <span className="text-muted-foreground text-xs">
                      {hblContainerCount}{' '}
                      {hblContainerCount === 1 ? 'container' : 'containers'}
                    </span>

                    {/* PO reference */}
                    <span className="text-muted-foreground max-w-32 truncate text-xs">
                      PO: {hbl.po_number}
                    </span>

                    {/* Status pill */}
                    <Badge variant={statusVariant} className="text-xs">
                      {formatStatus(hbl.status)}
                    </Badge>

                    {/* At Risk indicator */}
                    {hbl.is_at_risk && (
                      <Badge variant="destructive" className="text-xs">
                        At Risk
                      </Badge>
                    )}

                    <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" />
                  </Link>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Containers Table Section */}
      <Card data-test="container-list">
        <CardContent className="pt-6">
          <div className="mb-4 flex items-center gap-3">
            <h2 className="text-lg font-semibold">Containers</h2>
            <span className="inline-block rounded bg-orange-500/20 px-2 py-0.5 text-sm font-medium text-orange-400">
              {mbl.linked_containers.length}
            </span>
          </div>

          {mbl.linked_containers.length === 0 ? (
            <div className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
              No containers found
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground border-b text-left text-xs font-medium uppercase tracking-wide">
                    <th className="px-3 py-2">Container #</th>
                    <th className="px-3 py-2">Type</th>
                    <th className="px-3 py-2">HBL</th>
                    <th className="px-3 py-2">Gate-In</th>
                    <th className="px-3 py-2">Loading</th>
                    <th className="px-3 py-2">Seal #</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {mbl.linked_containers.map((container) => (
                    <tr
                      key={container.id}
                      className="cursor-pointer transition-colors hover:bg-accent/50"
                      onClick={() => router.push(`/home/${accountSlug}/shipments/container/${container.id}`)}
                    >
                      <td className="px-3 py-2">
                        <Link
                          href={`/home/${accountSlug}/shipments/container/${container.id}`}
                          className="font-mono text-sm"
                        >
                          {container.container_number}
                        </Link>
                      </td>
                      <td className="text-muted-foreground px-3 py-2">
                        {container.container_type ?? '--'}
                      </td>
                      <td className="px-3 py-2">
                        <span className="max-w-24 truncate text-blue-400">
                          {container.shipment_number ?? '--'}
                        </span>
                      </td>
                      <td className="text-muted-foreground px-3 py-2">
                        {formatVesselMilestone(container.gate_in_date)}
                      </td>
                      <td className="text-muted-foreground px-3 py-2">
                        {formatVesselMilestone(container.container_loading_date)}
                      </td>
                      <td className="text-muted-foreground px-3 py-2">
                        {container.seal_number ?? '--'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function MetadataItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-gray-500">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-medium text-white">{value}</p>
    </div>
  );
}
