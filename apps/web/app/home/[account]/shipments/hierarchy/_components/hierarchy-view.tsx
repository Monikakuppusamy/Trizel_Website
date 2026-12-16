'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronUp, List, Upload } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';

import {
  getMblStatusDisplay,
  formatVesselMilestone,
} from '~/home/[account]/shipments/_lib/shipment-utils';
import type { HierarchyViewData, HierarchyHbl } from '../../_lib/server/hierarchy-queries';

// ----------------------------------------------------------------
// Status badge variants for HBL statuses
// ----------------------------------------------------------------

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

// ----------------------------------------------------------------
// Milestone Progress Bar
// ----------------------------------------------------------------

const MILESTONES = [
  { key: 'booking_date' as const, label: 'Booking' },
  { key: 'empty_pickup_date' as const, label: 'Pickup' },
  { key: 'container_loading_date' as const, label: 'Loading' },
  { key: 'gate_in_date' as const, label: 'Gate-In' },
  { key: 'etd' as const, label: 'ETD' },
  { key: 'atd' as const, label: 'ATD' },
  { key: 'eta' as const, label: 'ETA' },
] as const;

function formatShortDate(date: string | null): string {
  if (!date) return '';
  const parsed = new Date(date);
  if (isNaN(parsed.getTime())) return '';
  return parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function getDotColor(
  dateValue: string | null,
  isAtRisk: boolean,
): { bg: string; type: 'done' | 'future' | 'pending' } {
  if (!dateValue) {
    return { bg: 'bg-gray-600', type: 'pending' };
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const date = new Date(dateValue);
  date.setHours(0, 0, 0, 0);

  if (isAtRisk) {
    return { bg: 'bg-red-500', type: 'done' };
  }

  if (date <= today) {
    return { bg: 'bg-emerald-500', type: 'done' };
  }

  // Future date — blue outline
  return { bg: 'border-2 border-blue-500 bg-transparent', type: 'future' };
}

function MilestoneProgressBar({ hbl }: { hbl: HierarchyHbl }) {
  return (
    <div className="flex items-start">
      {MILESTONES.map((milestone, i) => {
        const dateValue = hbl[milestone.key];
        const dot = getDotColor(dateValue, hbl.is_at_risk);
        const prevDateValue = i > 0 ? hbl[MILESTONES[i - 1]!.key] : null;
        const prevDot = i > 0 ? getDotColor(prevDateValue, hbl.is_at_risk) : null;

        return (
          <div key={milestone.key} className="flex flex-1 flex-col items-center">
            {/* Dot + connecting line row */}
            <div className="flex w-full items-center">
              {/* Line before dot (skip for first) */}
              {i > 0 && (
                <div
                  className={cn(
                    'h-0.5 flex-1',
                    prevDot?.type === 'pending' ? 'bg-gray-600' : (prevDot?.bg ?? 'bg-gray-600'),
                  )}
                />
              )}
              {/* Dot */}
              <div
                className={cn(
                  'h-2.5 w-2.5 shrink-0 rounded-full',
                  dot.bg,
                )}
              />
              {/* Line after dot (skip for last) */}
              {i < MILESTONES.length - 1 && (
                <div
                  className={cn(
                    'h-0.5 flex-1',
                    dot.type === 'pending' ? 'bg-gray-600' : dot.bg,
                  )}
                />
              )}
            </div>
            {/* Label */}
            <span className="mt-1 text-[8px] text-muted-foreground">
              {milestone.label}
            </span>
            {/* Date */}
            <span className="text-[8px] text-muted-foreground">
              {formatShortDate(dateValue)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ----------------------------------------------------------------
// HBL Row
// ----------------------------------------------------------------

function HblRow({
  hbl,
  accountSlug,
}: {
  hbl: HierarchyHbl;
  accountSlug: string;
}) {
  const statusVariant = STATUS_VARIANTS[hbl.status] ?? 'outline';

  return (
    <div
      className={cn(
        'flex flex-col gap-2 border-t border px-4 py-3',
        hbl.is_at_risk && 'bg-red-500/5',
      )}
      data-test="hbl-row"
    >
      {/* Top line */}
      <div className="flex items-center gap-2">
        <span className="rounded bg-blue-500/20 px-2 py-0.5 text-xs font-medium text-blue-400">
          HBL
        </span>
        <Link
          href={`/home/${accountSlug}/shipments/${hbl.id}`}
          className="font-mono text-blue-400 hover:underline"
        >
          {hbl.shipment_number ?? hbl.id.slice(0, 8)}
        </Link>
        {hbl.container_count > 0 && (
          <span className="text-xs text-muted-foreground">
            {hbl.container_count} container{hbl.container_count !== 1 ? 's' : ''}
          </span>
        )}
        <Badge variant={statusVariant} className="text-xs">
          {formatStatus(hbl.status)}
        </Badge>
        {hbl.is_at_risk && (
          <Badge variant="destructive" className="text-xs">
            At Risk
          </Badge>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          {formatVesselMilestone(hbl.eta)}
        </span>
      </div>

      {/* Progress bar */}
      <MilestoneProgressBar hbl={hbl} />
    </div>
  );
}

// ----------------------------------------------------------------
// Main Component
// ----------------------------------------------------------------

interface HierarchyViewProps {
  data: HierarchyViewData;
  accountSlug: string;
}

export function HierarchyView({ data, accountSlug }: HierarchyViewProps) {
  const [isUnlinkedOpen, setIsUnlinkedOpen] = useState(false);

  const isEmpty = data.mbls.length === 0 && data.unlinked_hbls.length === 0;

  return (
    <div className="space-y-6" data-test="hierarchy-view">
      {/* Page header section */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-lg font-bold text-white">Hierarchy View</h2>
          <p className="text-sm text-muted-foreground">
            Read-only view — navigate shipments by MBL, HBL, Container, or PO
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-xs">
            READ ONLY
          </Badge>
          <Button variant="outline" size="sm" asChild>
            <Link href={`/home/${accountSlug}/shipments`}>
              <List className="mr-1.5 h-4 w-4" />
              List
            </Link>
          </Button>
        </div>
      </div>

      {/* Empty state */}
      {isEmpty && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <p className="text-sm">No shipments found</p>
        </div>
      )}

      {/* MBL Group Cards */}
      {data.mbls.map((mbl) => {
        const mblStatus = getMblStatusDisplay(mbl.status);

        return (
          <Card
            key={mbl.id}
            className="border bg-card"
            data-test="mbl-card"
          >
            {/* Card header */}
            <div className="flex items-center gap-2 px-4 py-3">
              <span className="rounded bg-purple-500/20 px-2 py-0.5 text-xs font-medium text-purple-400">
                MBL
              </span>
              <Link
                href={`/home/${accountSlug}/shipments/mbl/${mbl.id}`}
                className="font-mono text-white hover:underline"
              >
                {mbl.mbl_number}
              </Link>
              {mbl.carrier && (
                <span className="text-sm text-muted-foreground">
                  {mbl.carrier}
                </span>
              )}
              {mbl.route && (
                <span className="text-sm text-muted-foreground">
                  {mbl.route}
                </span>
              )}
              <Badge
                variant={mblStatus.variant}
                className="ml-auto text-xs"
              >
                {mblStatus.label}
              </Badge>
            </div>

            {/* HBL rows */}
            {mbl.linked_hbls.length === 0 ? (
              <div className="border-t border px-4 py-3 text-sm text-muted-foreground">
                No linked HBLs
              </div>
            ) : (
              mbl.linked_hbls.map((hbl) => (
                <HblRow
                  key={hbl.id}
                  hbl={hbl}
                  accountSlug={accountSlug}
                />
              ))
            )}
          </Card>
        );
      })}

      {/* Unlinked Shipments section */}
      {data.unlinked_hbls.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setIsUnlinkedOpen(!isUnlinkedOpen)}
            className="flex items-center gap-2 py-2 text-sm font-medium text-white"
            data-test="unlinked-toggle"
          >
            {isUnlinkedOpen ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
            Unlinked Shipments
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
              {data.unlinked_hbls.length}
            </span>
          </button>

          {isUnlinkedOpen && (
            <Card className="border bg-card">
              {data.unlinked_hbls.map((hbl) => (
                <HblRow
                  key={hbl.id}
                  hbl={hbl}
                  accountSlug={accountSlug}
                />
              ))}
            </Card>
          )}
        </div>
      )}

      {/* Upload area placeholder */}
      <div className="flex flex-col items-center gap-2 rounded-lg border-2 border-dashed border p-6">
        <Upload className="h-8 w-8 text-muted-foreground" />
        <p className="text-sm font-medium text-muted-foreground">
          Upload Milestone Template
        </p>
        <p className="text-xs text-muted-foreground">
          Drop your XLSX template here to update milestones for your assigned
          HBLs
        </p>
        <p className="mt-2 text-xs text-muted-foreground">
          Hierarchy view is read-only. Milestone updates via template upload
          only.
        </p>
      </div>
    </div>
  );
}
